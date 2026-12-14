import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { browserModuleUrl } from "./helpers/browser-module.mjs";

// This fixture deliberately reproduces an SVG that decodes successfully while
// silently losing its embedded raster images. A mobile viewport alone cannot
// reproduce that failure, and a blank-frame PNG is otherwise a valid PNG.
const output = path.resolve(".hallmark/test-results/mobile-export");
mkdirSync(output, { recursive: true });
const report = {
  passed: false,
  tests: [],
  errors: [],
  limitations: ["Fault injection runs in desktop Chrome. Safari/iOS native saving and device-specific memory limits still require physical-device testing."],
};
const dataUrl = (bytes, format) => `data:image/${format};base64,${bytes.toString("base64")}`;
const frames = ["frame-1", "frame-2", "frame-3"];

async function pattern(width, height, seed, format) {
  const pixels = Buffer.alloc(width * height * 3);
  // Distinct colors in every row, column and source reveal missing, reordered,
  // stretched, or incorrectly cropped cells without relying on one flat pixel.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const col = Math.min(4, Math.floor(x / width * 5));
    const row = Math.min(4, Math.floor(y / height * 5));
    const offset = (y * width + x) * 3;
    pixels[offset] = 45 + (seed * 43 + col * 31 + row * 17) % 175;
    pixels[offset + 1] = 40 + (seed * 29 + col * 13 + row * 41) % 175;
    pixels[offset + 2] = 50 + (seed * 19 + col * 47 + row * 23) % 175;
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  return format === "png" ? image.png().toBuffer() : image.webp({ quality: 88 }).toBuffer();
}

const photoSizes = [[640, 480], [800, 480], [480, 640], [960, 720]];
const memeSizes = [[500, 500], [720, 400], [360, 640], [800, 600]];
const photoBuffers = await Promise.all(photoSizes.map(([width, height], index) => pattern(width, height, index + 1, "png")));
const memeBuffers = await Promise.all(memeSizes.map(([width, height], index) => pattern(width, height, index + 6, "webp")));
const photos = photoBuffers.map((bytes, index) => ({ dataUrl: dataUrl(bytes, "png"), capturedAt: index + 1 }));
const memes = memeBuffers.map((bytes, index) => ({
  id: `synthetic-${index + 1}`, src: `/synthetic-${index + 1}.webp`,
  dataUrl: dataUrl(bytes, "webp"), width: memeSizes[index][0], height: memeSizes[index][1], bytes: bytes.length,
}));
const references = {
  photos: await Promise.all(photoBuffers.map((bytes) => sharp(bytes).resize(1380, 1035, { fit: "cover", position: "centre" }).removeAlpha().raw().toBuffer())),
  memes: await Promise.all(memeBuffers.map((bytes) => sharp(bytes).resize(1380, 1035, { fit: "fill" }).removeAlpha().raw().toBuffer())),
};

