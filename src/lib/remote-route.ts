import { clientIdentity, getRemoteServer, RemoteError, remoteConfiguration, type RemoteServer } from "./remote-server";
import { timingSafeEqual } from "node:crypto";

const JSON_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
export function remoteJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: JSON_HEADERS });
}
export async function remoteBody(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new RemoteError(415, "REMOTE_INVALID_JSON", "Yêu cầu cần dùng JSON.");
  const reader = request.body?.getReader();
  if (!reader) throw new RemoteError(400, "REMOTE_INVALID_JSON", "Thiếu nội dung yêu cầu.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); throw new RemoteError(413, "REMOTE_BODY_TOO_LARGE", "Nội dung yêu cầu quá lớn."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new RemoteError(400, "REMOTE_INVALID_JSON", "Nội dung JSON không hợp lệ."); }
}
export function bearerToken(request: Request): string {
  const value = request.headers.get("authorization");
  if (!value?.startsWith("Bearer ") || value.length > 256) throw new RemoteError(401, "REMOTE_UNAUTHORIZED", "Link lượt chụp không hợp lệ.");
  return value.slice(7);
}
function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const expected = process.env.REMOTE_APP_ORIGIN || new URL(request.url).origin;
  if (origin !== expected) throw new RemoteError(403, "REMOTE_BAD_ORIGIN", "Yêu cầu không đến từ website Kokobooth.");
}
export async function remoteRoute(request: Request, action: (server: RemoteServer, identity: string) => Promise<unknown>) {
  try {
    checkOrigin(request);
    const server = getRemoteServer();
    const identity = clientIdentity(request.headers, server.secret);
    await server.repository.rate(identity, request.method === "GET" ? "read" : "write", request.method === "GET" ? 120 : 60, 60);
    return remoteJson(await action(server, identity));
  } catch (error) { return remoteFailure(error); }
}
export function remoteFailure(error: unknown) {
  if (error instanceof RemoteError) return new Response(JSON.stringify({ error: error.message, code: error.code }), {
    status: error.status,
    headers: { ...JSON_HEADERS, "Content-Type": "application/json", ...(error.status === 429 ? { "Retry-After": "60" } : {}) },
  });
  // Avoid returning SDK messages, image payloads, tokens, paths, or credentials.
  console.error("Remote photobooth service request failed.");
  return remoteJson({ code: "REMOTE_SERVICE_UNAVAILABLE", error: "Chưa kết nối được kho ảnh. Hãy thử lại sau." }, 503);
}
export async function cleanupRoute(request: Request) {
  try {
    const { cleanupSecret } = remoteConfiguration();
    const actual = Buffer.from(bearerToken(request));
    const expected = Buffer.from(cleanupSecret);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new RemoteError(401, "REMOTE_UNAUTHORIZED", "Không có quyền dọn kho ảnh.");
    return remoteJson(await getRemoteServer().cleanup());
  } catch (error) { return remoteFailure(error); }
}
