import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import sharp from "sharp";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// This module is imported exclusively by Route Handlers. Never import it from a
// client component: the service-role key deliberately bypasses database RLS.
export type RemoteRole = "owner" | "guest" | "viewer";
export type RemoteSide = Exclude<RemoteRole, "viewer">;
export type StoredRoom = {
  id: string; frame_id: string; filter_id: string; created_at: string; expires_at: string;
  left_batch: string | null; right_batch: string | null;
};
export type StoredBatch = {
  id: string; room_id: string; side: RemoteSide; captured_at: number[]; paths: string[]; created_at: string;
};
export interface RemoteRepository {
  createRoom(id: string, frameId: string, filterId: string, clientHash: string): Promise<StoredRoom>;
  room(id: string): Promise<StoredRoom | null>;
  batch(id: string): Promise<StoredBatch | null>;
  createBatch(roomId: string, id: string, side: RemoteSide, capturedAt: number[]): Promise<StoredBatch>;
  complete(roomId: string, batchId: string, side: RemoteSide): Promise<StoredRoom>;
  rate(key: string, scope: string, limit: number, seconds: number): Promise<void>;
  expiredBatches(limit: number): Promise<{ batch: StoredBatch; expiredRoom: boolean }[]>;
  removeBatch(id: string): Promise<void>;
  markBatchCleaned(id: string): Promise<void>;
  purgeExpiredMetadata(): Promise<void>;
}
export interface RemoteStorage {
  signUpload(path: string): Promise<string>;
  signRead(paths: string[], seconds: number): Promise<string[]>;
  download(path: string): Promise<Uint8Array>;
  remove(paths: string[]): Promise<void>;
}
export class RemoteError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export const REMOTE_MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const DAY = 86_400_000;

export function requireRoomId(id: string): void {
  if (!UUID.test(id)) throw new RemoteError(404, "REMOTE_NOT_FOUND", "Không tìm thấy lượt chụp.");
}
export function roleToken(secret: string, roomId: string, role: RemoteRole): string {
  return `${role}.${createHmac("sha256", secret).update(`kokobooth:remote:v1:${roomId}:${role}`).digest("base64url")}`;
}
export function authenticateRole(secret: string, roomId: string, token: string): RemoteRole {
  requireRoomId(roomId);
  const role = token.split(".")[0] as RemoteRole;
  if (!["owner", "guest", "viewer"].includes(role)) throw new RemoteError(401, "REMOTE_UNAUTHORIZED", "Link lượt chụp không hợp lệ.");
  const actual = Buffer.from(token);
  const expected = Buffer.from(roleToken(secret, roomId, role));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new RemoteError(401, "REMOTE_UNAUTHORIZED", "Link lượt chụp không hợp lệ.");
  return role;
}
export function clientIdentity(headers: Headers, secret: string): string {
  // Vercel sets x-forwarded-for. Persist an HMAC, never the visitor's raw IP.
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
  return createHmac("sha256", secret).update(`rate:${ip}`).digest("hex");
}
export async function validateRemotePng(bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength < 24 || bytes.byteLength > REMOTE_MAX_IMAGE_BYTES || !Buffer.from(bytes.subarray(0, 8)).equals(PNG_SIGNATURE)) {
    throw new RemoteError(422, "REMOTE_INVALID_IMAGE", "Ảnh phải là PNG hợp lệ, tối đa 6 MB mỗi ảnh.");
  }
  try {
    const image = sharp(bytes, { limitInputPixels: 12_000_000, failOn: "warning", animated: false });
    const meta = await image.metadata();
    if (meta.format !== "png" || (meta.pages ?? 1) !== 1 || !meta.width || !meta.height || meta.width < 64 || meta.height < 48 || meta.width > 4096 || meta.height > 4096 || meta.width * meta.height > 12_000_000) throw new Error("dimensions");
    // Metadata alone also accepts truncated images. Decode fully before commit.
    await image.stats();
  } catch {
    throw new RemoteError(422, "REMOTE_INVALID_IMAGE", "Ảnh bị lỗi hoặc vượt kích thước cho phép. Hãy tải lại ảnh.");
  }
}

