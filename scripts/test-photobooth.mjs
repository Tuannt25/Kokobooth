import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { unzipSync } from "fflate";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice, setTestViewport, deviceOutput, waitForCompletedStrip } from "./helpers/test-device.mjs";

const origin = process.env.TEST_URL || "http://localhost:3000";
const chrome = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const output = path.resolve(...deviceOutput());
mkdirSync(output, { recursive: true });
assert(existsSync(chrome), "Set CHROME_PATH to a Chrome executable before running browser tests.");
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--use-fake-device-for-media-stream", "--disable-background-timer-throttling"] });
const errors = [];
const report = { camera: "Chromium fake device for native permission/fallback checks; controlled canvas.captureStream(30) for capture flows; no real camera used", tests: [], limitations: ["Physical iPhone and Android camera/save workflows still require a device check."] };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function phase(page, value, timeout = 15000) {
  try {
    await page.waitForFunction((expected) => document.querySelector(".camera-stage")?.dataset.phase === expected, { timeout }, value);
  } catch (error) {
    const actual = await page.evaluate(() => ({ phase: document.querySelector(".camera-stage")?.dataset.phase, message: document.querySelector(".session-feedback")?.textContent, button: document.querySelector(".button-primary")?.textContent }));
    throw new Error(`Expected phase ${value}, actual ${JSON.stringify(actual)}`, { cause: error });
  }
}
async function photoCount(page) { return (await stripPhotos(page)).length; }
async function stripPhotos(page) {
  return page.evaluate(() => document.querySelector(".camera-stage")?.dataset.phase === "complete"
    ? [...document.querySelectorAll(".photo-download img")].map((image) => image.src)
    : [...document.querySelectorAll(".strip-artwork image")].map((image) => image.getAttribute("href")));
}
async function reviewPhoto(page, timeout = 12000) {
  await phase(page, "review", timeout);
  await page.waitForFunction(() => {
    const image = document.querySelector(".photo-review-image");
    return image?.complete && image.naturalWidth > 0;
  }, { timeout });
  return page.$eval(".photo-review-image", (image) => image.src);
}
async function now(page) { return page.evaluate(() => Date.now()); }
async function keepPhoto(page) { await page.click('[data-testid="keep-photo"]'); }
async function downloadFile(page, selector, matches) {
  await waitForCompletedStrip(page);
  const before = new Map(readdirSync(output).map((name) => [name, statSync(path.join(output, name)).mtimeMs]));
  await page.click(selector);
  for (let count = 0; count < 100; count++) {
    const filename = readdirSync(output).find((name) => matches(name) && (!before.has(name) || statSync(path.join(output, name)).mtimeMs > before.get(name)));
    if (filename) return filename;
    await delay(100);
  }
  throw new Error(`Download should complete after clicking ${selector}. App status: ${await page.$eval(".session-feedback", (element) => element.textContent)}`);
}
async function primary(page) { await page.click(".button-primary"); }
async function readyPage(context, disableGpu = false, controlledCamera = false) {
  const page = await context.newPage();
  await setTestViewport(page, { width: 1280, height: 800 });
  await configureTestDevice(page);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.method() !== "GET" && /data:image|image\/jpeg|image\/png/.test(request.postData() || "")) errors.push("Photo data was sent over the network.");
  });
  await page.evaluateOnNewDocument(() => {
    window.previewCpuReadbacks = 0;
    const original = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      window.previewCpuReadbacks++;
      return original.apply(this, args);
    };
  });
  if (disableGpu) await page.evaluateOnNewDocument(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type === "webgl" || type === "webgl2" ? null : original.call(this, type, ...options);
    };
  });
  if (controlledCamera) await installSyntheticCamera(page);
  await page.goto(origin, { waitUntil: "networkidle0", timeout: 45000 });
  await page.bringToFront();
  return page;
}

