import assert from "node:assert/strict";
import { createRemoteRoom, getRemoteRoom, remoteLink, uploadRemotePhotos } from "../src/lib/remote-client.ts";

const originalFetch = globalThis.fetch;
const roomId = "91a60c11-2958-491c-93ec-c5eaf111bdba", token = "role-secret-only-in-authorization";
const snapshot = { roomId, role: "owner", frameId: "frame-2", filterId: "koreanSoftBeauty", expiresAt: new Date(Date.now() + 172800000).toISOString(), status: "awaiting_host", left: [], right: [] };
const photos = Array.from({ length: 4 }, (_, i) => ({ capturedAt: Date.now() + i, dataUrl: `data:image/png;base64,${Buffer.from(`opaque-png-fixture-${i}`).toString("base64")}` }));
const reply = (value, status = 200) => Response.json(value, { status });
const tests = [];

try {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url, init }); return reply({ roomId, ownerToken: token }); };
  await createRemoteRoom("frame-2", "koreanSoftBeauty");
  assert.deepEqual(JSON.parse(calls[0].init.body), { frameId: "frame-2", filterId: "koreanSoftBeauty" });
  assert.equal(calls[0].url, "/api/remote/rooms");
  assert.equal(calls[0].init.cache, "no-store");
  calls.length = 0;
  await getRemoteRoom(roomId, token);
  assert(!calls[0].url.includes(token));
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${token}`);
  assert.equal(calls[0].init.referrerPolicy, "no-referrer");
  tests.push("Create settings preserved; room bearer sent only in header, with no-store/no-referrer.");

  const bytes = [], progress = [], uploads = [];
  globalThis.fetch = async (url, init = {}) => {
    if (url.startsWith("data:")) return originalFetch(url, init);
    if (url === `/api/remote/rooms/${roomId}`) return reply(snapshot);
    if (url.endsWith("/uploads")) {
      assert.equal(init.headers.Authorization, `Bearer ${token}`);
      assert.deepEqual(JSON.parse(init.body), { capturedAt: photos.map((photo) => photo.capturedAt) });
      return reply({ batchId: "batch-1", uploads: photos.map((_, i) => ({ url: `https://storage.invalid/signed/${i}` })) });
    }
    if (url.startsWith("https://storage.invalid/")) {
      assert.equal(init.method, "PUT"); assert.deepEqual(init.headers, { "Content-Type": "image/png" });
      assert.equal(init.credentials, "omit"); assert.equal(init.referrerPolicy, "no-referrer");
      bytes.push(Buffer.from(await init.body.arrayBuffer()).toString()); uploads.push(url);
      return new Response(null, { status: 200 });
    }
    assert.equal(url, `/api/remote/rooms/${roomId}/complete`);
    assert.deepEqual(JSON.parse(init.body), { batchId: "batch-1" });
    assert.equal(bytes.length, 4, "No completion request until all four originals are uploaded.");
    return reply({ ...snapshot, status: "awaiting_guest", left: photos.map((photo, i) => ({ url: uploads[i], capturedAt: photo.capturedAt })) });
  };
  const before = structuredClone(photos);
  const uploaded = await uploadRemotePhotos(roomId, token, photos, (done) => progress.push(done));
  assert.equal(uploaded.left.length, 4);
  assert.deepEqual(progress, [1, 2, 3, 4]);
  assert.deepEqual(bytes, photos.map((_, i) => `opaque-png-fixture-${i}`));
  assert.deepEqual(photos, before, "Network flow never changes accepted photo data.");
  tests.push("Four original PNG blobs uploaded sequentially; role credentials never sent to storage; commit after all four.");

  let count = 0;
  globalThis.fetch = async () => { count++; return reply(uploaded); };
  assert.equal((await uploadRemotePhotos(roomId, token, photos)).left.length, 4);
  assert.equal(count, 1, "Retry after lost commit response must read existing side, without new upload.");
  tests.push("Lost completion response can be recovered without replacing photos.");

  globalThis.fetch = async () => reply({ ...uploaded, left: uploaded.left.map((photo) => ({ ...photo, capturedAt: photo.capturedAt + 50 })) });
  await assert.rejects(uploadRemotePhotos(roomId, token, photos), /từ một trang khác/);
  assert.deepEqual(photos, before, "A different winning tab must not be mistaken for these accepted snapshots.");
  tests.push("Different-tab winner is reported as a conflict, retaining local snapshots.");

  globalThis.fetch = async () => reply({ ...snapshot, role: "viewer" });
  await assert.rejects(uploadRemotePhotos(roomId, token, photos), /chỉ dùng để xem/);
  await assert.rejects(uploadRemotePhotos(roomId, token, photos.slice(0, 3)), /đủ bốn/);
  tests.push("Viewer/incomplete local captures cannot upload.");

  globalThis.fetch = async () => reply({ error: "Chế độ chụp từ xa chưa được cấu hình.", code: "REMOTE_NOT_CONFIGURED" }, 503);
  await assert.rejects(getRemoteRoom(roomId, token), /chưa được cấu hình/);
  tests.push("Backend setup error reaches UI without being reported as success.");

  globalThis.window = { location: { origin: "https://kokobooth.example" } };
  for (const [role, key] of [["owner", "owner"], ["guest", "invite"], ["viewer", "view"]]) {
    const link = new URL(remoteLink(roomId, role, token));
    assert.equal(link.search, ""); assert.equal(link.pathname, `/remote/${roomId}`);
    assert.equal(new URLSearchParams(link.hash.slice(1)).get(key), token);
  }
  tests.push("All role links use fragments and reopen the exact same room.");
  console.log(JSON.stringify({ passed: true, tests }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
  delete globalThis.window;
}
