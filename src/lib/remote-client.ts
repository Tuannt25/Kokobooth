import type { CapturedPhoto } from "./frame";
import type { FrameId } from "./frame-style";
import type { PhotoFilterId } from "./photo-processing";
import type { CreatedRemoteRoom, RemotePhoto, RemoteRole, RemoteUploadBatch, RoomSnapshot } from "./remote-types";

async function request<T>(path: string, token?: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", credentials: "same-origin", referrerPolicy: "no-referrer", signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "Chưa kết nối được lượt chụp. Bạn hãy thử lại.");
  if (!result || typeof result !== "object") throw new Error("Chưa đọc được lượt chụp. Bạn hãy thử lại.");
  return result as T;
}

export function createRemoteRoom(frameId: FrameId, filterId: PhotoFilterId): Promise<CreatedRemoteRoom> {
  return request("/api/remote/rooms", undefined, { frameId, filterId });
}

export function getRemoteRoom(roomId: string, token: string, signal?: AbortSignal): Promise<RoomSnapshot> {
  return request(`/api/remote/rooms/${encodeURIComponent(roomId)}`, token, undefined, signal);
}

/** Upload once the four captures have been accepted, never during camera preview. */
export async function uploadRemotePhotos(roomId: string, token: string, photos: CapturedPhoto[], onProgress?: (done: number) => void): Promise<RoomSnapshot> {
  if (photos.length !== 4) throw new Error("Cần giữ đủ bốn ảnh trước khi tạo link.");
  // A response may have been lost after a successful commit. A retry reads it back
  // instead of replacing the already saved side or consuming another upload batch.
  const current = await getRemoteRoom(roomId, token);
  if (current.role === "viewer") throw new Error("Link này chỉ dùng để xem thành phẩm.");
  const savedSide = current.role === "owner" ? current.left : current.right;
  if (savedSide.length === 4) {
    // Timestamp correlation identifies this tab's accepted shots for recovery;
    // authorization and the no-overwrite guarantee are enforced by the server.
    if (savedSide.every((photo, index) => photo.capturedAt === photos[index].capturedAt)) return current;
    throw new Error("Bốn ảnh của bên này đã được lưu từ một trang khác. Bấm kiểm tra lại lượt chụp để xem ảnh đã lưu.");
  }
  const batch = await request<RemoteUploadBatch>(`/api/remote/rooms/${encodeURIComponent(roomId)}/uploads`, token, { capturedAt: photos.map((photo) => photo.capturedAt) });
  if (!batch.batchId || batch.uploads?.length !== 4) throw new Error("Chưa chuẩn bị được đủ bốn ảnh để lưu. Bạn hãy thử lại.");
  for (let index = 0; index < 4; index++) {
    const photo = photos[index];
    if (!photo.dataUrl.startsWith("data:image/png;base64,")) throw new Error("Ảnh chụp chưa đúng định dạng PNG.");
    const blob = await (await fetch(photo.dataUrl)).blob();
    if (blob.size > 6 * 1024 * 1024) throw new Error("Một ảnh vượt giới hạn 6 MB. Chưa thể gửi lượt chụp này lên kho ảnh.");
    const uploaded = await fetch(batch.uploads[index].url, {
      method: "PUT", body: blob, headers: { "Content-Type": "image/png" },
      credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (!uploaded.ok) throw new Error("Chưa tải lên đủ bốn ảnh. Ảnh đã chụp vẫn ở đây, bạn hãy thử lại.");
    onProgress?.(index + 1);
  }
  return request(`/api/remote/rooms/${encodeURIComponent(roomId)}/complete`, token, { batchId: batch.batchId });
}

/** Fetch remote originals into local PNG data URLs before SVG/Canvas composition.
 * This avoids cross-origin canvas tainting and Safari's missing nested images.
 */
export async function loadRemotePhotos(photos: RemotePhoto[], signal?: AbortSignal): Promise<CapturedPhoto[]> {
  const local: CapturedPhoto[] = [];
  for (const photo of photos) {
    const response = await fetch(photo.url, { signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error("Có ảnh chưa tải được. Bấm cập nhật ảnh để thử lại.");
    const blob = await response.blob();
    if (blob.type.split(";")[0] !== "image/png" || !blob.size || blob.size > 6 * 1024 * 1024) throw new Error("Có ảnh chưa đúng định dạng hoặc vượt giới hạn dung lượng.");
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Chưa đọc được ảnh đã lưu."));
      reader.readAsDataURL(blob);
    });
    if (signal?.aborted) throw new DOMException("Đã dừng tải lượt chụp.", "AbortError");
    const image = new Image(); image.src = dataUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Ảnh đã lưu chưa có dữ liệu.");
    local.push({ dataUrl, capturedAt: photo.capturedAt });
  }
  return local;
}

/** The bearer credential stays in the fragment: it is never sent in an URL to a server. */
export function remoteLink(roomId: string, role: RemoteRole, token: string): string {
  const key = role === "guest" ? "invite" : role === "viewer" ? "view" : "owner";
  return `${window.location.origin}/remote/${encodeURIComponent(roomId)}#${key}=${encodeURIComponent(token)}`;
}