async function inspectCells(bytes, frameId, meme = false, expectImages = true) {
  const compact = frameId !== "frame-1";
  const expectedWidth = compact ? (meme ? 3000 : 1560) : (meme ? 3240 : 1800);
  const expectedHeight = compact ? 4575 : 5400;
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, expectedWidth, "Exports must retain their full horizontal resolution.");
  assert.equal(info.height, expectedHeight, "Exports must retain their full vertical resolution.");
  const rowY = compact ? [90, 1170, 2250, 3330] : [360, 1440, 2520, 3600];
  const columnX = compact ? (meme ? [90, 1530] : [90]) : (meme ? [210, 1650] : [210]);
  const cells = [];
  for (let row = 0; row < 4; row++) for (let col = 0; col < columnX.length; col++) {
    const expected = col ? references.memes[row] : references.photos[row];
    let sum = 0, count = 0, maxError = 0;
    for (const fx of [.08, .29, .5, .71, .92]) for (const fy of [.13, .5, .87]) {
      const x = Math.round(1380 * fx), y = Math.round(1035 * fy);
      const actualOffset = ((rowY[row] + y) * info.width + columnX[col] + x) * info.channels;
      const expectedOffset = (y * 1380 + x) * 3;
      for (let channel = 0; channel < 3; channel++) {
        const difference = Math.abs(data[actualOffset + channel] - expected[expectedOffset + channel]);
        sum += difference; count++; maxError = Math.max(maxError, difference);
      }
    }
    const cell = { row: row + 1, column: col + 1, meanError: sum / count, maxError };
    if (expectImages) assert(cell.meanError < 7, `${frameId} ${meme ? "meme" : "normal"} must contain its correct source in every cell: ${JSON.stringify(cell)}`);
    cells.push(cell);
  }
  if (expectImages && compact) {
    // These textures used to be nested <image> nodes in an SVG <pattern>.
    // They must survive too, without putting any texture over photo interiors.
    const { data: border, info: borderInfo } = await sharp(bytes).extract({ left: 25, top: 800, width: 35, height: 250 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const means = [0, 0, 0], variances = [0, 0, 0], count = borderInfo.width * borderInfo.height;
    for (let offset = 0; offset < border.length; offset += borderInfo.channels) for (let ch = 0; ch < 3; ch++) means[ch] += border[offset + ch] / count;
    for (let offset = 0; offset < border.length; offset += borderInfo.channels) for (let ch = 0; ch < 3; ch++) variances[ch] += (border[offset + ch] - means[ch]) ** 2 / count;
    if (frameId === "frame-2") assert(means.every((value) => value > 190), `Ivory paper must remain visible: ${means}`);
    else assert(means[0] > means[1] * 1.5 && means[0] > means[2] * 1.3, `Burgundy paper must remain visible: ${means}`);
    assert(variances[0] > .05, `The decoded ${frameId} paper texture must survive image-dropping SVG behavior.`);
  }
  return { frameId, meme, width: info.width, height: info.height, cells };
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => report.errors.push(error.message));
  await page.setContent(`<style>:root {
    --color-frame-paper:#fffaf0;--color-frame-red:#a63132;--color-frame-wire:#315b42;
    --color-bulb-warm:#f5cb81;--color-bulb-green:#8fba76;--color-bulb-red:#ef7165;--color-bulb-core:#fff6d7;
    --color-frame-empty:#e9e5dc;--color-frame-ink:#3c5746;--font-strip:Georgia,serif;
  }</style>`);
  await page.evaluate(async (urls, fixtures) => {
    window.frameModule = await import(urls.frame);
    window.memeModule = await import(urls.meme);
    window.bundleModule = await import(urls.bundle);
    window.deviceModule = await import(urls.device);
    window.fixtures = fixtures;
    window.blobBase64 = async (blob) => new Promise((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.onerror = reject; reader.readAsDataURL(blob);
    });
    window.svgFault = { enabled: true, sources: [] };
    const NativeBlob = window.Blob;
    // Model WebKit's silent omission: the outer SVG still decodes successfully.
    window.Blob = class extends NativeBlob {
      constructor(parts, options) {
        if (window.svgFault.enabled && options?.type?.startsWith("image/svg+xml")) {
          parts = parts.map((part) => {
            if (typeof part !== "string") return part;
            const document = new DOMParser().parseFromString(part, "image/svg+xml");
            if (document.querySelector("parsererror")) throw new Error("An export SVG is not valid XML.");
            const images = [...document.querySelectorAll("image")];
            const hrefs = images.map((image) => image.getAttribute("href") || image.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "");
            window.svgFault.sources.push({ images: images.length, nested: images.filter((image) => image.closest("pattern,defs")).length, hrefs: hrefs.map((href) => href.slice(0, 32)) });
            for (const image of images) image.remove();
            return new XMLSerializer().serializeToString(document);
          });
        }
        super(parts, options);
      }
    };
  }, {
    frame: browserModuleUrl("src/lib/frame.ts"),
    meme: browserModuleUrl("src/lib/meme-strip.ts"),
    bundle: browserModuleUrl("src/lib/photo-download.ts"),
    device: browserModuleUrl("src/lib/photo-device.ts"),
  }, { photos, memes });

  const deviceCases = await page.evaluate(() => {
    const devices = [
      { name: "Windows PC", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36", platform: "Win32", maxTouchPoints: 0, expected: false },
      { name: "Windows touch PC", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0", platform: "Win32", maxTouchPoints: 10, expected: false },
      { name: "Mac", userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 0, expected: false },
      { name: "Android", userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/143.0.0.0 Mobile Safari/537.36", platform: "Linux armv8l", maxTouchPoints: 5, expected: true },
      { name: "iPhone", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", platform: "iPhone", maxTouchPoints: 5, expected: true },
      { name: "iPad desktop UA", userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 5, expected: true },
    ];
    return devices.map((device) => ({ name: device.name, expected: device.expected, actual: window.deviceModule.usesMobilePhotoExport(device) }));
  });
  deviceCases.forEach((device) => assert.equal(device.actual, device.expected, `${device.name} must use the intended export path.`));
  report.tests.push({ name: "Device routing preserves PC and touch-PC export; iPhone, Android and iPad use the mobile fix", passed: true, devices: deviceCases });

  const legacy = await page.evaluate(async () => {
    const svg = window.frameModule.createStripSvg(window.fixtures.photos, window.frameModule.framePalette(true), 1.5, "frame-2");
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    const hrefs = [...xml.querySelectorAll("image")].map((image) => image.getAttribute("href") || image.getAttributeNS("http://www.w3.org/1999/xlink", "href"));
    if (hrefs.some((href) => !href?.startsWith("data:image/"))) throw new Error("Fixture SVG HREFs must embed all local sources.");
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = 1560; canvas.height = 4575;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return { png: await window.blobBase64(await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))), hrefCount: hrefs.length, source: window.svgFault.sources.at(-1) };
    } finally { URL.revokeObjectURL(url); }
  });
  const broken = Buffer.from(legacy.png, "base64");
  writeFileSync(path.join(output, "legacy-frame-only.png"), broken);
  const legacyCells = await inspectCells(broken, "frame-2", false, false);
  assert(legacyCells.cells.every((cell) => cell.meanError > 30), "Fault injection must reproduce a valid PNG with four missing photos.");
  assert(legacy.hrefCount >= 5 && legacy.source.images >= 5 && legacy.source.nested >= 1, "The broken legacy fixture must include both photo HREFs and its nested paper texture.");
  const desktop = Buffer.from(await page.evaluate(async () => window.blobBase64(await window.frameModule.exportStrip(window.fixtures.photos, "frame-2"))), "base64");
  assert(desktop.equals(broken), "Desktop export must remain byte-identical to the original renderer, including under the same injected fault.");
  report.tests.push({ name: "Legacy SVG decodes and saves successfully while every embedded photo and nested paper image disappears", passed: true, ...legacyCells });

  await page.setUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36");
  assert(await page.evaluate(() => window.deviceModule.usesMobilePhotoExport()));

  await page.evaluate(() => {
    window.svgFault.sources = [];
    window.canvasBudget = { rejected: [], allocations: [] };
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const size = { width: this.width, height: this.height };
      // This is an injected constrained device budget, not a claim that every
      // iPhone has this limit. Tiling must retain the requested PNG dimensions.
      if (this.width > 4096 || this.height > 4096 || this.width * this.height > 16777216) {
        window.canvasBudget.rejected.push(size); return null;
      }
      window.canvasBudget.allocations.push(size); return original.apply(this, args);
    };
  });

  for (const frameId of frames) for (const meme of [false, true]) {
    const result = await page.evaluate(async (frameId, meme) => {
      const result = meme
        ? await window.memeModule.composeMemeStrip(window.fixtures.photos, window.fixtures.memes, frameId)
        : { blob: await window.frameModule.exportStrip(window.fixtures.photos, frameId) };
      try { return { base64: await window.blobBase64(result.blob), width: result.width, height: result.height }; }
      finally { if (result.url) URL.revokeObjectURL(result.url); }
    }, frameId, meme);
    const bytes = Buffer.from(result.base64, "base64");
    writeFileSync(path.join(output, `${frameId}-${meme ? "meme" : "normal"}.png`), bytes);
    const summary = await inspectCells(bytes, frameId, meme);
    if (meme) { assert.equal(result.width, summary.width); assert.equal(result.height, summary.height); }
    report.tests.push({ name: "Full-resolution export preserves each source despite dropped SVG images and a constrained canvas budget", passed: true, ...summary });
  }

  const bundle = Buffer.from(await page.evaluate(async () => window.blobBase64(await window.bundleModule.exportPhotoBundle(window.fixtures.photos, "frame-2"))), "base64");
  writeFileSync(path.join(output, "photos-and-frame.zip"), bundle);
  const entries = unzipSync(bundle);
  assert.equal(Object.keys(entries).length, 5);
  for (let index = 0; index < 4; index++) assert.deepEqual(Buffer.from(entries[`kokobooth-photo-${String(index + 1).padStart(2, "0")}.png`]), photoBuffers[index], "ZIP must retain every captured PNG byte.");
  await inspectCells(Buffer.from(entries["kokobooth-strip.png"]), "frame-2");
  report.tests.push({ name: "ZIP retains four original PNGs and a complete framed PNG under the same mobile faults", passed: true });

  await page.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1");
  assert(await page.evaluate(() => window.deviceModule.usesMobilePhotoExport()));
  const iphone = Buffer.from(await page.evaluate(async () => window.blobBase64(await window.frameModule.exportStrip(window.fixtures.photos, "frame-1"))), "base64");
  await inspectCells(iphone, "frame-1");
  report.tests.push({ name: "iPhone routes through the same protected renderer and retains four photos under SVG/canvas faults", passed: true });

  const cancelled = await page.evaluate(async () => {
    const controller = new AbortController();
    const original = CanvasRenderingContext2D.prototype.getImageData;
    let reads = 0, band;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      const pixels = original.apply(this, args);
      reads++; band = this.canvas; controller.abort();
      return pixels;
    };
    let reason;
    try { await window.memeModule.composeMemeStrip(window.fixtures.photos, window.fixtures.memes, "frame-1", controller.signal); }
    catch (error) { reason = error.name; }
    finally { CanvasRenderingContext2D.prototype.getImageData = original; }
    return { reads, reason, canvasReleased: band?.width === 0 && band?.height === 0 };
  });
  assert.equal(cancelled.reason, "AbortError");
  assert.equal(cancelled.reads, 1, "An obsolete frame must stop after its current band rather than continuing the whole render.");
  assert(cancelled.canvasReleased, "An aborted build must release its raster canvas.");
  report.tests.push({ name: "Cancelling an obsolete frame stops band processing and releases the canvas", passed: true });

  const invalid = await page.evaluate(async () => {
    const photos = window.fixtures.photos.map((photo) => ({ ...photo }));
    const memes = window.fixtures.memes.map((meme) => ({ ...meme }));
    photos[1].dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
    memes[2].dataUrl = "data:image/webp;base64,UklGRgAAAABXRUJQ";
    const failures = [];
    for (const run of [
      () => window.frameModule.exportStrip(photos, "frame-1"),
      () => window.memeModule.composeMemeStrip(window.fixtures.photos, memes, "frame-2"),
    ]) {
      try { const result = await run(); if (result.url) URL.revokeObjectURL(result.url); failures.push(false); }
      catch { failures.push(true); }
    }
    return { failures, svgSources: window.svgFault.sources, budget: window.canvasBudget };
  });
  assert(invalid.failures.every(Boolean), "Invalid PNG/WebP must reject instead of saving a frame with missing images.");
  assert(invalid.svgSources.length > 0, "The test must exercise actual SVG vector artwork rasterization.");
  assert(invalid.svgSources.every((source) => source.images === 0), "Every production SVG raster layer must contain vectors only; photo and nested texture HREFs require explicit decoded bitmap draws.");
  assert(invalid.budget.allocations.every(({ width, height }) => width <= 4096 && height <= 4096 && width * height <= 16777216));
  report.tests.push({ name: "Invalid bitmaps reject, raster SVGs contain no nested images, and full-size PNGs use bounded canvas allocations", passed: true, canvas: invalid.budget, svgLayerCount: invalid.svgSources.length });
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.failure = { message: error.message, stack: error.stack };
  throw error;
} finally {
  writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ passed: report.passed, tests: report.tests.map(({ name, frameId, meme, width, height }) => ({ name, frameId, meme, width, height })), limitations: report.limitations }, null, 2));
