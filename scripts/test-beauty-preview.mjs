import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { unzipSync } from "fflate";
import { browserModuleUrl } from "./helpers/browser-module.mjs";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice, setTestViewport, deviceOutput, waitForCompletedStrip } from "./helpers/test-device.mjs";

const origin = process.env.TEST_URL || "http://localhost:3000";
const output = path.resolve(...deviceOutput("beauty"));
mkdirSync(output, { recursive: true });
const processingUrl = browserModuleUrl("src/lib/photo-processing.ts");
const rendererUrl = browserModuleUrl("src/lib/photo-preview.ts");
const captureSeed = 2026121101234;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--disable-background-timer-throttling"],
});
const errors = [], tests = [];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function phase(page, expected) {
  await page.waitForFunction((value) => document.querySelector(".camera-stage")?.dataset.phase === value, { timeout: 20000 }, expected);
}
async function pending(page) {
  await phase(page, "review");
  await page.waitForFunction(() => document.querySelector(".photo-review-image")?.complete && document.querySelector(".photo-review-image")?.naturalWidth > 0);
  return page.$eval(".photo-review-image", (image) => image.src);
}
async function toggle(page, enabled) {
  const selector = '[data-testid="korean-beauty-toggle"]';
  assert.equal(await page.$eval(selector, (button) => button.disabled), false, "The beauty toggle must be available in every phase.");
  if (await page.$eval(selector, (button) => button.getAttribute("aria-pressed")) !== String(enabled)) await page.click(selector);
  assert.equal(await page.$eval(selector, (button) => button.getAttribute("aria-pressed")), String(enabled));
}
async function download(page, selector, matches) {
  await waitForCompletedStrip(page);
  const before = new Map(readdirSync(output).map((name) => [name, statSync(path.join(output, name)).mtimeMs]));
  await page.click(selector);
  for (let i = 0; i < 150; i++) {
    const name = readdirSync(output).find((candidate) => matches(candidate) && (!before.has(candidate) || statSync(path.join(output, candidate)).mtimeMs > before.get(candidate)));
    if (name) return readFileSync(path.join(output, name));
    await delay(100);
  }
  throw new Error(`Download did not complete: ${selector}`);
}

