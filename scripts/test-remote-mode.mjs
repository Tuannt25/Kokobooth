import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice, deviceOutput, setTestViewport, TEST_DEVICE } from "./helpers/test-device.mjs";

// This fixture exercises the real Next/React UI and image compositor. Only the
// remote HTTP API and signed image storage are replaced by an in-memory service.
// It does not claim to verify Supabase, native Safari, or physical print dialogs.
const origin = (process.env.TEST_URL || "http://localhost:3000").replace(/\/$/, "");
const focusedSkipLink = process.env.REMOTE_TEST_SCOPE === "skip-link";
const output = path.resolve(...deviceOutput("remote"));
mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const token = () => randomBytes(24).toString("hex");
const rooms = new Map(), imageBytes = new Map(), uploadedPaths = new Set();
const requests = [], errors = [], tests = [], contexts = [];
let failNextPut = false, configured = true;
const report = {
  passed: false, device: TEST_DEVICE, target: origin, scope: focusedSkipLink ? "keyboard-skip-link" : "full-remote-flow", tests, errors,
  backend: "Shared in-memory API and signed-upload mock; real application UI, workers, frame assets and PNG compositor",
  camera: focusedSkipLink ? "No camera opened; completed eight-photo fixtures" : "Synthetic 1920 × 1440 canvas stream at 30 fps; no real camera used",
  limitations: ["No live Supabase credentials or storage lifecycle verified by this suite.", "Android/iPhone are Chromium UA, viewport and touch emulation; native Safari, physical cameras, native save/share and printers require a real-device check."],
};
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true, args: ["--disable-background-timer-throttling"],
});

const json = (request, status, value) => request.respond({ status, contentType: "application/json", body: JSON.stringify(value) });
function createRoom(frameId = "frame-2", filterId = "koreanSoftBeauty") {
  const room = {
    roomId: randomUUID(), ownerToken: token(), inviteToken: token(), viewToken: token(),
    frameId, filterId, status: "awaiting_host", left: [], right: [], batches: new Map(),
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
  };
  rooms.set(room.roomId, room); return room;
}
function snapshot(room, role) {
  return {
    roomId: room.roomId, role, frameId: room.frameId, filterId: room.filterId,
    expiresAt: room.expiresAt, status: room.status, left: room.left, right: room.right,
    ...(role === "owner" ? { inviteToken: room.inviteToken, viewToken: room.viewToken } : {}),
    ...(role === "guest" && room.status === "complete" ? { viewToken: room.viewToken } : {}),
  };
}
function roleFor(room, request) {
  const bearer = request.headers().authorization?.replace(/^Bearer /, "");
  return bearer === room.ownerToken ? "owner" : bearer === room.inviteToken ? "guest" : bearer === room.viewToken ? "viewer" : null;
}
async function intercept(request) {
  const url = new URL(request.url());
  if (url.origin !== origin) return request.continue();
  if (url.pathname === "/api/remote/status") return json(request, 200, { configured });
  if (url.pathname.startsWith("/__remote-test-storage/")) {
    if (request.method() === "PUT") {
      if (failNextPut) { failNextPut = false; return json(request, 503, { error: "Mạng thử nghiệm tạm thời gián đoạn." }); }
      assert(imageBytes.has(url.pathname), "Test upload recorder must have the original PNG before the actual PUT.");
      uploadedPaths.add(url.pathname); return json(request, 200, { uploaded: true });
    }
    const bytes = imageBytes.get(url.pathname);
    return bytes ? request.respond({ status: 200, contentType: "image/png", body: bytes }) : json(request, 404, { error: "Ảnh không tồn tại." });
  }
  if (!url.pathname.startsWith("/api/remote/rooms")) return request.continue();
  assert.equal(url.search, "", "Role secrets must never be placed in API query parameters.");
  const method = request.method(), body = request.postData() ? JSON.parse(request.postData()) : null;
  requests.push({ path: url.pathname, method, authorization: Boolean(request.headers().authorization), body });
  if (url.pathname === "/api/remote/rooms" && method === "POST") {
    assert(["frame-1", "frame-2", "frame-3"].includes(body.frameId));
    const room = createRoom(body.frameId, body.filterId);
    return json(request, 201, { roomId: room.roomId, ownerToken: room.ownerToken, inviteToken: room.inviteToken, viewToken: room.viewToken, expiresAt: room.expiresAt });
  }
  const match = url.pathname.match(/^\/api\/remote\/rooms\/([^/]+)(?:\/(uploads|complete))?$/);
  if (!match) return json(request, 404, { error: "Không tìm thấy lượt chụp." });
  const room = rooms.get(match[1]);
  if (!room) return json(request, 404, { error: "Không tìm thấy lượt chụp.", code: "ROOM_NOT_FOUND" });
  if (room.failure) return json(request, room.failure.status, { error: room.failure.message, code: room.failure.code });
  const role = roleFor(room, request);
  if (!role) return json(request, 401, { error: "Link không hợp lệ.", code: "INVALID_TOKEN" });
  if (Date.parse(room.expiresAt) < Date.now()) return json(request, 410, { error: "Lượt chụp đã hết hạn.", code: "ROOM_EXPIRED" });
  if (method === "GET" && !match[2]) return json(request, 200, snapshot(room, role));
  if (role === "viewer") return json(request, 403, { error: "Link này chỉ dùng để xem ảnh." });
  if ((role === "owner" && room.status !== "awaiting_host") || (role === "guest" && room.status !== "awaiting_guest")) {
    return json(request, 409, { error: "Ảnh của lượt này đã được lưu. Hãy cập nhật lại kết quả.", code: "ROOM_CONFLICT" });
  }
  if (method === "POST" && match[2] === "uploads") {
    assert.equal(body.capturedAt.length, 4, "Upload initialization must contain exactly four accepted photos.");
    assert(body.capturedAt.every(Number.isFinite));
    const batchId = randomUUID();
    const uploads = body.capturedAt.map((capturedAt, index) => ({ url: `${origin}/__remote-test-storage/${room.roomId}/${batchId}/${index}.png`, capturedAt }));
    room.batches.set(batchId, { role, uploads });
    return json(request, 200, { batchId, uploads: uploads.map(({ url }) => ({ url })) });
  }
  if (method === "POST" && match[2] === "complete") {
    const batch = room.batches.get(body.batchId);
    if (!batch || batch.role !== role || !batch.uploads.every(({ url: source }) => uploadedPaths.has(new URL(source).pathname))) {
      return json(request, 409, { error: "Chưa tải lên đủ bốn ảnh.", code: "INCOMPLETE_UPLOAD" });
    }
    room[role === "owner" ? "left" : "right"] = batch.uploads;
    room.status = role === "owner" ? "awaiting_guest" : "complete";
    return json(request, 200, snapshot(room, role));
  }
  return json(request, 405, { error: "Phương thức không được hỗ trợ." });
}

