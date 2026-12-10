import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import puppeteer from "puppeteer-core";

const output = path.resolve(".hallmark/test-results");
mkdirSync(output, { recursive: true });
const moduleUrl = (source) => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
}).outputText).toString("base64")}`;
const processingUrl = moduleUrl(readFileSync("src/lib/photo-processing.ts", "utf8"));
const rendererUrl = moduleUrl(readFileSync("src/lib/photo-preview.ts", "utf8")
  .replace('from "./photo-processing"', `from "${processingUrl}"`));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
const errors = [];

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 1100 });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("about:blank");
  const results = await page.evaluate(async (rendererUrl, processingUrl) => {
    const { createPhotoPreviewRenderer } = await import(rendererUrl);
    const { applyPhotoFilter, getCaptureGeometry } = await import(processingUrl);
    const canvas = (width, height) => {
      const result = document.createElement("canvas"); result.width = width; result.height = height; return result;
    };
    const source = canvas(960, 540);
    const sourceContext = source.getContext("2d");
    const colors = ["rgb(18,25,32)", "rgb(120,90,55)", "rgb(240,225,175)",
      "rgb(190,165,135)", "rgb(50,90,65)", "rgb(95,110,150)"];
    function patches() {
      colors.forEach((color, index) => {
        sourceContext.fillStyle = color;
        sourceContext.fillRect(index % 3 * 320, Math.floor(index / 3) * 270, 320, 270);
      });
    }
    patches();
    // All camera input is generated from a local synthetic canvas.
    const video = document.createElement("video"); video.muted = true; video.playsInline = true;
    let pumpRequest = 0;
    function pump() { sourceContext.drawImage(source, 0, 0); pumpRequest = requestAnimationFrame(pump); }
    pumpRequest = requestAnimationFrame(pump);
    const stream = source.captureStream(30); video.srcObject = stream; await video.play();
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    const gpu = canvas(640, 480); gpu.style.width = "640px"; gpu.style.height = "480px";
    document.body.append(gpu);
    const renderer = createPhotoPreviewRenderer(gpu, "vintage-bw-film");
    if (!renderer) throw new Error("The WebGL preview shader must compile in Chromium.");

    function gpuPixels() {
      if (!renderer.render(video)) throw new Error("The preview must render a synthetic frame.");
      const gl = gpu.getContext("webgl");
      const raw = new Uint8Array(gpu.width * gpu.height * 4);
      gl.readPixels(0, 0, gpu.width, gpu.height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      const data = new Uint8ClampedArray(raw.length);
      for (let y = 0; y < gpu.height; y++) {
        data.set(raw.subarray((gpu.height - 1 - y) * gpu.width * 4, (gpu.height - y) * gpu.width * 4), y * gpu.width * 4);
      }
      return { width: gpu.width, height: gpu.height, data };
    }
    function cpuPixels() {
      const geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, gpu.width, gpu.height);
      const cpu = canvas(geometry.width, geometry.height);
      const context = cpu.getContext("2d", { willReadFrequently: true });
      context.setTransform(-1, 0, 0, 1, cpu.width, 0);
      context.drawImage(video, geometry.sourceX, geometry.sourceY, geometry.sourceWidth, geometry.sourceHeight, 0, 0, cpu.width, cpu.height);
      const pixels = context.getImageData(0, 0, cpu.width, cpu.height);
      applyPhotoFilter(pixels, "vintage-bw-film", { seed: 42 });
      context.putImageData(pixels, 0, 0);
      return { ...pixels, data: pixels.data, width: pixels.width, height: pixels.height, canvas: cpu };
    }
    function region(photo, x, y, width = 20, height = 20) {
      const result = [0, 0, 0];
      for (let row = y; row < y + height; row++) for (let column = x; column < x + width; column++) {
        for (let channel = 0; channel < 3; channel++) result[channel] += photo.data[(row * photo.width + column) * 4 + channel] / (width * height);
      }
      return result;
    }
    const gpuPhoto = gpuPixels();
    const cpuPhoto = cpuPixels();
    const samplePositions = [[40, 80], [310, 80], [580, 80], [40, 380], [310, 380], [580, 380], [4, 4], [610, 450]];
    const sampleErrors = samplePositions.map(([x, y]) => {
      const expected = region(cpuPhoto, x, y);
      const actual = region(gpuPhoto, x, y);
      return { x, y, expected, actual, error: Math.max(...actual.map((value, channel) => Math.abs(value - expected[channel]))) };
    });
    const topLeft = region(gpuPhoto, 40, 80)[1];
    const topRight = region(gpuPhoto, 580, 80)[1];
    const bottomLeft = region(gpuPhoto, 40, 380)[1];
    const bottomRight = region(gpuPhoto, 580, 380)[1];

    document.body.style.cssText = "margin:24px;background:#ece8e0;color:#241f18;font:16px sans-serif";
    const heading = document.createElement("h1"); heading.textContent = "Synthetic preview verification — no camera or face photos";
    document.body.prepend(heading);
    const comparison = document.createElement("div"); comparison.style.cssText = "display:grid;grid-template-columns:repeat(2,640px);gap:24px";
    const cpuGroup = document.createElement("div"); const gpuGroup = document.createElement("div");
    const cpuLabel = document.createElement("p"); cpuLabel.textContent = "Final photo processing (CPU)";
    const gpuLabel = document.createElement("p"); gpuLabel.textContent = "Live preview (GPU)";
    cpuGroup.append(cpuLabel, cpuPhoto.canvas); gpuGroup.append(gpuLabel, gpu);
    comparison.append(cpuGroup, gpuGroup); document.body.append(comparison);

    // A low-contrast edge checks that preview detail enhancement is restrained.
    sourceContext.fillStyle = "rgb(90,90,90)"; sourceContext.fillRect(0, 0, 480, 540);
    sourceContext.fillStyle = "rgb(150,150,150)"; sourceContext.fillRect(480, 0, 480, 540);
    await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    const gpuEdge = gpuPixels(); const cpuEdge = cpuPixels();
    const edgeValues = (photo) => [300, 318, 319, 320, 321, 340].map((x) => region(photo, x, 180, 1, 120)[1]);
    const gpuEdgeValues = edgeValues(gpuEdge); const cpuEdgeValues = edgeValues(cpuEdge);

    const initialWidth = gpu.width; const initialHeight = gpu.height;
    gpu.style.width = "2000px"; gpuPixels(); const cappedWidth = gpu.width;
    gpu.style.width = "360px"; gpuPixels(); const mobileWidth = gpu.width;
    gpu.style.width = "640px"; gpuPixels();

    const gl = gpu.getContext("webgl"); const contextLoss = gl.getExtension("WEBGL_lose_context");
    let lossHandled = false; let restored = false;
    if (contextLoss) {
      gpu.dataset.ready = "true";
      const lostEvent = new Promise((resolve) => gpu.addEventListener("webglcontextlost", resolve, { once: true }));
      contextLoss.loseContext(); await lostEvent;
      lossHandled = gpu.dataset.ready === "false" && renderer.render(video) === false;
      await new Promise((resolve) => setTimeout(resolve, 100));
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("WebGL restoration timed out")), 5000);
        gpu.addEventListener("webglcontextrestored", () => { clearTimeout(timeout); resolve(); }, { once: true });
        contextLoss.restoreContext();
      });
      restored = renderer.render(video);
    }
    patches(); await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
    gpuPixels(); // Leave the side-by-side fixture visible for a review screenshot.
    const unavailable = canvas(4, 3); unavailable.getContext = () => null;
    const nativeFallback = createPhotoPreviewRenderer(unavailable, "vintage-bw-film") === null;
    const result = {
      input: "960×540 synthetic canvas.captureStream(30), no webcam requested",
      shaderCompiled: true, initialWidth, initialHeight, cappedWidth, mobileWidth,
      sampleErrors, maxPatchError: Math.max(...sampleErrors.map((sample) => sample.error)),
      orientation: { topLeft, topRight, bottomLeft, bottomRight },
      edge: { gpu: gpuEdgeValues, cpu: cpuEdgeValues },
      contextLossSupported: Boolean(contextLoss), lossHandled, restored, nativeFallback,
    };
    window.previewTestCleanup = () => { cancelAnimationFrame(pumpRequest); renderer.destroy(); stream.getTracks().forEach((track) => track.stop()); };
    return result;
  }, rendererUrl, processingUrl);

  assert(results.shaderCompiled);
  assert.equal(results.initialWidth, 640);
  assert.equal(results.initialHeight, 480);
  assert.equal(results.cappedWidth, 720, "Preview must respect both the 960px ceiling and the 720px native source crop.");
  assert.equal(results.mobileWidth, 384);
  assert(results.maxPatchError <= 4, `GPU/CPU tone mismatch: ${results.maxPatchError}`);
  assert(results.orientation.topLeft > results.orientation.topRight + 100, "Preview must mirror horizontally exactly once.");
  assert(results.orientation.topLeft > results.orientation.bottomLeft + 80, "Preview must remain upright.");
  assert(results.orientation.bottomRight > results.orientation.bottomLeft + 40, "Asymmetric lower patches must keep their expected orientation.");
  for (const values of [results.edge.cpu, results.edge.gpu]) {
    assert(values[2] > values[0] && values[3] < values[5], "Detail enhancement should separate both sides of a soft edge.");
    assert(values[2] - values[0] < 10 && values[5] - values[3] < 10, "Preview and capture must cap sharpening halos.");
  }
  assert(results.nativeFallback, "Unavailable WebGL must allow the native video fallback.");
  assert(results.contextLossSupported && results.lossHandled && results.restored, "Context loss must hide the stale preview and restore rendering.");
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(output, "preview-fixture.png"), fullPage: true });
  await page.evaluate(() => window.previewTestCleanup());
  writeFileSync(path.join(output, "preview-results.json"), JSON.stringify({ ...results, errors, passed: true }, null, 2));
  console.log(JSON.stringify({ ...results, errors, passed: true }, null, 2));
} finally {
  await browser.close();
}