try {
  if (!process.env.BEAUTY_FALLBACK_ONLY) {
  const fixture = await browser.newPage();
  await setTestViewport(fixture, { width: 1400, height: 1100 });
  fixture.on("pageerror", (error) => errors.push(error.message));
  await fixture.goto("about:blank");
  const gpu = await fixture.evaluate(async (processingUrl, rendererUrl) => {
    const { applyPhotoFilter, getCaptureGeometry } = await import(processingUrl);
    const { createPhotoPreviewRenderer } = await import(rendererUrl);
    const makeCanvas = (width, height) => { const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height; return canvas; };
    const source = makeCanvas(960, 540), ctx = source.getContext("2d");
    const colors = [[22, 18, 16], [188, 139, 117], [245, 235, 225], [85, 120, 170], [48, 100, 65], [175, 137, 152]];
    colors.forEach((rgb, i) => { ctx.fillStyle = `rgb(${rgb.join(",")})`; ctx.fillRect(i % 3 * 320, Math.floor(i / 3) * 270, 320, 270); });
    const video = document.createElement("video"); video.muted = true; video.playsInline = true;
    const stream = source.captureStream(30); video.srcObject = stream;
    let frame = 0;
    const pump = () => { ctx.drawImage(source, 0, 0); frame = requestAnimationFrame(pump); };
    frame = requestAnimationFrame(pump); await video.play();
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    const canvas = makeCanvas(640, 480); canvas.style.cssText = "width:640px;height:480px";
    document.body.append(canvas);
    const renderer = createPhotoPreviewRenderer(canvas, "koreanSoftBeauty");
    if (!renderer) throw new Error("Beauty WebGL shader must compile.");
    let cpuReadbacks = 0;
    const originalReadback = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) { cpuReadbacks++; return originalReadback.apply(this, args); };
    for (let i = 0; i < 10; i++) if (!renderer.render(video)) throw new Error("Beauty preview must render.");
    CanvasRenderingContext2D.prototype.getImageData = originalReadback;
    const gl = canvas.getContext("webgl"), raw = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    const actual = new Uint8ClampedArray(raw.length);
    for (let y = 0; y < canvas.height; y++) actual.set(raw.subarray((canvas.height - 1 - y) * canvas.width * 4, (canvas.height - y) * canvas.width * 4), y * canvas.width * 4);
    const geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, canvas.width, canvas.height);
    const cpu = makeCanvas(geometry.width, geometry.height), cpuContext = cpu.getContext("2d", { willReadFrequently: true });
    cpuContext.translate(cpu.width, 0); cpuContext.scale(-1, 1);
    cpuContext.drawImage(video, geometry.sourceX, geometry.sourceY, geometry.sourceWidth, geometry.sourceHeight, 0, 0, cpu.width, cpu.height);
    const expected = cpuContext.getImageData(0, 0, cpu.width, cpu.height); applyPhotoFilter(expected, "koreanSoftBeauty"); cpuContext.putImageData(expected, 0, 0);
    const region = (pixels, x, y) => {
      const rgb = [0, 0, 0];
      for (let yy = y; yy < y + 20; yy++) for (let xx = x; xx < x + 20; xx++) for (let ch = 0; ch < 3; ch++) rgb[ch] += pixels[(yy * canvas.width + xx) * 4 + ch] / 400;
      return rgb;
    };
    const samples = [[40, 80], [310, 80], [580, 80], [40, 380], [310, 380], [580, 380], [4, 4], [610, 450]].map(([x, y]) => {
      const cpuRGB = region(expected.data, x, y), gpuRGB = region(actual, x, y);
      return { x, y, cpuRGB, gpuRGB, error: Math.max(...gpuRGB.map((value, ch) => Math.abs(value - cpuRGB[ch]))) };
    });
    // An exact-size second source exercises the spatial detail bands, rather
    // than letting resize interpolation dominate the CPU/GPU comparison.
    const textureSource = makeCanvas(640, 480), textureContext = textureSource.getContext("2d");
    const texture = textureContext.createImageData(640, 480);
    const softLevels = [70, 70, 78, 97, 121, 158, 177, 185, 185];
    for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
      const offset = (y * 640 + x) * 4;
      let color;
      if (y < 160) {
        const value = x < 316 ? 70 : x > 324 ? 185 : softLevels[x - 316];
        color = [value, value, value];
      } else if (y < 320) {
        const noise = (x * 37 + y * 23 + x * y * 7) % 17 - 8;
        color = (x < 320 ? [188, 139, 117] : [76, 119, 169]).map((value) => value + noise);
      } else color = x < 320 ? [25, 22, 20] : [188, 139, 117];
      texture.data.set([...color, 255], offset);
    }
    textureContext.putImageData(texture, 0, 0);
    const textureVideo = document.createElement("video"); textureVideo.muted = true; textureVideo.playsInline = true;
    const textureStream = textureSource.captureStream(30); textureVideo.srcObject = textureStream;
    let texturePump = 0;
    const pumpTexture = () => { textureContext.drawImage(textureSource, 0, 0); texturePump = requestAnimationFrame(pumpTexture); };
    texturePump = requestAnimationFrame(pumpTexture); await textureVideo.play();
    await new Promise((resolve) => textureVideo.requestVideoFrameCallback(resolve));
    await new Promise((resolve) => textureVideo.requestVideoFrameCallback(resolve));
    if (!renderer.render(textureVideo)) throw new Error("Beauty texture preview must render.");
    const textureRaw = new Uint8Array(640 * 480 * 4); gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, textureRaw);
    const textureGPU = new Uint8ClampedArray(textureRaw.length);
    for (let y = 0; y < 480; y++) textureGPU.set(textureRaw.subarray((479 - y) * 640 * 4, (480 - y) * 640 * 4), y * 640 * 4);
    const textureCPUCanvas = makeCanvas(640, 480), textureCPUContext = textureCPUCanvas.getContext("2d", { willReadFrequently: true });
    textureCPUContext.translate(640, 0); textureCPUContext.scale(-1, 1); textureCPUContext.drawImage(textureVideo, 0, 0, 640, 480);
    const textureCPU = textureCPUContext.getImageData(0, 0, 640, 480); applyPhotoFilter(textureCPU, "koreanSoftBeauty");
    textureCPUContext.putImageData(textureCPU, 0, 0);
    let textureMaxError = 0, textureErrorSum = 0, textureSampleCount = 0;
    for (let y = 12; y < 468; y += 3) for (let x = 12; x < 628; x += 3) {
      if (Math.abs(y - 160) < 6 || Math.abs(y - 320) < 6 || (y > 160 && Math.abs(x - 320) < 6)) continue;
      for (let ch = 0; ch < 3; ch++) {
        const offset = (y * 640 + x) * 4 + ch;
        const difference = Math.abs(textureGPU[offset] - textureCPU.data[offset]);
        textureMaxError = Math.max(textureMaxError, difference); textureErrorSum += difference; textureSampleCount++;
      }
    }
    const columnLuma = (pixels, x) => {
      let sum = 0;
      for (let y = 32; y < 128; y++) {
        const offset = (y * 640 + x) * 4;
        sum += pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722;
      }
      return sum / 96;
    };
    const cpuSoftSlope = columnLuma(textureCPU.data, 318) - columnLuma(textureCPU.data, 319);
    const gpuSoftSlope = columnLuma(textureGPU, 318) - columnLuma(textureGPU, 319);
    let cadenceReadbacks = 0;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) { cadenceReadbacks++; return originalReadback.apply(this, args); };
    const cadenceStart = performance.now(), sourceStart = textureVideo.getVideoPlaybackQuality().totalVideoFrames;
    let renderedFrames = 0, renderRequest = 0;
    const renderFrame = () => { if (renderer.render(textureVideo)) renderedFrames++; renderRequest = textureVideo.requestVideoFrameCallback(renderFrame); };
    renderRequest = textureVideo.requestVideoFrameCallback(renderFrame);
    await new Promise((resolve) => setTimeout(resolve, 2000)); textureVideo.cancelVideoFrameCallback(renderRequest);
    CanvasRenderingContext2D.prototype.getImageData = originalReadback;
    const cadenceSeconds = (performance.now() - cadenceStart) / 1000;
    const cadence = { previewFps: renderedFrames / cadenceSeconds, sourceFps: (textureVideo.getVideoPlaybackQuality().totalVideoFrames - sourceStart) / cadenceSeconds, cpuReadbacks: cadenceReadbacks };
    renderer.render(video); // Restore the reference color patches for the screenshot.
    const unavailable = makeCanvas(4, 3); unavailable.getContext = () => null;
    const fallback = createPhotoPreviewRenderer(unavailable, "koreanSoftBeauty") === null;
    const contextLoss = gl.getExtension("WEBGL_lose_context"); let lossHandled = false, restored = false;
    if (contextLoss) {
      canvas.dataset.ready = "true";
      const lost = new Promise((resolve) => canvas.addEventListener("webglcontextlost", resolve, { once: true }));
      contextLoss.loseContext(); await lost;
      lossHandled = canvas.dataset.ready === "false" && renderer.render(video) === false;
      await new Promise((resolve) => setTimeout(resolve, 100));
      const restoration = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Beauty GPU restoration timed out.")), 5000);
        canvas.addEventListener("webglcontextrestored", () => { clearTimeout(timeout); resolve(); }, { once: true });
      });
      contextLoss.restoreContext(); await restoration; restored = renderer.render(video);
    }
    document.body.style.cssText = "margin:24px;background:#faf7f0;font:16px sans-serif";
    const title = document.createElement("h1"); title.textContent = "Korean Beauty: synthetic CPU capture / GPU preview";
    const row = document.createElement("div"); row.style.cssText = "display:flex;gap:24px"; row.append(cpu, canvas); document.body.prepend(title); document.body.append(row);
    window.cleanupBeautyFixture = () => {
      cancelAnimationFrame(frame); cancelAnimationFrame(texturePump); renderer.destroy();
      [...stream.getTracks(), ...textureStream.getTracks()].forEach((track) => track.stop());
    };
    return { cpuReadbacks, width: canvas.width, height: canvas.height, samples, maxPatchError: Math.max(...samples.map((sample) => sample.error)),
      texture: { maxError: textureMaxError, meanError: textureErrorSum / textureSampleCount, cpuSoftSlope, gpuSoftSlope }, cadence, fallback, lossHandled, restored };
  }, processingUrl, rendererUrl);
  assert.equal(gpu.cpuReadbacks, 0, "Normal beauty preview must not read pixels into JavaScript.");
  assert.equal(gpu.width / gpu.height, 4 / 3);
  assert(gpu.maxPatchError <= 4, `Preview and capture should share their color response: ${gpu.maxPatchError}.`);
  assert(gpu.samples[0].gpuRGB[1] > gpu.samples[2].gpuRGB[1] + 100, "Preview must mirror exactly once and remain upright.");
  assert(gpu.samples[5].gpuRGB[2] > gpu.samples[5].gpuRGB[0] + 40, "Blue scene patches must remain colored after the same crop/mirror as capture.");
  assert(gpu.texture.maxError <= 4 && gpu.texture.meanError <= 1, `Textured skin and feature detail must match CPU processing closely: ${JSON.stringify(gpu.texture)}.`);
  assert(Math.abs(gpu.texture.cpuSoftSlope - gpu.texture.gpuSoftSlope) <= 2.5, "Preview must retain the capture's softened feature detail enhancement.");
  assert.equal(gpu.cadence.cpuReadbacks, 0, "The stronger live detail shader must still avoid CPU readbacks.");
  assert(gpu.cadence.previewFps > 15 && gpu.cadence.previewFps >= gpu.cadence.sourceFps * 0.8, `Beauty preview must follow the source frame cadence: ${JSON.stringify(gpu.cadence)}.`);
  assert(gpu.fallback && gpu.lossHandled && gpu.restored, "Unsupported/lost WebGL must be handled and restoration must render again.");
  await fixture.screenshot({ path: path.join(output, "preview-fixture.png"), fullPage: true });
  await fixture.evaluate(() => window.cleanupBeautyFixture()); await fixture.close();
  tests.push({ name: "Beauty GPU/CPU color, crop and mirror parity; zero preview CPU readbacks; context recovery", passed: true, ...gpu });

  if (!process.env.BEAUTY_FIXTURE_ONLY) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await setTestViewport(page, { width: 1280, height: 800 });
  await configureTestDevice(page);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (request.method() !== "GET" && /data:image|image\/png|image\/jpeg/.test(request.postData() || "")) errors.push("Photo pixels were uploaded."); });
  await context.setDownloadBehavior({ policy: "allow", downloadPath: output });
  await page.evaluateOnNewDocument((seed) => {
    // Fix only the captured grain seed. Native timers and performance.now()
    // continue normally, so countdown and moving-preview checks remain real.
    window.beautyCaptureSeed = seed;
    window.beautyOriginalDateNow = Date.now;
    Date.now = () => seed;
    window.beautyWorkerCaptures = 0;
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", (event) => { if (event.data.blob instanceof Blob) window.beautyWorkerCaptures++; });
      }
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas"); canvas.width = 1920; canvas.height = 1440;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#bc8b75"; ctx.fillRect(0, 0, 1920, 1440);
      ctx.fillStyle = "#426b9b"; ctx.fillRect(0, 0, 640, 1440);
      ctx.fillStyle = "#263c2b"; ctx.fillRect(1280, 0, 640, 1440);
      ctx.fillStyle = "#af8998"; ctx.fillRect(0, 0, 1920, 320);
      ctx.fillStyle = "#211e1b"; ctx.fillRect(900, 400, 90, 640);
      const stream = canvas.captureStream(30), track = stream.getVideoTracks()[0];
      const pump = () => { if (track.readyState === "ended") return; ctx.drawImage(canvas, 0, 0); requestAnimationFrame(pump); };
      requestAnimationFrame(pump); return stream;
    };
    window.beautyReadbacks = 0;
    const original = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) { window.beautyReadbacks++; return original.apply(this, args); };
  }, captureSeed);
  await page.goto(origin, { waitUntil: "networkidle0", timeout: 45000 }); await page.bringToFront();
  await toggle(page, false);
  await page.click(".button-primary"); await phase(page, "ready");
  const beforeLayout = await page.evaluate(() => Object.fromEntries([".camera-stage", ".strip-artwork", ".button-primary"].map((selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return [selector, { x: r.x, y: r.y, width: r.width, height: r.height }]; })));
  await toggle(page, true); await page.waitForFunction(() => document.querySelector(".camera-filter-preview")?.dataset.ready === "true");
  const reads = await page.evaluate(() => window.beautyReadbacks); await delay(1000);
  assert.equal(await page.evaluate(() => window.beautyReadbacks), reads, "GPU live beauty should perform no recurring CPU pixel readback.");
  const afterLayout = await page.evaluate(() => Object.fromEntries([".camera-stage", ".strip-artwork", ".button-primary"].map((selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return [selector, { x: r.x, y: r.y, width: r.width, height: r.height }]; })));
  assert.deepEqual(afterLayout, beforeLayout, "The toggle must not resize or move the camera, strip or capture button.");
  await toggle(page, false); const started = Date.now(); await page.click(".button-primary"); await phase(page, "countdown");
  await delay(1000); await toggle(page, true);
  const first = await pending(page);
  assert.equal(await page.evaluate(() => window.beautyWorkerCaptures), 1, "The real application must process the color capture in its bundled worker.");
  assert(Date.now() - started >= 4900, "Changing filter must not shorten the five-second countdown.");
  const capture = await page.evaluate(async (src, processingUrl) => {
    const image = new Image(); image.src = src; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
    const actual = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { applyPhotoFilter, getCaptureGeometry } = await import(processingUrl);
    const video = document.querySelector("video"), geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, image.width, image.height);
    ctx.translate(canvas.width, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, geometry.sourceX, geometry.sourceY, geometry.sourceWidth, geometry.sourceHeight, 0, 0, canvas.width, canvas.height);
    const expected = ctx.getImageData(0, 0, canvas.width, canvas.height); applyPhotoFilter(expected, "koreanSoftBeauty", { seed: window.beautyCaptureSeed, filmGrain: true });
    let maxDelta = 0, colored = 0;
    for (let i = 0; i < actual.data.length; i += 104) {
      for (let ch = 0; ch < 3; ch++) maxDelta = Math.max(maxDelta, Math.abs(actual.data[i + ch] - expected.data[i + ch]));
      if (Math.abs(actual.data[i] - actual.data[i + 2]) > 30) colored++;
    }
    return { width: image.width, height: image.height, sourceWidth: video.videoWidth, sourceHeight: video.videoHeight, maxDelta, colored };
  }, first, processingUrl);
  assert.equal(capture.width, capture.sourceWidth); assert.equal(capture.height, capture.sourceHeight);
  assert(capture.maxDelta <= 1, `Beauty capture must apply the selected filter once to the mirrored source frame: ${capture.maxDelta}.`);
  assert(capture.colored > 1000, "A toggle during countdown must select beauty color at shutter time.");
  // Later captures keep real unique timestamps (also used as React keys).
  // Only this exact-pixel reference capture needs a pinned grain seed.
  await page.evaluate(() => { Date.now = window.beautyOriginalDateNow; });
  await toggle(page, false); assert.equal(await pending(page), first, "Toggling in review must not reprocess the pending PNG.");
  await page.click('[data-testid="keep-photo"]'); await phase(page, "countdown");
  const second = await pending(page);
  assert.notEqual(first, second, "OFF should restore the existing monochrome processing for the next photo.");
  await page.click('[data-testid="keep-photo"]'); await phase(page, "countdown");
  const thirdOff = await pending(page); await toggle(page, true);
  assert.equal(await pending(page), thirdOff, "Turning beauty on in review must leave the existing photo intact.");
  await page.click('[data-testid="retake-photo"]'); await phase(page, "countdown"); const third = await pending(page);
  assert.notEqual(third, thirdOff, "Retake must use the newly selected filter.");
  assert.deepEqual(await page.$$eval(".strip-artwork image", (images) => images.map((image) => image.getAttribute("href"))), [first, second], "Retake and beauty toggling must preserve accepted photos.");
  await toggle(page, false); await page.click('[data-testid="keep-photo"]'); await phase(page, "countdown");
  const fourth = await pending(page); await page.click('[data-testid="keep-photo"]'); await phase(page, "complete");
  const accepted = [first, second, third, fourth];
  await toggle(page, true); await toggle(page, false);
  await waitForCompletedStrip(page);
  assert.deepEqual(await page.$$eval(".photo-download img", (images) => images.map((image) => image.src)), accepted, "Toggling after completion must not change any baked capture.");
  await page.screenshot({ path: path.join(output, "complete-desktop.png"), fullPage: true });
  tests.push({ name: "OFF default, unchanged layout, toggle at shutter time, native beauty resolution, single application, review/retake/accepted photos", passed: true, ...capture });

  const individual = await download(page, '[data-testid="download-photo-1"]', (name) => name.startsWith("kokobooth-anh-01-") && name.endsWith(".png"));
  assert(individual.equals(Buffer.from(first.split(",")[1], "base64")), "The individual download must preserve beauty PNG bytes exactly.");
  const strip = await download(page, ".button-primary", (name) => name.startsWith("kokobooth-noel-") && name.endsWith(".png"));
  assert.equal(strip.readUInt32BE(16), 1800); assert.equal(strip.readUInt32BE(20), 5400);
  const stripDelta = await page.evaluate(async (base64, first) => {
    const strip = new Image(); strip.src = `data:image/png;base64,${base64}`; await strip.decode();
    const source = new Image(); source.src = first; await source.decode();
    const canvas = document.createElement("canvas"); canvas.width = strip.width; canvas.height = strip.height;
    const ctx = canvas.getContext("2d"); ctx.drawImage(strip, 0, 0);
    const actual = ctx.getImageData(270, 420, 1200, 900).data;
    const expected = document.createElement("canvas"); expected.width = 1380; expected.height = 1035;
    const ref = expected.getContext("2d"); ref.imageSmoothingQuality = "high"; ref.drawImage(source, 0, 0, 1380, 1035);
    const reference = ref.getImageData(60, 60, 1200, 900).data;
    let max = 0; for (let i = 0; i < actual.length; i += 1204) for (let ch = 0; ch < 3; ch++) max = Math.max(max, Math.abs(actual[i + ch] - reference[i + ch]));
    return max;
  }, strip.toString("base64"), first);
  assert(stripDelta <= 3, `Framed export must retain beauty pixels without applying a second filter: ${stripDelta}.`);
  const zip = unzipSync(await download(page, '[data-testid="download-all"]', (name) => name.endsWith(".zip")));
  for (const src of accepted) assert(Object.values(zip).some((bytes) => Buffer.from(bytes).equals(Buffer.from(src.split(",")[1], "base64"))), "The ZIP must preserve every mixed beauty/OFF capture byte for byte.");
  tests.push({ name: "Beauty individual PNG, framed PNG and mixed-preset ZIP preserve baked capture pixels", passed: true, maxFramedExportDelta: stripDelta });
  await setTestViewport(page, { width: 320, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "The small beauty toggle must not cause mobile overflow.");
  await toggle(page, true); await page.screenshot({ path: path.join(output, "complete-mobile.png"), fullPage: true });
  await context.close();
  }
  }
  if (!process.env.BEAUTY_FIXTURE_ONLY) {
    const fallbackContext = await browser.createBrowserContext();
    const fallback = await fallbackContext.newPage();
    await setTestViewport(fallback, { width: 1280, height: 800 });
    await configureTestDevice(fallback);
    fallback.on("pageerror", (error) => errors.push(error.message));
    await installSyntheticCamera(fallback);
    await fallback.evaluateOnNewDocument((seed) => {
      window.beautyCaptureSeed = seed;
      Date.now = () => seed;
      // Also exercise the no-Worker path: retain a usable full-quality capture.
      window.Worker = class { constructor() { throw new Error("Worker unavailable in this synthetic fixture"); } };
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === "webgl" || kind === "webgl2" ? null : getContext.call(this, kind, ...options);
      };
      window.fallbackReadbacks = 0;
      const getImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...args) {
        window.fallbackReadbacks++;
        return getImageData.apply(this, args);
      };
    }, captureSeed);
    await fallback.goto(origin, { waitUntil: "networkidle0", timeout: 45000 });
    await fallback.bringToFront(); await toggle(fallback, true);
    await fallback.click(".button-primary"); await phase(fallback, "ready");
    const before = await fallback.evaluate(() => ({
      frames: document.querySelector("video").getVideoPlaybackQuality().totalVideoFrames,
      readbacks: window.fallbackReadbacks,
    }));
    await delay(1000);
    const preview = await fallback.evaluate(() => {
      const video = document.querySelector("video"), canvas = document.querySelector(".camera-filter-preview");
      return {
        frames: video.getVideoPlaybackQuality().totalVideoFrames,
        readbacks: window.fallbackReadbacks,
        renderer: canvas.dataset.renderer,
        canvasReady: canvas.dataset.ready,
        filter: getComputedStyle(video).filter,
      };
    });
    assert.equal(preview.renderer, "native", "Unavailable WebGL should use native moving video.");
    assert.equal(preview.canvasReady, "false", "Do not expose a blank or stale GPU canvas.");
    assert(preview.frames > before.frames + 5, "The synthetic camera video must keep moving while beauty is enabled without GPU.");
    assert.equal(before.readbacks, 0); assert.equal(preview.readbacks, 0, "Native fallback must not run a recurring CPU beauty loop.");
    const expectedFallbackFilter = await fallback.evaluate(async (processingUrl) => {
      const { PHOTO_FILTER_PRESETS } = await import(processingUrl);
      const probe = document.createElement("div"); probe.style.filter = PHOTO_FILTER_PRESETS.koreanSoftBeauty.fallbackFilter;
      document.body.append(probe); const normalized = getComputedStyle(probe).filter; probe.remove(); return normalized;
    }, processingUrl);
    assert.equal(preview.filter, expectedFallbackFilter, "Native fallback should use the current Korean Beauty preset's CSS color approximation.");
    await fallback.click(".button-primary");
    const photo = await pending(fallback);
    const capture = await fallback.evaluate(async (src, processingUrl) => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
      const actual = ctx.getImageData(0, 0, image.width, image.height);
      const { applyPhotoFilter, getCaptureGeometry } = await import(processingUrl);
      const video = document.querySelector("video"), geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, image.width, image.height);
      ctx.translate(image.width, 0); ctx.scale(-1, 1);
      ctx.drawImage(video, geometry.sourceX, geometry.sourceY, geometry.sourceWidth, geometry.sourceHeight, 0, 0, image.width, image.height);
      const expected = ctx.getImageData(0, 0, image.width, image.height); applyPhotoFilter(expected, "koreanSoftBeauty", { seed: window.beautyCaptureSeed, filmGrain: true });
      // The fixture moves only in the middle. Static corner patches allow an
      // exact capture comparison without pinning or stopping the live video.
      const samples = [[100, 100], [image.width - 100, 100], [100, image.height - 100], [image.width - 100, image.height - 100]];
      let maxDelta = 0, maxColorSeparation = 0;
      for (const [x, y] of samples) {
        const offset = (y * image.width + x) * 4;
        for (let ch = 0; ch < 3; ch++) maxDelta = Math.max(maxDelta, Math.abs(actual.data[offset + ch] - expected.data[offset + ch]));
        maxColorSeparation = Math.max(maxColorSeparation, Math.abs(actual.data[offset] - actual.data[offset + 2]));
      }
      return { width: image.width, height: image.height, sourceWidth: video.videoWidth, sourceHeight: video.videoHeight, maxDelta, maxColorSeparation };
    }, photo, processingUrl);
    assert.equal(capture.width, capture.sourceWidth); assert.equal(capture.height, capture.sourceHeight);
    assert(capture.maxDelta <= 1, `Beauty capture must retain full CPU processing when GPU preview is unavailable: ${capture.maxDelta}.`);
    assert(capture.maxColorSeparation > 25, "Fallback capture must remain naturally colored rather than revert to B&W.");
    await fallback.screenshot({ path: path.join(output, "fallback-review.png"), fullPage: true });
    await fallbackContext.close();
    tests.push({
      name: "GPU-unavailable beauty uses moving native CSS preview without CPU readbacks and full CPU beauty capture",
      passed: true, preview, capture,
      limitation: "Native CSS preview approximates color/exposure only; selective skin smoothing and exact beauty grading remain in the captured result. GPU preview provides the closer live match.",
    });
  }
  assert.deepEqual(errors, [], "No browser runtime/hydration or photo upload errors are allowed.");
  const report = { passed: true, input: "Synthetic canvas.captureStream only; no real webcam or face photos", tests, errors, limitations: ["Without WebGL, native CSS preview approximates color/exposure without selective smoothing; captured photos still receive the complete CPU beauty filter.", "Physical PC/iPhone cameras and native mobile save sheets still need device verification."] };
  const reportName = process.env.BEAUTY_FALLBACK_ONLY ? "fallback-results.json" : "results.json";
  writeFileSync(path.join(output, reportName), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