async function newPage() {
  const context = await browser.createBrowserContext(); contexts.push(context);
  await context.setDownloadBehavior({ policy: "allow", downloadPath: output });
  const page = await context.newPage();
  await configureTestDevice(page);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.exposeFunction("__recordRemoteUpload", (source, base64) => { imageBytes.set(new URL(source).pathname, Buffer.from(base64, "base64")); });
  await page.evaluateOnNewDocument(() => {
    window.__remoteCopied = []; window.__remoteDocumentId = `${Date.now()}-${Math.random()}`;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__remoteCopied.push(text); } } });
    // Puppeteer request interception does not expose arbitrary binary request
    // bodies losslessly. Record the original Blob separately, then let the real
    // upload request continue through fetch and the interception handler.
    const nativeFetch = window.fetch;
    window.fetch = async function (input, options) {
      const source = typeof input === "string" ? input : input.url;
      if (source.includes("/__remote-test-storage/") && options?.method?.toUpperCase() === "PUT") {
        const blob = options.body instanceof Blob ? options.body : new Blob([options.body]);
        const base64 = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.readAsDataURL(blob); });
        await window.__recordRemoteUpload(source, base64);
      }
      return nativeFetch.apply(this, arguments);
    };
  });
  await installSyntheticCamera(page);
  await page.setRequestInterception(true);
  page.on("request", (request) => { void intercept(request).catch(async (error) => { errors.push(error.stack || error.message); if (!request.isInterceptResolutionHandled()) await request.abort(); }); });
  return page;
}
const selector = (name) => `[data-testid="${name}"]`;
async function click(page, name) {
  await page.waitForFunction((testId) => { const button = document.querySelector(`[data-testid="${testId}"]`); return button && !button.disabled; }, { timeout: 30000 }, name);
  await page.$eval(selector(name), (button) => button.scrollIntoView({ block: "center" })); await page.click(selector(name));
}
async function phase(page, expected) {
  try {
    await page.waitForFunction((value) => document.querySelector(".camera-stage")?.dataset.phase === value, { timeout: 30000 }, expected);
  } catch (cause) {
    const state = await page.evaluate(() => ({ phase: document.querySelector(".camera-stage")?.dataset.phase, status: document.querySelector('[data-testid="remote-status"]')?.textContent, message: document.querySelector(".session-feedback")?.textContent, button: document.querySelector('[data-testid="remote-camera-action"]')?.textContent }));
    throw new Error(`Remote capture expected ${expected}, got ${JSON.stringify(state)}`, { cause });
  }
}
async function disabledOrAbsent(page, name) { return page.$eval(selector(name), (element) => element.disabled).catch(() => true); }
async function copyLink(page, name) {
  if (name === "remote-copy-owner" && await page.$eval(".remote-own-link", (details) => !details.open)) await page.click(".remote-own-link summary");
  const count = await page.evaluate(() => window.__remoteCopied.length);
  await click(page, name); await page.waitForFunction((previous) => window.__remoteCopied.length > previous, {}, count);
  const result = await page.evaluate(() => window.__remoteCopied.at(-1));
  const url = new URL(result); assert.equal(url.origin, origin); assert.equal(url.search, ""); return url;
}
async function verifySkipLink(page, refresh = false) {
  const fragment = new URL(page.url()).hash, documentId = await page.evaluate(() => window.__remoteDocumentId);
  assert.match(fragment, /^#(?:owner|invite|view)=.+/);
  const before = refresh ? await sourceBytes(page, await finishedSource(page)) : null;
  await page.focus(".skip-link"); await page.keyboard.press("Enter");
  await page.waitForFunction((expected) => location.hash === expected && document.activeElement?.id === "main", { timeout: 10000 }, fragment);
  assert.equal(new URL(page.url()).hash, fragment, "Keyboard skip navigation must preserve the role credential in the URL fragment.");
  assert.equal(await page.evaluate(() => window.__remoteDocumentId), documentId, "Skip navigation must not reload the page.");
  if (refresh) {
    const requestCount = requests.length; await click(page, "remote-refresh");
    await page.waitForNetworkIdle({ idleTime: 100, timeout: 15000 });
    const source = await finishedSource(page);
    assert(requests.length > requestCount, "Refetch must still reach the authenticated room API after keyboard skip navigation.");
    assert((await sourceBytes(page, source)).equals(before), "Refetch after skip navigation must preserve all eight photos.");
  }
}
async function captureFour(page, retake = false) {
  await page.bringToFront(); await click(page, "remote-camera-action"); await phase(page, "ready");
  let started = Date.now(); await click(page, "remote-camera-action");
  const photos = [], intervals = [];
  for (let row = 0; row < 4; row++) {
    await phase(page, "review");
    intervals.push(Date.now() - started);
    await page.waitForFunction(() => { const image = document.querySelector(".photo-review-image"); return image?.complete && image.naturalWidth > 0; });
    if (retake && row === 1) {
      const began = Date.now(); await click(page, "retake-photo"); await phase(page, "review");
      assert(Date.now() - began >= 4900, "Retake must also retain its five-second countdown.");
    }
    photos.push(await page.$eval(".photo-review-image", (image) => image.src));
    started = Date.now(); await click(page, "keep-photo");
  }
  await phase(page, "complete");
  assert(intervals.every((interval) => interval >= 4900), "Four photos must be captured separately, each after a real five-second countdown.");
  assert.equal(new Set(photos).size, 4, "Synthetic movement must produce four different shots.");
  return { photos, intervals };
}
function assertSavedPhotos(sources, photos) {
  assert.equal(sources.length, 4);
  for (let row = 0; row < 4; row++) assert(imageBytes.get(new URL(sources[row].url).pathname).equals(Buffer.from(photos[row].split(",")[1], "base64")), `Accepted photo ${row + 1} must upload without refiltering, replacement or re-encoding.`);
}
async function finishedSource(page) {
  await page.waitForFunction(() => { const image = document.querySelector('[data-testid="remote-composite-preview"]'); return image?.complete && image.naturalWidth > 0; }, { timeout: 60000 });
  return page.$eval(selector("remote-composite-preview"), (image) => image.src);
}
async function compositePixels(page, source, room) {
  const sources = room.left.concat(room.right).map(({ url }) => `data:image/png;base64,${imageBytes.get(new URL(url).pathname).toString("base64")}`);
  const result = await page.evaluate(async (finalSource, originals, frameId) => {
    const load = async (src) => { const image = new Image(); image.src = src; await image.decode(); return image; };
    const final = await load(finalSource), canvas = document.createElement("canvas"); canvas.width = final.width; canvas.height = final.height;
    const context = canvas.getContext("2d", { willReadFrequently: true }); context.drawImage(final, 0, 0);
    const compact = frameId !== "frame-1", ys = compact ? [60, 780, 1500, 2220] : [240, 960, 1680, 2400];
    const cells = [];
    for (let column = 0; column < 2; column++) for (let row = 0; row < 4; row++) {
      const image = await load(originals[column * 4 + row]);
      const probe = document.createElement("canvas"); probe.width = 1380; probe.height = 1035;
      const p = probe.getContext("2d", { willReadFrequently: true }); p.drawImage(image, 0, 0, 1380, 1035);
      const left = (compact ? (column ? 1020 : 60) : (column ? 1100 : 140)) * 1.5;
      let error = 0, samples = 0;
      for (const x of [0.22, 0.5, 0.78]) for (const y of [0.3, 0.5, 0.7]) {
        const px = Math.round(x * 1380), py = Math.round(y * 1035);
        const expected = p.getImageData(px, py, 2, 2).data, actual = context.getImageData(left + px, ys[row] * 1.5 + py, 2, 2).data;
        for (let channel = 0; channel < expected.length; channel++) if (channel % 4 !== 3) { error += Math.abs(actual[channel] - expected[channel]); samples++; }
      }
      cells.push({ column: column + 1, row: row + 1, meanError: error / samples });
    }
    return { width: final.width, height: final.height, cells };
  }, source, sources, room.frameId);
  assert.equal(result.width, room.frameId === "frame-1" ? 3240 : 3000); assert.equal(result.height, room.frameId === "frame-1" ? 5400 : 4575);
  assert(result.cells.every(({ meanError }) => meanError < 8), `All eight photo cells must match the correct accepted photo: ${JSON.stringify(result)}`);
  return result;
}
async function sourceBytes(page, source) {
  const base64 = await page.evaluate(async (src) => {
    const blob = await (await fetch(src)).blob(); return new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.readAsDataURL(blob); });
  }, source); return Buffer.from(base64, "base64");
}
async function verifyDownloadAndPrint(page, source, pdfName = null) {
  const expected = await sourceBytes(page, source);
  const before = new Map(readdirSync(output).map((name) => [name, statSync(path.join(output, name)).mtimeMs]));
  await click(page, "remote-download");
  let actual;
  for (let attempt = 0; attempt < 150; attempt++) {
    const filename = readdirSync(output).find((name) => name.endsWith(".png") && (!before.has(name) || statSync(path.join(output, name)).mtimeMs > before.get(name)));
    if (filename) { actual = readFileSync(path.join(output, filename)); break; } await delay(100);
  }
  assert(actual?.equals(expected), "Downloaded PNG must be byte-identical to the finished preview.");
  await page.evaluate(() => { window.__remotePrintCalls = 0; window.print = () => { window.__remotePrintCalls++; }; });
  await click(page, "remote-print"); await page.waitForFunction(() => window.__remotePrintCalls === 1);
  assert.equal(await page.$eval(selector("remote-print-image"), (image) => image.src), source, "Print must use the same full eight-photo composite.");
  if (pdfName) {
    await page.emulateMediaType("print");
    const pdf = Buffer.from(await page.pdf({ path: path.join(output, pdfName), printBackground: true, preferCSSPageSize: true }));
    const text = pdf.toString("latin1"); assert.equal((text.match(/\/Type\s*\/Page\b/g) || []).length, 1, "The two columns must fit on a single printed page.");
    assert(/\/Width 3000/.test(text) && /\/Height 4575/.test(text), "PDF must retain the complete Frame 2 raster.");
    await page.emulateMediaType(null);
  }
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
}
async function completedFixture(frameId) {
  const room = createRoom(frameId); room.status = "complete";
  for (let i = 0; i < 8; i++) {
    const source = `${origin}/__remote-test-storage/${room.roomId}/fixture/${i}.png`;
    const background = ["#98b8c8", "#d9bd91", "#6a8777", "#c5929b", "#c8aa83", "#a5abbc", "#93a47f", "#cc9e8d"][i];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="690"><rect width="920" height="690" fill="${background}"/><rect x="90" y="70" width="130" height="550" fill="#293442"/><circle cx="650" cy="340" r="160" fill="#f0dfc9"/><text x="440" y="570" font-size="90" fill="#342a27">${i + 1}</text></svg>`;
    imageBytes.set(new URL(source).pathname, await sharp(Buffer.from(svg)).png().toBuffer());
    room[i < 4 ? "left" : "right"].push({ url: source, capturedAt: Date.now() + i });
  }
  return room;
}

try {
  if (focusedSkipLink) {
    const roomFixture = await completedFixture("frame-2");
    for (const [fragment, credential] of [["owner", roomFixture.ownerToken], ["view", roomFixture.viewToken]]) {
      const page = await newPage(); await page.goto(`${origin}/remote/${roomFixture.roomId}#${fragment}=${credential}`, { waitUntil: "networkidle0" });
      await finishedSource(page); await verifySkipLink(page, true);
      tests.push({ name: `${fragment} keyboard skip link preserves role fragment, focuses main without reload, and keeps authenticated refresh/eight-photo PNG working`, passed: true });
      await page.browserContext().close();
    }
  } else {
  const owner = await newPage(); await owner.goto(`${origin}/remote`, { waitUntil: "networkidle0" });
  assert.equal(await owner.$$('input[type="password"], input[type="email"]').then((elements) => elements.length), 0, "Remote capture must not require user accounts.");
  await click(owner, "remote-frame-2"); await click(owner, "remote-filter-color");
  assert(await disabledOrAbsent(owner, "remote-download")); assert(await disabledOrAbsent(owner, "remote-print"));
  const ownerMutationsBeforeCapture = requests.filter(({ method }) => method !== "GET").length;
  const first = await captureFour(owner, true);
  console.log(`Remote ${TEST_DEVICE}: A accepted four photos and one retake.`);
  assert.equal(requests.filter(({ method }) => method !== "GET").length, ownerMutationsBeforeCapture, "Opening camera/countdown/review must not create rooms or upload photos before A accepts all four shots.");
  failNextPut = true; await click(owner, "remote-upload");
  await owner.waitForFunction(() => document.querySelector('[data-testid="remote-error"]')?.textContent.trim().length > 0, { timeout: 30000 });
  assert(await disabledOrAbsent(owner, "remote-download")); assert(await disabledOrAbsent(owner, "remote-print"));
  await click(owner, "remote-upload");
  await owner.waitForSelector(selector("remote-copy-invite"), { timeout: 30000 });
  const invite = await copyLink(owner, "remote-copy-invite"), ownerLink = await copyLink(owner, "remote-copy-owner");
  assert.match(invite.hash, /^#invite=.+/); assert.match(ownerLink.hash, /^#owner=.+/);
  const room = [...rooms.values()].find((entry) => entry.roomId === invite.pathname.split("/").at(-1));
  assert(room); assert.equal(rooms.size, 1, "Retry should reuse the same room rather than leak a second pending room.");
  assert.equal(room.frameId, "frame-2"); assert.equal(room.filterId, "koreanSoftBeauty"); assert.equal(room.status, "awaiting_guest");
  assertSavedPhotos(room.left, first.photos); assert.equal(room.right.length, 0);
  assert.equal(new URLSearchParams(invite.hash.slice(1)).get("invite"), room.inviteToken);
  assert(!invite.href.includes(room.ownerToken)); assert(!invite.href.includes(room.viewToken));
  await verifySkipLink(owner);
  const guest = await newPage(); await guest.goto(invite.href, { waitUntil: "networkidle0" });
  await guest.waitForSelector(selector("remote-camera-action"));
  await guest.waitForFunction(() => document.querySelectorAll('[data-testid="remote-strip-artwork"] image[href^="data:image/png"]').length === 4);
  assert.deepEqual(await guest.$$eval('[data-testid="remote-strip-artwork"] image[href^="data:image/png"]', (images) => images.map((image) => image.getAttribute("href"))), first.photos, "B must see all four of A's saved photos before starting the right column.");
  assert(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Guest camera layout must fit the selected device viewport.");
  assert(await disabledOrAbsent(guest, "remote-frame-1")); assert(await disabledOrAbsent(guest, "remote-filter-color"), "Guest must not change the owner's locked filter.");
  assert(await disabledOrAbsent(guest, "remote-download")); assert(await disabledOrAbsent(guest, "remote-print"));
  const guestMutationsBeforeCapture = requests.filter(({ method }) => method !== "GET").length;
  const second = await captureFour(guest);
  console.log(`Remote ${TEST_DEVICE}: B accepted four photos.`);
  assert.equal(requests.filter(({ method }) => method !== "GET").length, guestMutationsBeforeCapture, "B's camera/countdowns/reviews must not trigger uploads before all four shots are accepted.");
  await click(guest, "remote-upload");
  const guestSource = await finishedSource(guest); assert.equal(room.status, "complete"); assertSavedPhotos(room.right, second.photos);
  const pixels = await compositePixels(guest, guestSource, room);
  const view = await copyLink(guest, "remote-copy-result"); assert.match(view.hash, /^#view=.+/); assert(!view.href.includes(room.ownerToken) && !view.href.includes(room.inviteToken));
  await verifyDownloadAndPrint(guest, guestSource, "remote-frame-2-print.pdf");
  await guest.screenshot({ path: path.join(output, "guest-complete.png"), fullPage: true });
  const ownerDocument = await owner.evaluate(() => window.__remoteDocumentId);
  await owner.bringToFront(); await click(owner, "remote-refresh");
  const ownerSource = await finishedSource(owner); assert.equal(await owner.evaluate(() => window.__remoteDocumentId), ownerDocument, "Refresh must fetch room state without reloading the document.");
  assert((await sourceBytes(owner, ownerSource)).equals(await sourceBytes(guest, guestSource)), "Both people must receive the same final PNG.");
  await verifyDownloadAndPrint(owner, ownerSource);
  const reopened = await newPage(); await reopened.goto(ownerLink.href, { waitUntil: "networkidle0" });
  const reopenedSource = await finishedSource(reopened); await compositePixels(reopened, reopenedSource, room);
  assert((await sourceBytes(reopened, reopenedSource)).equals(await sourceBytes(owner, ownerSource)), "Owner link must restore all saved photos after closing the original document.");
  tests.push({ name: "A/B separate capture, real five-second countdowns, review/retake, failed-upload retry, locked settings, independent contexts, owner refresh and reopening", passed: true, ownerIntervals: first.intervals, guestIntervals: second.intervals });
  tests.push({ name: "Frame 2 complete eight-photo pixel mapping, byte-identical owner/guest/download PNG and single-page print PDF", passed: true, ...pixels });
  console.log(`Remote ${TEST_DEVICE}: eight-photo owner/guest/export/print checks complete.`);
  for (const page of [owner, guest, reopened]) await page.browserContext().close();

  for (const frameId of ["frame-1", "frame-3"]) {
    const roomFixture = await completedFixture(frameId), page = await newPage();
    await page.goto(`${origin}/remote/${roomFixture.roomId}#view=${roomFixture.viewToken}`, { waitUntil: "networkidle0" });
    const source = await finishedSource(page), pixelsFixture = await compositePixels(page, source, roomFixture);
    assert(await disabledOrAbsent(page, "remote-camera-action"), "Viewer links must not allow capture or overwrite.");
    await verifyDownloadAndPrint(page, source);
    for (const width of [320, 390, 768]) {
      await setTestViewport(page, { width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Remote result must not overflow at ${width}px.`);
    }
    await page.screenshot({ path: path.join(output, `${frameId}-viewer.png`), fullPage: true });
    tests.push({ name: `${frameId} viewer link restores eight fixed cells, full-size PNG, identical download/print and responsive layout`, passed: true, ...pixelsFixture });
    await page.browserContext().close();
  }
  for (const fixture of [
    { name: "expired", status: 410, message: "Lượt chụp đã hết hạn.", code: "ROOM_EXPIRED" },
    { name: "missing-config", status: 503, message: "Chức năng chụp từ xa chưa được cấu hình.", code: "REMOTE_NOT_CONFIGURED" },
    { name: "conflict", status: 409, message: "Lượt chụp đã được hoàn tất ở thiết bị khác. Hãy cập nhật lại.", code: "ROOM_CONFLICT" },
  ]) {
    const roomFixture = createRoom(); roomFixture.failure = fixture;
    const page = await newPage(); await page.goto(`${origin}/remote/${roomFixture.roomId}#invite=${roomFixture.inviteToken}`, { waitUntil: "networkidle0" });
    await page.waitForSelector(selector("remote-error"));
    assert((await page.$eval(selector("remote-error"), (element) => element.textContent)).trim().length > 0);
    assert(await disabledOrAbsent(page, "remote-download")); assert(await disabledOrAbsent(page, "remote-print")); assert(await disabledOrAbsent(page, "remote-camera-action"));
    tests.push({ name: `${fixture.name} response shows actionable error and blocks incomplete exports/capture`, passed: true });
    await page.browserContext().close();
  }
  if (TEST_DEVICE === "desktop") {
    const expiring = await completedFixture("frame-2"); expiring.expiresAt = new Date(Date.now() + 10000).toISOString();
    const page = await newPage(); await page.goto(`${origin}/remote/${expiring.roomId}#view=${expiring.viewToken}`, { waitUntil: "networkidle0" });
    await finishedSource(page);
    assert.equal(await disabledOrAbsent(page, "remote-download"), false, "A complete, unexpired result should initially permit export.");
    await page.waitForFunction(() => document.querySelector('[data-testid="remote-status"]')?.textContent.includes("hết hạn") && !document.querySelector('[data-testid="remote-composite-preview"]') && !document.querySelector('[data-testid="remote-print-image"]'), { timeout: 15000 });
    assert(await disabledOrAbsent(page, "remote-download")); assert(await disabledOrAbsent(page, "remote-print"));
    assert.equal(await page.$(selector("remote-composite-preview")), null, "An open tab must release the expired composite instead of continuing to show private photos.");
    assert.equal(await page.$(selector("remote-print-image")), null, "Expired photos must also be removed from the hidden print sheet.");
    tests.push({ name: "Expiry while a completed result is open clears the eight-photo preview/print raster and blocks saving/printing", passed: true });
    await page.browserContext().close();
  }
  configured = false;
  const notConfigured = await newPage(); await notConfigured.goto(`${origin}/remote`, { waitUntil: "networkidle0" });
  await notConfigured.waitForSelector(selector("remote-config-retry"));
  assert.match(await notConfigured.$eval(".remote-session", (element) => element.textContent), /chưa sẵn sàng|kết nối kho ảnh/);
  assert(await disabledOrAbsent(notConfigured, "remote-camera-action"), "Missing service configuration must be explained before users take four photos.");
  assert(await disabledOrAbsent(notConfigured, "remote-download")); assert(await disabledOrAbsent(notConfigured, "remote-print"));
  tests.push({ name: "New-room configuration preflight explains unavailable setup before camera/countdowns", passed: true });
  await notConfigured.browserContext().close(); configured = true;
  }
  const privateRequests = requests.filter(({ path: requestPath }) => requestPath !== "/api/remote/rooms");
  assert(privateRequests.length > 0 && privateRequests.every(({ authorization }) => authorization), "Room access and mutations must send bearer authorization headers.");
  assert(requests.every(({ body }) => !body || !Object.keys(body).some((key) => /token|secret/i.test(key))), "Role tokens must not be copied into JSON request bodies.");
  assert.deepEqual(errors, []);
  report.passed = true; report.requestCount = requests.length;
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  for (const [index, page] of (await browser.pages()).entries()) {
    if (!page.isClosed()) await page.screenshot({ path: path.join(output, `failure-${index}.png`), fullPage: true }).catch(() => {});
  }
  report.failure = error.stack || error.message; console.error(report.failure); process.exitCode = 1;
} finally {
  writeFileSync(path.join(output, focusedSkipLink ? "skip-link-results.json" : "results.json"), JSON.stringify(report, null, 2));
  await browser.close();
}