export class RemoteServer {
  repository: RemoteRepository;
  storage: RemoteStorage;
  secret: string;
  now: () => number;
  constructor(repository: RemoteRepository, storage: RemoteStorage, secret: string, now: () => number = Date.now) {
    this.repository = repository; this.storage = storage; this.secret = secret; this.now = now;
  }
  private active(room: StoredRoom | null): asserts room is StoredRoom {
    if (!room) throw new RemoteError(404, "REMOTE_NOT_FOUND", "Không tìm thấy lượt chụp.");
    if (Date.parse(room.expires_at) <= this.now()) throw new RemoteError(410, "REMOTE_EXPIRED", "Link đã hết hạn sau 48 giờ. Hãy tạo lượt chụp mới.");
  }
  async getRoom(roomId: string, token: string) {
    const role = authenticateRole(this.secret, roomId, token);
    const room = await this.repository.room(roomId);
    this.active(room);
    if (role === "viewer" && !room.right_batch) throw new RemoteError(403, "REMOTE_NOT_READY", "Hai người chưa chụp xong.");
    return this.snapshot(room, role);
  }
  async createRoom(body: unknown, clientHash: string) {
    const value = body as { frameId?: unknown; filterId?: unknown } | null;
    if (!value || typeof value.frameId !== "string" || typeof value.filterId !== "string" || !["frame-1", "frame-2", "frame-3"].includes(value.frameId) || !["classic", "vintage-bw-film", "koreanSoftBeauty"].includes(value.filterId)) throw new RemoteError(400, "REMOTE_INVALID_OPTIONS", "Frame hoặc màu ảnh không hợp lệ.");
    const room = await this.repository.createRoom(randomUUID(), String(value.frameId), String(value.filterId), clientHash);
    return {
      roomId: room.id, ownerToken: roleToken(this.secret, room.id, "owner"),
      inviteToken: roleToken(this.secret, room.id, "guest"), viewToken: roleToken(this.secret, room.id, "viewer"), expiresAt: room.expires_at,
    };
  }
  async createUploads(roomId: string, token: string, body: unknown) {
    const role = authenticateRole(this.secret, roomId, token);
    if (role === "viewer") throw new RemoteError(403, "REMOTE_READ_ONLY", "Link này chỉ dùng để xem thành phẩm.");
    const room = await this.repository.room(roomId);
    this.active(room);
    this.writable(room, role);
    const capturedAt = (body as { capturedAt?: unknown } | null)?.capturedAt;
    if (!Array.isArray(capturedAt) || capturedAt.length !== 4 || capturedAt.some(t => typeof t !== "number" || !Number.isFinite(t) || t < this.now() - 2 * DAY || t > this.now() + 300_000)) throw new RemoteError(400, "REMOTE_INVALID_PHOTOS", "Cần đủ 4 ảnh được chụp trong lượt này.");
    const batch = await this.repository.createBatch(roomId, randomUUID(), role, capturedAt);
    // upsert is deliberately disabled: committed files can never be replaced
    // using an old upload token, even after the side is completed.
    const uploads = await Promise.all(batch.paths.map(async path => ({ url: await this.storage.signUpload(path) })));
    return { batchId: batch.id, uploads };
  }
  async complete(roomId: string, token: string, body: unknown) {
    const role = authenticateRole(this.secret, roomId, token);
    if (role === "viewer") throw new RemoteError(403, "REMOTE_READ_ONLY", "Link này chỉ dùng để xem thành phẩm.");
    const room = await this.repository.room(roomId);
    this.active(room);
    const batchId = (body as { batchId?: unknown } | null)?.batchId;
    if (typeof batchId !== "string" || !UUID.test(batchId)) throw new RemoteError(400, "REMOTE_INVALID_BATCH", "Lượt tải ảnh không hợp lệ.");
    const batch = await this.repository.batch(batchId);
    if (!batch || batch.room_id !== roomId || batch.side !== role || batch.paths.length !== 4 || batch.captured_at.length !== 4 || batch.paths.some((path, i) => path !== `${roomId}/${batchId}/${i}.png`)) throw new RemoteError(403, "REMOTE_INVALID_BATCH", "Bạn không có quyền dùng các ảnh này.");
    const committed = role === "owner" ? room.left_batch : room.right_batch;
    if (committed === batch.id) return this.snapshot(room, role); // retry after a lost response
    this.writable(room, role);
    if (Date.parse(batch.created_at) <= this.now() - 2 * 3_600_000) throw new RemoteError(409, "REMOTE_BATCH_EXPIRED", "Lượt tải đã hết hạn. Hãy tải lại 4 ảnh.");
    for (const path of batch.paths) await validateRemotePng(await this.storage.download(path));
    // PostgreSQL rechecks expiry/ownership/state under a row lock, so two guest
    // tabs completing different batches cannot overwrite each other's photos.
    return this.snapshot(await this.repository.complete(roomId, batchId, role), role);
  }
  private writable(room: StoredRoom, role: RemoteSide) {
    if (role === "guest" && !room.left_batch) throw new RemoteError(409, "REMOTE_HOST_NOT_READY", "Người tạo lượt chưa lưu đủ 4 ảnh.");
    if (role === "owner" ? room.left_batch : room.right_batch) throw new RemoteError(409, "REMOTE_SIDE_COMPLETE", "Bốn ảnh của bên này đã được lưu và không thể ghi đè.");
  }
  private async snapshot(room: StoredRoom, role: RemoteRole) {
    this.active(room);
    const seconds = Math.min(300, Math.floor((Date.parse(room.expires_at) - this.now()) / 1000));
    if (seconds < 1) throw new RemoteError(410, "REMOTE_EXPIRED", "Link đã hết hạn sau 48 giờ.");
    const photos = async (id: string | null) => {
      if (!id) return [];
      const batch = await this.repository.batch(id);
      if (!batch) throw new RemoteError(503, "REMOTE_PHOTOS_UNAVAILABLE", "Ảnh chưa sẵn sàng. Hãy bấm cập nhật lại.");
      const urls = await this.storage.signRead(batch.paths, seconds);
      return urls.map((url, i) => ({ url, capturedAt: batch.captured_at[i] }));
    };
    const [left, right] = await Promise.all([photos(room.left_batch), photos(room.right_batch)]);
    return {
      roomId: room.id, role, frameId: room.frame_id, filterId: room.filter_id, expiresAt: room.expires_at,
      status: room.right_batch ? "complete" : room.left_batch ? "awaiting_guest" : "awaiting_host",
      left, right,
      ...(role === "owner" ? { inviteToken: roleToken(this.secret, room.id, "guest") } : {}),
      ...(role === "owner" || room.right_batch ? { viewToken: roleToken(this.secret, room.id, "viewer") } : {}),
    };
  }
  async cleanup() {
    const batches = await this.repository.expiredBatches(100);
    let removed = 0;
    for (const { batch, expiredRoom } of batches) {
      await this.storage.remove(batch.paths);
      // Expired rooms retain their manifest for 2h15m: a previously issued
      // signed-upload URL can still create an object for up to two hours.
      // Every cleanup pass deletes these paths again until that window closes.
      if (!expiredRoom) await this.repository.removeBatch(batch.id);
      else await this.repository.markBatchCleaned(batch.id);
      removed++;
    }
    await this.repository.purgeExpiredMetadata();
    return { batchesRemoved: removed, hasMore: batches.length === 100 };
  }
}

