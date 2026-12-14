import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { browserModuleUrl } from "./helpers/browser-module.mjs";
import { configureTestDevice, deviceOutput, TEST_DEVICE } from "./helpers/test-device.mjs";

const output = path.resolve(...deviceOutput("beauty"));
const preset = process.env.PERFORMANCE_PRESET || "koreanSoftBeauty";
mkdirSync(output, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true, args: ["--disable-background-timer-throttling"],
});
const processing = browserModuleUrl("src/lib/photo-processing.ts");
const workerModule = browserModuleUrl("src/lib/photo-processing.worker.ts");
const seed = 2026121101234, tests = [], errors = [];
try {
  for (const mode of (process.env.PERFORMANCE_MODES || "worker,pixels,rejected").split(",")) {
    console.log(JSON.stringify({ running: mode, preset, device: TEST_DEVICE }));
    const failWorker = mode === "rejected";
    const context = await browser.createBrowserContext(), page = await context.newPage();
    await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
    await configureTestDevice(page);
    if (TEST_DEVICE === "desktop") await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
    page.on("pageerror", (error) => errors.push(error.message));
    await installSyntheticCamera(page);
    await page.evaluateOnNewDocument((mode, seed, workerModule) => {
      Date.now = () => seed;
      window.captureProbe = { sent: 0, completed: 0, detached: 0, maxGap: 0, ticks: 0, active: false, workerActive: false };
      const NativeWorker = Worker;
      window.Worker = class extends NativeWorker {
        constructor(url, options) {
          // A real worker rejects after receiving transferred pixels. This covers
          // fallback with a detached buffer, rather than just constructor failure.
          const script = mode === "rejected" ? "onmessage = e => postMessage({id:e.data.id})"
            : mode === "pixels" ? `self.OffscreenCanvas=undefined;
              const queued=[];self.onmessage=event=>queued.push(event);
              await import(${JSON.stringify(workerModule)});
              const handle=self.onmessage;for(const event of queued)handle(event);` : null;
          const replacement = script ? URL.createObjectURL(new Blob([script], { type: "text/javascript" })) : null;
          super(replacement || url, mode === "pixels" ? { type: "module" } : options);
          if (replacement) URL.revokeObjectURL(replacement);
          this.addEventListener("message", () => { window.captureProbe.completed++; window.captureProbe.workerActive = false; });
        }
        postMessage(value, transfer) {
          const probe = window.captureProbe;
          probe.sent++; probe.workerActive = true; probe.workerStart = performance.now();
          super.postMessage(value, transfer);
          if (value.pixels.byteLength === 0) probe.detached++;
        }
      };
      let last = performance.now();
      setInterval(() => {
        const now = performance.now(), probe = window.captureProbe;
        if (probe.active) probe.maxGap = Math.max(probe.maxGap, now - last);
        if (probe.workerActive) probe.ticks++;
        last = now;
      }, 16);
      window.previewPressure = false;
      const request = HTMLVideoElement.prototype.requestVideoFrameCallback;
      let simulatedMisses = 0;
      HTMLVideoElement.prototype.requestVideoFrameCallback = function (callback) {
        return request.call(this, (now, metadata) => {
          if (window.previewPressure) simulatedMisses += 2;
          callback(now, { ...metadata, presentedFrames: metadata.presentedFrames + simulatedMisses });
        });
      };
    }, mode, seed, workerModule);
    await page.goto(process.env.TEST_URL || "http://localhost:3000", { waitUntil: "networkidle0" });
    if (preset === "koreanSoftBeauty") await page.click('[data-testid="korean-beauty-toggle"]');
    await page.click(".button-primary");
    await page.waitForFunction(() => document.querySelector(".camera-filter-preview").dataset.ready === "true");
    if (mode === "worker" && preset === "koreanSoftBeauty") {
      const initial = await page.$eval(".camera-filter-preview", (canvas) => canvas.width);
      assert(initial <= 720, "High-DPI color preview must not inflate its pixel budget above 720px.");
      const cadence = await page.evaluate(async () => {
        const canvas = document.querySelector(".camera-filter-preview"), video = document.querySelector("video");
        const first = +canvas.dataset.frames, source = video.getVideoPlaybackQuality().totalVideoFrames, start = performance.now();
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const seconds = (performance.now() - start) / 1000;
        return { previewFps: (+canvas.dataset.frames - first) / seconds, sourceFps: (video.getVideoPlaybackQuality().totalVideoFrames - source) / seconds };
      });
      assert(cadence.previewFps >= cadence.sourceFps * .8 && cadence.previewFps > 15);
      await page.evaluate(() => { window.previewPressure = true; });
      await page.waitForFunction((initial) => document.querySelector(".camera-filter-preview").width < initial, { timeout: 6000 }, initial);
      const reduced = await page.$eval(".camera-filter-preview", (canvas) => canvas.width);
      await page.evaluate(() => { window.previewPressure = false; });
      await page.waitForFunction((initial) => document.querySelector(".camera-filter-preview").width === initial, { timeout: 16000 }, initial);
      tests.push({ name: "High-DPI live color cadence, adaptive reduction on missed frames, recovery after stable cadence", initial, reduced, cadence });
    }
    await page.evaluate(() => { window.captureProbe.active = true; window.captureProbe.maxGap = 0; });
    const start = Date.now(); await page.click(".button-primary");
    try {
      await page.waitForFunction(() => document.querySelector(".camera-stage").dataset.phase === "review", { timeout: 25000 });
    } catch (failure) {
      const state = await page.evaluate(() => ({ phase: document.querySelector(".camera-stage")?.dataset.phase,
        feedback: document.querySelector(".session-feedback")?.textContent, probe: window.captureProbe }));
      throw new Error(`${preset}/${mode} did not reach review: ${JSON.stringify(state)}`, { cause: failure });
    }
    await page.waitForFunction(() => document.querySelector(".photo-review-image")?.complete);
    assert(Date.now() - start >= 4900, "Offloading must keep the five-second shutter countdown.");
    const probe = await page.evaluate(() => { window.captureProbe.active = false; return window.captureProbe; });
    assert.equal(probe.sent, 1); assert.equal(probe.completed, 1); assert.equal(probe.detached, 1);
    if (!failWorker) {
      assert(probe.ticks >= 2, "The UI event loop must continue ticking during full-size color processing.");
      assert(probe.maxGap < 250, `Color capture must avoid a long synchronous processing stall: ${probe.maxGap}ms.`);
    }
    const pixels = await page.evaluate(async (processing, seed, preset) => {
      const photo = document.querySelector(".photo-review-image"), video = document.querySelector("video");
      const canvas = document.createElement("canvas"); canvas.width = photo.naturalWidth; canvas.height = photo.naturalHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(photo, 0, 0);
      const actual = ctx.getImageData(0, 0, canvas.width, canvas.height);
      ctx.setTransform(-1, 0, 0, 1, canvas.width, 0); ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const expected = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { applyPhotoFilter } = await import(processing); applyPhotoFilter(expected, preset, { seed, filmGrain: true });
      let maxError = 0;
      for (const [x, y] of [[100, 100], [canvas.width - 100, 100], [100, canvas.height - 100], [canvas.width - 100, canvas.height - 100]]) {
        const offset = (y * canvas.width + x) * 4;
        for (let c = 0; c < 4; c++) maxError = Math.max(maxError, Math.abs(actual.data[offset + c] - expected.data[offset + c]));
      }
      return { width: canvas.width, height: canvas.height, maxError };
    }, processing, seed, preset);
    assert.equal(pixels.width, preset === "koreanSoftBeauty" ? 1920 : 1380); assert.equal(pixels.height, preset === "koreanSoftBeauty" ? 1440 : 1035); assert.equal(pixels.maxError, 0);
    tests.push({ name: failWorker ? "Rejected worker with detached buffer falls back to frozen shutter pixels at full quality"
      : mode === "pixels" ? "Without OffscreenCanvas, worker filters transferable pixels and the UI encodes without applying the filter twice"
        : "Real bundled capture worker preserves color, resolution and UI responsiveness", probe, pixels });
    await page.screenshot({ path: path.join(output, `capture-${preset}-${mode}.png`), fullPage: true });
    await context.close();
  }
  assert.deepEqual(errors, []);
  const report = { passed: true, preset, tests, errors, input: "Synthetic camera only; simulated missed-frame metadata tests adaptation, not actual weak-device speed." };
  writeFileSync(path.join(output, preset === "koreanSoftBeauty" ? "color-performance.json" : "bw-performance.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); }