try {
  const deniedContext = await browser.createBrowserContext();
  await deniedContext.overridePermissions(origin, []);
  const denied = await readyPage(deniedContext);
  await primary(denied);
  await phase(denied, "error");
  assert.equal(await photoCount(denied), 0);
  assert.match(await denied.$eval(".session-feedback", (element) => element.textContent), /quyền camera/);
  report.tests.push({ name: "Denied permission gives a retry message without starting capture", passed: true });
  await deniedContext.close();

  const fallbackContext = await browser.createBrowserContext();
  await fallbackContext.overridePermissions(origin, ["camera"]);
  const fallback = await readyPage(fallbackContext, true);
  await primary(fallback); await phase(fallback, "ready");
  assert.equal(await fallback.$eval(".camera-filter-preview", (canvas) => canvas.dataset.renderer), "native");
  const fallbackFrames = await fallback.$eval("video", (video) => video.getVideoPlaybackQuality().totalVideoFrames);
  await delay(800);
  assert(await fallback.$eval("video", (video, previous) => video.getVideoPlaybackQuality().totalVideoFrames > previous, fallbackFrames));
  assert.equal(await fallback.evaluate(() => window.previewCpuReadbacks), 0);
  report.tests.push({ name: "Unavailable GPU falls back to moving native video without a CPU filter loop", passed: true });
  await fallbackContext.close();

  const context = await browser.createBrowserContext();
  await context.overridePermissions(origin, ["camera"]);
  const page = await readyPage(context, false, true);
  await context.setDownloadBehavior({ policy: "allow", downloadPath: output });
  await primary(page);
  await phase(page, "ready");
  assert(await page.$eval("video", (video) => video.videoWidth > 0));
  await page.waitForSelector('.camera-filter-preview[data-preset="vintage-bw-film"][data-ready="true"]');
  const preview = await page.$eval(".camera-filter-preview", async (canvas) => {
    const video = document.querySelector("video");
    const gl = canvas.getContext("webgl");
    const data = new Uint8Array(canvas.width * canvas.height * 4);
    // Test-only readback, directly after the renderer draws a fresh video frame.
    await new Promise((resolve) => video.requestVideoFrameCallback(() => {
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      resolve();
    }));
    let warm = 0; let midCount = 0; let midTint = 0;
    for (let i = 0; i < data.length; i += 104) {
      if (data[i] > data[i + 2] && data[i] - data[i + 2] <= 20) warm++;
      if (data[i + 1] > 80 && data[i + 1] < 210) { midCount++; midTint += data[i] - data[i + 2]; }
    }
    const start = performance.now();
    const frames = Number(canvas.dataset.frames);
    const sourceFrames = video.getVideoPlaybackQuality().totalVideoFrames;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const seconds = (performance.now() - start) / 1000;
    return { width: canvas.width, height: canvas.height, warm, meanMidtoneTint: midTint / midCount,
      renderer: canvas.dataset.renderer, cpuReadbacks: window.previewCpuReadbacks,
      previewFps: (Number(canvas.dataset.frames) - frames) / seconds,
      sourceFps: (video.getVideoPlaybackQuality().totalVideoFrames - sourceFrames) / seconds };
  });
  assert(preview.width <= 960 && preview.width / preview.height === 4 / 3 && preview.warm > 100 && preview.meanMidtoneTint >= 12, "Live preview must retain the warm film tones at a bounded resolution.");
  assert.equal(preview.renderer, "webgl");
  assert.equal(preview.cpuReadbacks, 0, "Live preview must not read image pixels into JavaScript on every frame.");
  assert(preview.previewFps > 16 && preview.previewFps >= preview.sourceFps * 0.8, `Preview should follow camera frames without a 12fps limit: ${JSON.stringify(preview)}`);
  report.tests.push({ name: "GPU film preview follows camera frame rate without CPU pixel readbacks", passed: true, ...preview });
  await primary(page);
  await phase(page, "countdown");
  await page.screenshot({ path: path.join(output, "countdown-desktop.png"), fullPage: true });
  await delay(1000);
  await page.click('[aria-label="Tạm dừng chụp"]');
  await phase(page, "paused");
  await delay(4300);
  assert.equal(await photoCount(page), 0, "Pausing must cancel the old countdown.");
  report.tests.push({ name: "Pause cancels the running timer", passed: true });

  await page.evaluate(() => {
    window.originalToBlob = HTMLCanvasElement.prototype.toBlob;
    window.encodingPending = false;
    window.holdCaptureEncoding = true;
    // Mobile can return a PNG from its capture worker without calling toBlob
    // on the main thread. Delay that reply to exercise the same cancellation.
    const handler = Object.getOwnPropertyDescriptor(Worker.prototype, "onmessage");
    window.originalWorkerHandler = handler;
    Object.defineProperty(Worker.prototype, "onmessage", { ...handler, set(callback) {
      handler.set.call(this, function (event) {
        if (!window.holdCaptureEncoding) return callback.call(this, event);
        window.encodingPending = true;
        setTimeout(() => callback.call(this, event), 800);
      });
    } });
    HTMLCanvasElement.prototype.toBlob = function (callback, ...options) {
      window.encodingPending = true;
      window.originalToBlob.call(this, (blob) => setTimeout(() => callback(blob), 800), ...options);
    };
  });
  await primary(page);
  await page.waitForFunction(() => window.encodingPending, { timeout: 10000 });
  await page.click('[aria-label="Tạm dừng chụp"]'); await phase(page, "paused");
  await delay(1500);
  assert.equal(await photoCount(page), 0, "Pausing while asynchronous PNG encoding runs must discard the pending capture.");
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.originalToBlob; delete window.originalToBlob;
    window.holdCaptureEncoding = false;
    Object.defineProperty(Worker.prototype, "onmessage", window.originalWorkerHandler);
  });
  report.tests.push({ name: "Pause during asynchronous PNG encoding does not append a stale photo", passed: true });

  const intervals = [];
  let captureStart = await now(page);
  await primary(page);
  const rejectedPhoto = await reviewPhoto(page);
  intervals.push(await now(page) - captureStart);
  assert.equal(await photoCount(page), 0, "A captured photo must wait for approval before entering the strip.");
  await page.screenshot({ path: path.join(output, "review-desktop.png"), fullPage: true });
  await setTestViewport(page, { width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, "review-mobile.png"), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Photo review must fit a mobile viewport without horizontal overflow.");
  await setTestViewport(page, { width: 1280, height: 800 });
  await delay(5300);
  await phase(page, "review");
  assert.equal(await page.$eval(".photo-review-image", (image) => image.src), rejectedPhoto, "Waiting in review must not replace the pending photo.");
  assert.equal(await photoCount(page), 0, "Review must not automatically accept or take the next photo.");
  report.tests.push({ name: "A pending capture waits beyond another five seconds without entering the strip or taking another shot", passed: true });

  await page.evaluate(() => { document.querySelector("video").srcObject.getVideoTracks()[0].dispatchEvent(new Event("ended")); });
  await phase(page, "review");
  assert(await page.$eval("video", (video) => video.srcObject === null), "A disconnected camera must be released while keeping review available.");
  assert.equal(await page.$eval(".photo-review-image", (image) => image.src), rejectedPhoto, "Disconnecting during review must not lose the pending photo.");
  assert.equal(await photoCount(page), 0, "Disconnecting must not implicitly approve a pending photo.");

  let pending = rejectedPhoto;
  const accepted = [];
  for (let slot = 0; slot < 4; slot++) {
    assert.deepEqual(await stripPhotos(page), accepted, "Previously accepted photos must survive every review.");
    if (slot === 1) {
      const beforeRetake = pending;
      captureStart = await now(page);
      await page.$eval('[data-testid="retake-photo"]', (button) => { button.click(); button.click(); });
      await phase(page, "countdown");
      assert.deepEqual(await stripPhotos(page), accepted, "Retaking a pending photo must preserve earlier approved photos.");
      pending = await reviewPhoto(page);
      intervals.push(await now(page) - captureStart);
      assert.notEqual(pending, beforeRetake, "Retake must take a fresh webcam frame.");
      assert.deepEqual(await stripPhotos(page), accepted, "Retake must not create an accepted duplicate.");
      report.tests.push({ name: "Rapid repeated retake preserves the first approved photo and starts only one new countdown for the pending second slot", passed: true });
    }
    assert(pending.startsWith("data:image/png;base64,"), "Pending photos should avoid lossy JPEG compression.");
    if (slot === 3) {
      assert(await page.$eval("video", (video) => video.srcObject !== null), "Keep the camera available while the fourth photo still awaits approval.");
      assert.equal(await photoCount(page), 3, "The fourth photo must also be explicitly accepted.");
    }
    accepted.push(pending);
    captureStart = await now(page);
    if (slot === 1) await page.$eval('[data-testid="keep-photo"]', (button) => { button.click(); button.click(); });
    else await keepPhoto(page);
    await page.waitForFunction((count) => (document.querySelector(".camera-stage")?.dataset.phase === "complete"
      ? document.querySelectorAll(".photo-download img") : document.querySelectorAll(".strip-artwork image")).length === count, {}, accepted.length);
    assert.deepEqual(await stripPhotos(page), accepted, "Keep must append the exact pending PNG once.");
    if (slot < 3) {
      if (slot === 0) {
        await phase(page, "paused");
        assert(await page.$eval("video", (video) => video.srcObject === null), "Accepting while offline must not invent an active camera.");
        await primary(page); await phase(page, "ready");
        assert.deepEqual(await stripPhotos(page), accepted, "Reconnect must preserve the photo approved while offline.");
        captureStart = await now(page);
        await primary(page);
        report.tests.push({ name: "Camera loss during review preserves the pending PNG, offline approval commits it once, and reconnect preserves it", passed: true });
      }
      await phase(page, "countdown");
      pending = await reviewPhoto(page);
      intervals.push(await now(page) - captureStart);
    }
  }
  await phase(page, "complete");
  await waitForCompletedStrip(page);
  const captures = { images: await stripPhotos(page), cameraStopped: await page.$eval("video", (video) => video.srcObject === null) };
  assert.equal(captures.images.length, 4);
  assert(captures.images.every((image) => image.startsWith("data:image/png;base64,")), "Captured photos should avoid lossy JPEG compression.");
  assert(intervals.every((value) => value >= 4900), `Every shot needs its own 5-second countdown: ${intervals}`);
  assert.equal(new Set(captures.images.map((value) => createHash("sha256").update(value).digest("hex"))).size, 4, "The four photos must be distinct frames.");
  assert(captures.cameraStopped, "Release the camera only after accepting the fourth shot.");
  assert.equal(await page.$(".photo-review"), null, "The review UI closes after the fourth approval.");
  report.tests.push({ name: "Four distinct approved photos, separate five-second countdowns, camera released after the final approval", passed: true, intervalsMs: intervals });
  await page.screenshot({ path: path.join(output, "complete-desktop.png"), fullPage: true });

  const individualDownloads = [];
  for (let slot = 0; slot < 4; slot++) {
    const selector = `[data-testid="download-photo-${slot + 1}"]`;
    const link = await page.$eval(selector, (anchor) => ({ href: anchor.href, filename: anchor.download }));
    assert.equal(link.href, captures.images[slot], "Each separate download must use its corresponding accepted photo.");
    assert(link.filename.endsWith(".png"), "Separate photos should download as PNG files.");
    const stem = path.parse(link.filename).name;
    const individualFilename = await downloadFile(page, selector, (name) => name === link.filename || (name.startsWith(`${stem} (`) && name.endsWith(".png")));
    const bytes = readFileSync(path.join(output, individualFilename));
    const expectedBytes = Buffer.from(captures.images[slot].split(",")[1], "base64");
    assert(bytes.equals(expectedBytes), "Separate downloads must preserve every processed PNG byte without re-encoding.");
    const dimensions = await page.evaluate(async (src) => { const image = new Image(); image.src = src; await image.decode(); return { width: image.naturalWidth, height: image.naturalHeight }; }, captures.images[slot]);
    assert.equal(bytes.readUInt32BE(16), dimensions.width);
    assert.equal(bytes.readUInt32BE(20), dimensions.height);
    assert(dimensions.width >= 1380 && dimensions.height >= 1035, "Separate downloads must keep capture resolution.");
    individualDownloads.push({ photo: slot + 1, bytes: bytes.length, ...dimensions });
  }
  report.tests.push({ name: "All four individual PNG downloads exactly match the accepted processed photos at source resolution", passed: true, downloads: individualDownloads });

  const filename = await downloadFile(page, ".button-primary", (name) => name.endsWith(".png") && name.startsWith("kokobooth-"));
  const imageBuffer = readFileSync(path.join(output, filename));
  assert.equal(imageBuffer.readUInt32BE(16), 1800);
  assert.equal(imageBuffer.readUInt32BE(20), 5400);
  const pixels = await page.evaluate(async (data, captures) => {
    const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    let warmMonochrome = true; let nonEmpty = false; let tinted = 0; let maxExportDelta = 0;
    for (const [slot, y] of [240, 960, 1680, 2400].entries()) {
      const data = context.getImageData(270, (y + 40) * 1.5, 1200, 900).data;
      let min = 255; let max = 0;
      for (let index = 0; index < data.length; index += 1204) {
        warmMonochrome &&= data[index] >= data[index + 1] && data[index + 1] >= data[index + 2] && data[index] - data[index + 2] <= 20;
        if (data[index] - data[index + 2] >= 3) tinted++;
        min = Math.min(min, data[index]); max = Math.max(max, data[index]);
      }
      // The moving fake-camera shape can leave one sampled center almost flat.
      // Verify scene contrast over the strip and each slot's exact source pixels.
      nonEmpty ||= max - min > 20;
      const source = new Image(); source.src = captures[slot]; await source.decode();
      const expected = document.createElement("canvas"); expected.width = 1380; expected.height = 1035;
      const reference = expected.getContext("2d"); reference.imageSmoothingQuality = "high";
      reference.drawImage(source, 0, 0, 1380, 1035);
      const expectedPixels = reference.getImageData(60, 60, 1200, 900).data;
      for (let index = 0; index < data.length; index += 1204) for (let channel = 0; channel < 3; channel++) {
        maxExportDelta = Math.max(maxExportDelta, Math.abs(data[index + channel] - expectedPixels[index + channel]));
      }
    }
    const border = [...context.getImageData(36, 300, 1, 1).data];
    const paper = [...context.getImageData(900, 330, 1, 1).data];
    return { warmMonochrome, nonEmpty, tinted, maxExportDelta, border, paper };
  }, imageBuffer.toString("base64"), captures.images);
  assert(pixels.warmMonochrome && pixels.nonEmpty && pixels.tinted > 100, `All four photo regions must retain subtle warm monochrome: ${JSON.stringify(pixels)}`);
  assert(pixels.maxExportDelta <= 3, `PNG export should preserve the processed photo pixels, max difference ${pixels.maxExportDelta}.`);
  assert(pixels.border[0] > pixels.border[1] * 1.5 && pixels.border[3] === 255, "The red frame must be in the saved PNG.");
  assert(pixels.paper[0] > 240 && pixels.paper[3] === 255, "The saved PNG includes the paper background.");
  report.tests.push({ name: "1800×5400 PNG preserves four Vintage B&W Film photos and the unchanged colored frame", passed: true, bytes: imageBuffer.length, maxExportPixelDelta: pixels.maxExportDelta });

  const zipFilename = await downloadFile(page, '[data-testid="download-all"]', (name) => name.endsWith(".zip") && name.startsWith("kokobooth-"));
  const archive = unzipSync(readFileSync(path.join(output, zipFilename)));
  const pngEntries = Object.entries(archive).filter(([name]) => name.endsWith(".png"));
  assert.equal(pngEntries.length, 5, "One-click ZIP download must include the complete strip and all four separate photos.");
  for (const source of captures.images) {
    const expected = Buffer.from(source.split(",")[1], "base64");
    assert(pngEntries.some(([, bytes]) => Buffer.from(bytes).equals(expected)), "The ZIP must preserve every individual processed photo byte-for-byte.");
  }
  const stripEntries = pngEntries.filter(([, bytes]) => Buffer.from(bytes).readUInt32BE(16) === 1800 && Buffer.from(bytes).readUInt32BE(20) === 5400);
  assert.equal(stripEntries.length, 1, "The ZIP must contain one full-resolution framed 1800×5400 strip.");
  report.tests.push({ name: "One ZIP download includes the full-resolution framed strip and four exact separate PNG photos", passed: true, files: pngEntries.map(([name]) => name) });

  await page.click(".retake-button");
  assert.equal(await photoCount(page), 4, "Retake requires confirmation before clearing photos.");
  await page.click(".restart-confirmation button:last-child");
  await phase(page, "idle");
  assert.equal(await photoCount(page), 0);
  await primary(page); await phase(page, "ready"); await primary(page);
  const firstInterrupted = await reviewPhoto(page);
  await keepPhoto(page); await phase(page, "countdown");
  assert.deepEqual(await stripPhotos(page), [firstInterrupted]);
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await phase(page, "paused"); await delay(5100);
  assert.equal(await photoCount(page), 1);
  const interruption = await page.evaluate(() => ({ stream: Boolean(document.querySelector("video").srcObject), phase: document.querySelector(".camera-stage").dataset.phase, feedback: document.querySelector(".session-feedback").textContent }));
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
  await page.bringToFront();
  // Browsers may end a camera while hidden. Reconnect before independently testing
  // the explicit track-ended path; saved photos must survive both interruptions.
  if (!interruption.stream) {
    assert.match(interruption.feedback, /ngắt kết nối/);
    await primary(page); await phase(page, "ready");
    assert.equal(await photoCount(page), 1);
  }
  await page.evaluate(() => { document.querySelector("video").srcObject.getVideoTracks()[0].dispatchEvent(new Event("ended")); });
  await phase(page, "paused");
  assert.equal(await photoCount(page), 1);
  assert(await page.$eval("video", (video) => video.srcObject === null));
  await primary(page); await phase(page, "ready");
  assert.equal(await photoCount(page), 1);
  await primary(page);
  for (let slot = 1; slot < 4; slot++) {
    await reviewPhoto(page);
    assert.equal(await photoCount(page), slot, "Resumed photos still require approval.");
    await keepPhoto(page);
    if (slot < 3) await phase(page, "countdown");
  }
  await phase(page, "complete");
  assert.equal(await photoCount(page), 4);
  report.tests.push({ name: "Visibility interruption and camera disconnection preserve captures; reconnect resumes remaining shots", passed: true, browserEndedHiddenCamera: !interruption.stream });
  await setTestViewport(page, { width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, "complete-mobile.png"), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(errors.length, 0, errors.join("\n"));
  report.tests.push({ name: "No runtime errors, no photo uploads, mobile layout has no horizontal overflow", passed: true });
  report.passed = true;
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.passed = false;
  report.error = error.stack;
  report.runtimeErrors = errors;
  console.error(error);
  process.exitCode = 1;
} finally {
  writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  await browser.close();
}