function databaseError(error: { message: string } | null): never {
  const code = error?.message.match(/REMOTE_[A-Z_]+/)?.[0];
  const status = code === "REMOTE_RATE_LIMIT" || code === "REMOTE_CAPACITY" || code === "REMOTE_STORAGE_CAPACITY" || code === "REMOTE_BATCH_LIMIT" ? 429 : code === "REMOTE_EXPIRED" ? 410 : code === "REMOTE_NOT_FOUND" ? 404 : code ? 409 : 503;
  const messages: Record<string, string> = {
    REMOTE_RATE_LIMIT: "Bạn thao tác hơi nhanh hoặc đã tạo nhiều lượt. Hãy thử lại sau.",
    REMOTE_CAPACITY: "Các lượt chụp từ xa đang đầy. Hãy thử lại sau.",
    REMOTE_STORAGE_CAPACITY: "Kho ảnh tạm đang đầy. Hãy thử lại sau khi các lượt cũ được dọn.",
    REMOTE_BATCH_LIMIT: "Lượt này đã thử tải ảnh quá nhiều lần. Hãy tạo lượt chụp mới.",
    REMOTE_EXPIRED: "Link đã hết hạn sau 48 giờ.", REMOTE_NOT_FOUND: "Không tìm thấy lượt chụp.",
    REMOTE_SIDE_COMPLETE: "Bốn ảnh bên này đã được lưu, không thể ghi đè.", REMOTE_HOST_NOT_READY: "Người tạo lượt chưa lưu đủ 4 ảnh.",
    REMOTE_BATCH_EXPIRED: "Lượt tải đã hết hạn. Hãy tải lại 4 ảnh.",
  };
  throw new RemoteError(status, code ?? "REMOTE_SERVICE_UNAVAILABLE", messages[code ?? ""] ?? "Chưa kết nối được kho ảnh. Hãy thử lại sau.");
}
class SupabaseRepository implements RemoteRepository {
  private db: SupabaseClient;
  constructor(db: SupabaseClient) { this.db = db; }
  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(name, args);
    if (error) databaseError(error);
    return data as T;
  }
  createRoom(id: string, frameId: string, filterId: string, clientHash: string) { return this.rpc<StoredRoom>("remote_create_room", { p_id: id, p_frame: frameId, p_filter: filterId, p_client: clientHash }); }
  async room(id: string) {
    const { data, error } = await this.db.from("remote_rooms").select("id,frame_id,filter_id,created_at,expires_at,left_batch,right_batch").eq("id", id).maybeSingle();
    if (error) databaseError(error);
    return data as StoredRoom | null;
  }
  async batch(id: string) {
    const { data, error } = await this.db.from("remote_batches").select("id,room_id,side,captured_at,paths,created_at").eq("id", id).maybeSingle();
    if (error) databaseError(error);
    return data as StoredBatch | null;
  }
  createBatch(roomId: string, id: string, side: RemoteSide, capturedAt: number[]) { return this.rpc<StoredBatch>("remote_create_batch", { p_room: roomId, p_id: id, p_side: side, p_captured: capturedAt }); }
  complete(roomId: string, batchId: string, side: RemoteSide) { return this.rpc<StoredRoom>("remote_complete_side", { p_room: roomId, p_batch: batchId, p_side: side }); }
  async rate(key: string, scope: string, limit: number, seconds: number) { await this.rpc("remote_rate_limit", { p_key: key, p_scope: scope, p_limit: limit, p_seconds: seconds }); }
  async expiredBatches(limit: number) { return this.rpc<{ batch: StoredBatch; expiredRoom: boolean }[]>("remote_cleanup_candidates", { p_limit: limit }); }
  async removeBatch(id: string) { const { error } = await this.db.from("remote_batches").delete().eq("id", id); if (error) databaseError(error); }
  async markBatchCleaned(id: string) { const { error } = await this.db.from("remote_batches").update({ last_cleanup_at: new Date().toISOString() }).eq("id", id); if (error) databaseError(error); }
  async purgeExpiredMetadata() { await this.rpc("remote_purge_metadata", {}); }
}
class SupabaseStorage implements RemoteStorage {
  private bucket;
  constructor(db: SupabaseClient) { this.bucket = db.storage.from("remote-photos"); }
  async signUpload(path: string) {
    const { data, error } = await this.bucket.createSignedUploadUrl(path, { upsert: false });
    if (error || !data) databaseError(error);
    return data.signedUrl;
  }
  async signRead(paths: string[], seconds: number) {
    const { data, error } = await this.bucket.createSignedUrls(paths, seconds);
    if (error || !data || data.some(item => item.error || !item.signedUrl)) databaseError(error);
    return data.map(item => item.signedUrl!);
  }
  async download(path: string) {
    const { data, error } = await this.bucket.download(path);
    if (error || !data) throw new RemoteError(422, "REMOTE_UPLOAD_INCOMPLETE", "Ảnh chưa tải lên đủ. Hãy thử lưu lại 4 ảnh.");
    if (data.size > REMOTE_MAX_IMAGE_BYTES) throw new RemoteError(422, "REMOTE_INVALID_IMAGE", "Ảnh vượt quá 6 MB.");
    return new Uint8Array(await data.arrayBuffer());
  }
  async remove(paths: string[]) { const { error } = await this.bucket.remove(paths); if (error) databaseError(error); }
}
export function remoteConfiguration() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const secret = process.env.REMOTE_LINK_SECRET;
  const cleanupSecret = process.env.REMOTE_CLEANUP_SECRET;
  if (!url || !key || !secret || secret.length < 32 || !cleanupSecret || cleanupSecret.length < 32) throw new RemoteError(503, "REMOTE_NOT_CONFIGURED", "Chế độ chụp từ xa chưa được cấu hình. Các chế độ chụp khác vẫn dùng bình thường.");
  try { if (!/^https?:$/.test(new URL(url).protocol)) throw new Error(); } catch { throw new RemoteError(503, "REMOTE_NOT_CONFIGURED", "Địa chỉ kho ảnh chưa hợp lệ."); }
  return { url, key, secret, cleanupSecret };
}
export function getRemoteServer() {
  const { url, key, secret } = remoteConfiguration();
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" }) } });
  return new RemoteServer(new SupabaseRepository(db), new SupabaseStorage(db), secret);
}
