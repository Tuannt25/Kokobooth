import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice, setTestViewport, deviceOutput } from "./helpers/test-device.mjs";

const origin = process.env.TEST_URL || "http://localhost:3000";
const output = path.resolve(...deviceOutput("memes")); mkdirSync(output, { recursive: true });
const library = JSON.parse(readFileSync("src/generated/memes.json", "utf8"));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true, args: ["--disable-background-timer-throttling"] });
const errors = [], tests = [];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const phase = (page, value) => page.waitForFunction((expected) => document.querySelector(".camera-stage")?.dataset.phase === expected, { timeout: 20000 }, value);
const ids = (page) => page.$eval(".strip-artwork", (el) => el.dataset.memeIds?.split(",") || []);
async function readyAssets(page) {
  await page.waitForFunction(() => document.querySelectorAll('.strip-artwork image[href^="data:image/webp"]').length === 4);
}
async function review(page) {
  await phase(page, "review");
  await page.waitForFunction(() => document.querySelector(".photo-review-image")?.complete);
  return page.$eval(".photo-review-image", (image) => image.src);
}

try {
  const context = await browser.createBrowserContext();
  await context.setDownloadBehavior({ policy: "allow", downloadPath: output });
  const page = await context.newPage(); await setTestViewport(page, { width: 1440, height: 1000 });
  await configureTestDevice(page);
  page.on("pageerror", (error) => errors.push(error.message));
  const requests = [];
  page.on("request", (request) => { if (request.url().includes("/memes/")) requests.push(new URL(request.url()).pathname); });
  await installSyntheticCamera(page);
  await page.goto(origin, { waitUntil: "networkidle0" }); await page.bringToFront();
  assert.equal(requests.length, 0, "Normal mode must not fetch any meme images.");
  const cameraBefore = await page.$eval(".camera-stage", (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  await page.click('[data-testid="meme-mode-toggle"]'); await readyAssets(page);
  const selection = await ids(page); assert.equal(new Set(selection).size, 4);
  assert.equal(new Set(requests).size, 4); assert(requests.every((url) => url.startsWith("/memes/optimized/")));
  assert.deepEqual(await page.$eval(".camera-stage", (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }), cameraBefore);
  await page.click(".button-primary"); await phase(page, "ready");
  const accepted = [], intervals = [];
  let started = Date.now(); await page.click(".button-primary");
  for (let row = 0; row < 4; row++) {
    let photo = await review(page); intervals.push(Date.now() - started);
    assert.deepEqual(await ids(page), selection, "Meme order must remain fixed through every capture.");
    assert(await page.$eval('[data-testid="meme-mode-toggle"]', (button) => button.disabled));
    if (row === 1) {
      const began = Date.now(); await page.click('[data-testid="retake-photo"]'); photo = await review(page);
      assert(Date.now() - began >= 4900); assert.deepEqual(await ids(page), selection);
    }
    accepted.push(photo);
    if (row === 3) {
      // Fail final composition once, after all four webcam PNGs already exist.
      await page.evaluate(() => {
        window.composeFailure = { original: HTMLCanvasElement.prototype.getContext, count: 0 };
        HTMLCanvasElement.prototype.getContext = function (...options) {
          // The exporter now encodes short bands instead of toBlob() on a
          // full-size canvas. Capture canvases never have the meme strip width.
          if (options[0] === "2d" && this.width === 3240 && window.composeFailure.count === 0) {
            window.composeFailure.count++; return null;
          }
          return window.composeFailure.original.apply(this, options);
        };
      });
    }
    started = Date.now(); await page.click('[data-testid="keep-photo"]');
  }
  assert(intervals.every((interval) => interval >= 4900), "Each original shot must keep its five-second countdown.");
  await phase(page, "complete");
  await page.waitForSelector('[data-testid="meme-retry"]');
  assert.equal(await page.evaluate(() => window.composeFailure.count), 1, "A meme raster band must actually fail once.");
  assert(await page.$eval(".button-primary", (button) => button.disabled), "A failed composite must not offer an incomplete download.");
  assert(await page.$eval('[data-testid="print-meme"]', (button) => button.disabled), "A failed composite must not offer an incomplete print.");
  assert.deepEqual(await ids(page), selection);
  const savedPhotos = await page.$$eval('.strip-artwork image[href^="data:image/png"]', (images) => images.map((image) => image.getAttribute("href")));
  assert.deepEqual(savedPhotos, accepted, "A failed composite must not lose or alter accepted photos.");
  await page.evaluate(() => { HTMLCanvasElement.prototype.getContext = window.composeFailure.original; });
  await page.click('[data-testid="meme-retry"]');
  await page.waitForSelector('[data-testid="meme-composite-preview"]', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="meme-composite-preview"]')?.complete);
  const finalSrc = await page.$eval('[data-testid="meme-composite-preview"]', (image) => image.src);
  assert.deepEqual(await ids(page), selection);
  assert.equal(new Set(requests).size, 4, "Re-render, retake and composite retry must not fetch a new selection.");
  const selectionEntries = selection.map((id) => library.find((entry) => entry.id === id));
  const pixels = await page.evaluate(async (finalSrc, accepted, memes) => {
    const image = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
    const final = await image(finalSrc), canvas = document.createElement("canvas"); canvas.width = final.width; canvas.height = final.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(final, 0, 0);
    let totalError = 0, samples = 0, max = 0;
    const cells = [];
    const compare = (source, sx, sy, x, y) => {
      const probe = document.createElement("canvas"); probe.width = source.width; probe.height = source.height;
      const p = probe.getContext("2d", { willReadFrequently: true }); p.drawImage(source, 0, 0);
      const expected = p.getImageData(Math.min(source.width - 3, Math.max(1, Math.round(sx))), Math.min(source.height - 3, Math.max(1, Math.round(sy))), 2, 2).data;
      const actual = ctx.getImageData(Math.round(x), Math.round(y), 2, 2).data;
      for (let ch = 0; ch < 3; ch++) {
        const a = (actual[ch] + actual[ch + 4] + actual[ch + 8] + actual[ch + 12]) / 4;
        const e = (expected[ch] + expected[ch + 4] + expected[ch + 8] + expected[ch + 12]) / 4;
        const difference = Math.abs(a - e); max = Math.max(max, difference); totalError += difference; samples++;
      }
    };
    for (let row = 0; row < 4; row++) {
      const y = [240, 960, 1680, 2400][row] * 1.5;
      for (const [col, src] of [[0, accepted[row]], [1, memes[row].src]]) {
        const previousError = totalError, previousSamples = samples;
        const source = await image(src), cellWidth = 1380, cellHeight = 1035;
        // Both columns fill their fixed cells; the full meme source is resized
        // independently on each axis, preserving all content without cropping.
        const left = col ? 1650 : 210;
        for (const fraction of [0.22, 0.5, 0.78]) compare(source, source.width * fraction, source.height * 0.5, left + cellWidth * fraction, y + cellHeight * 0.5);
        cells.push({ row: row + 1, column: col + 1, meanError: (totalError - previousError) / (samples - previousSamples) });
      }
    }
    return { width: final.width, height: final.height, meanError: totalError / samples, maxError: max, samples, cells };
  }, finalSrc, accepted, selectionEntries);
  assert.equal(pixels.width, 3240); assert.equal(pixels.height, 5400);
  assert(pixels.cells.every((cell) => cell.meanError < 20), `Every one of the eight cells must contain its selected source: ${JSON.stringify(pixels)}`);
  const pngBase64 = await page.evaluate(async (src) => {
    const blob = await (await fetch(src)).blob(); return await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.readAsDataURL(blob); });
  }, finalSrc);
  const before = new Map(readdirSync(output).map((name) => [name, statSync(path.join(output, name)).mtimeMs]));
  await page.click(".button-primary");
  let downloaded;
  for (let attempt = 0; attempt < 100; attempt++) {
    const name = readdirSync(output).find((file) => file.startsWith("kokobooth-meme-") && file.endsWith(".png") && (!before.has(file) || statSync(path.join(output, file)).mtimeMs > before.get(file)));
    if (name) { downloaded = readFileSync(path.join(output, name)); break; } await delay(100);
  }
  assert(downloaded?.equals(Buffer.from(pngBase64, "base64")), "Download must use the exact same finished composite PNG as preview.");
  await page.evaluate(() => { window.printCalls = 0; window.print = () => { window.printCalls++; }; });
  await page.click('[data-testid="print-meme"]');
  await page.waitForFunction(() => window.printCalls === 1 && document.body.dataset.memePrint === "true");
  assert.equal(await page.$eval('[data-testid="meme-print-image"]', (image) => image.src), finalSrc, "Print must reuse the identical composite URL.");
  await page.emulateMediaType("print");
  const print = await page.evaluate(() => {
    const sheet = document.querySelector(".meme-print-sheet"), image = sheet.querySelector("img"), r = image.getBoundingClientRect();
    return { sheetVisible: getComputedStyle(sheet).display !== "none", headerHidden: getComputedStyle(document.querySelector("header")).display === "none", width: r.width, height: r.height };
  });
  assert(print.sheetVisible && print.headerHidden); assert(Math.abs(print.width / print.height - 0.6) < 0.001);
  const pdf = Buffer.from(await page.pdf({ path: path.join(output, "meme-print.pdf"), printBackground: true, preferCSSPageSize: true }));
  const pdfText = pdf.toString("latin1");
  assert.equal((pdfText.match(/\/Type\s*\/Page\b/g) || []).length, 1, "Both meme columns must fit on one printed page.");
  assert(/\/Width 3240/.test(pdfText) && /\/Height 5400/.test(pdfText), "PDF must include the complete full-resolution composite image.");
  assert.deepEqual(await ids(page), selection); assert.equal(new Set(requests).size, 4);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint"))); await page.emulateMediaType(null);
  await page.screenshot({ path: path.join(output, "complete-desktop.png"), fullPage: true });
  for (const width of [320, 390, 768]) {
    await setTestViewport(page, { width, height: 900 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, `complete-${width}.png`), fullPage: true });
  }
  await page.click(".retake-button"); await page.click(".restart-confirmation button:last-child");
  await phase(page, "idle"); await readyAssets(page);
  const nextSelection = await ids(page); assert.equal(new Set(nextSelection).size, 4);
  assert.notDeepEqual(nextSelection, selection, "Starting a new session should choose a fresh random order.");
  await page.click('[data-testid="meme-mode-toggle"]');
  assert.equal(await page.$eval('[data-testid="meme-mode-toggle"]', (button) => button.getAttribute("aria-pressed")), "false");
  tests.push({ name: "Four unique memes fetched only on session start; capture/review/retake/countdown and safe composite retry", passed: true, intervals, selection });
  tests.push({ name: "All eight cells, exact preview/download PNG, same print URL, complete single-page A4 PDF and mobile layout", passed: true, ...pixels, print });
  await context.close();

  const failureContext = await browser.createBrowserContext(), failure = await failureContext.newPage();
  await configureTestDevice(failure);
  failure.on("pageerror", (error) => errors.push(error.message));
  await failure.setRequestInterception(true); let failOnce = true;
  failure.on("request", (request) => {
    if (request.url().includes("/memes/optimized/") && failOnce) { failOnce = false; void request.respond({ status: 503, contentType: "text/plain", body: "test" }); }
    else void request.continue();
  });
  await failure.goto(origin, { waitUntil: "networkidle0" }); await failure.click('[data-testid="meme-mode-toggle"]');
  await failure.waitForSelector('[data-testid="meme-retry"]');
  const failedSelection = await ids(failure);
  assert(await failure.$eval(".button-primary", (button) => button.disabled));
  await failure.click('[data-testid="meme-retry"]'); await readyAssets(failure);
  assert.deepEqual(await ids(failure), failedSelection, "Retry must reload the same four memes.");
  await failureContext.close();
  tests.push({ name: "Asset failure keeps the same selection, safely blocks capture and retries without randomizing", passed: true });
  assert.deepEqual(errors, []);
  writeFileSync(path.join(output, "browser-results.json"), JSON.stringify({ passed: true, tests, errors, limitations: ["Verified browser print data, CSS and PDF output; physical printer and mobile native print dialogs still require device testing."] }, null, 2));
  console.log(JSON.stringify({ passed: true, tests, errors }, null, 2));
} finally { await browser.close(); }
