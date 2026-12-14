import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice, setTestViewport, deviceOutput, TEST_DEVICE, waitForCompletedStrip } from "./helpers/test-device.mjs";

const origin = process.env.TEST_URL || "http://localhost:3000";
const output = path.resolve(...deviceOutput("frames"));
mkdirSync(output, { recursive: true });
const library = JSON.parse(readFileSync("src/generated/memes.json", "utf8"));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--disable-background-timer-throttling"],
});
const report = {
  passed: false, tests: [], errors: [],
  camera: "Only a local synthetic canvas camera; no real webcam or face images used.",
  limitations: ["Browser print URL, print CSS and one-page A4 PDF verified; physical printers and mobile native dialogs require device testing."],
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frameButton = (number) => `[data-testid="frame-option-${number}"]`;
const frameId = (number) => `frame-${number}`;
const photoBytes = (url) => Buffer.from(url.split(",")[1], "base64");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function phase(page, expected) {
  await page.waitForFunction((value) => document.querySelector(".camera-stage")?.dataset.phase === value, { timeout: 22000 }, expected);
}

async function selectFrame(page, number) {
  await page.click(frameButton(number));
  await page.waitForFunction((id) => document.querySelector(".strip-artwork")?.dataset.frameId === id, {}, frameId(number));
  assert.equal(await page.$eval(frameButton(number), (button) => button.getAttribute("aria-pressed")), "true");
}

async function readyComposite(page, number) {
  await page.waitForFunction((id, width) => {
    const image = document.querySelector('[data-testid="meme-composite-preview"]');
    return image?.dataset.frameId === id && image.complete && image.naturalWidth === width
      && !document.querySelector(".button-primary")?.disabled && !document.querySelector('[data-testid="print-meme"]')?.disabled;
  }, { timeout: 35000 }, frameId(number), number === 1 ? 3240 : 3000);
  return page.$eval('[data-testid="meme-composite-preview"]', (image) => image.src);
}

async function pageForMode(mode) {
  const directory = path.join(output, mode); mkdirSync(directory, { recursive: true });
  const context = await browser.createBrowserContext();
  await context.setDownloadBehavior({ policy: "allow", downloadPath: directory });
  const page = await context.newPage(); await setTestViewport(page, { width: 1440, height: 1000 });
  await configureTestDevice(page);
  page.on("pageerror", (error) => report.errors.push(error.message));
  const memeRequests = [];
  page.on("request", (request) => {
    if (request.url().includes("/memes/optimized/")) memeRequests.push(new URL(request.url()).pathname);
    if (request.method() !== "GET" && /data:image/.test(request.postData() || "")) report.errors.push("Captured image data left the device.");
  });
  await installSyntheticCamera(page);
  await page.goto(origin, { waitUntil: "networkidle0", timeout: 45000 }); await page.bringToFront();
  return { context, page, directory, memeRequests };
}

async function download(page, directory, selector, extension) {
  await waitForCompletedStrip(page);
  await page.waitForFunction((selector) => !document.querySelector(selector)?.disabled, { timeout: 45000 }, selector);
  const before = new Map(readdirSync(directory).map((name) => [name, statSync(path.join(directory, name)).mtimeMs]));
  await page.click(selector);
  for (let attempt = 0; attempt < 250; attempt++) {
    const filename = readdirSync(directory).find((name) => name.endsWith(extension)
      && (!before.has(name) || statSync(path.join(directory, name)).mtimeMs > before.get(name)));
    if (filename) return { filename, bytes: readFileSync(path.join(directory, filename)) };
    await delay(100);
  }
  throw new Error(`Download ${extension} did not finish: ${await page.$eval(".session-feedback", (element) => element.textContent)}`);
}

async function captureFour(page, checkSelection = async () => {}) {
  const accepted = [], intervals = [];
  await page.click(".button-primary"); await phase(page, "ready");
  let started = Date.now(); await page.click(".button-primary");
  for (let row = 0; row < 4; row++) {
    if (row === 0) { await phase(page, "countdown"); await selectFrame(page, 2); }
    await phase(page, "review");
    await page.waitForFunction(() => document.querySelector(".photo-review-image")?.complete);
    intervals.push(Date.now() - started);
    const photo = await page.$eval(".photo-review-image", (image) => image.src);
    if (row === 1) {
      await selectFrame(page, 3);
      assert.equal(await page.$eval(".photo-review-image", (image) => image.src), photo, "Changing a frame must not reprocess a pending photo.");
    }
    accepted.push(photo); await checkSelection();
    started = Date.now(); await page.click('[data-testid="keep-photo"]');
  }
  await phase(page, "complete");
  assert(intervals.every((elapsed) => elapsed >= 4900), "All four separate captures must retain their five-second countdowns.");
  return { accepted, intervals };
}

async function pixelSummary(bytes, meme = false, compact = true) {
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, compact ? (meme ? 3000 : 1560) : (meme ? 3240 : 1800));
  assert.equal(metadata.height, compact ? 4575 : 5400);
  const cells = [], wholeCells = [];
  for (const y of compact ? [90, 1170, 2250, 3330] : [360, 1440, 2520, 3600]) {
    for (const x of compact ? (meme ? [90, 1530] : [90]) : (meme ? [210, 1650] : [210])) {
      // The incumbent Christmas LEDs glow over the far outer photo edge.
      // Compare protected interiors; captured PNG bytes are verified separately.
      const crop = await sharp(bytes).extract({ left: x + 180, top: y + 180, width: 1020, height: 675 }).removeAlpha().raw().toBuffer();
      cells.push(hash(crop));
      // Frames 2 and 3 have no photo-edge overlay. Their complete cell hashes
      // must match, including every edge pixel where a star could intrude.
      const wholeCell = await sharp(bytes).extract({ left: x, top: y, width: 1380, height: 1035 }).removeAlpha().raw().toBuffer();
      wholeCells.push(hash(wholeCell));
    }
  }
  const border = await sharp(bytes).extract({ left: compact ? 30 : 65, top: 1000, width: compact ? 35 : 70, height: 250 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const channels = border.info.channels;
  const mean = [0, 0, 0], variance = [0, 0, 0];
  const count = border.info.width * border.info.height;
  for (let i = 0; i < border.data.length; i += channels) for (let c = 0; c < 3; c++) mean[c] += border.data[i + c] / count;
  for (let i = 0; i < border.data.length; i += channels) for (let c = 0; c < 3; c++) variance[c] += (border.data[i + c] - mean[c]) ** 2 / count;
  return { width: metadata.width, height: metadata.height, cells, wholeCells, borderMean: mean, borderVariance: variance };
}

function ivoryPaper(summary) {
  assert(summary.borderMean.every((channel) => channel > 190), `Frame 2 must use bright ivory paper: ${JSON.stringify(summary.borderMean)}`);
  assert(Math.max(...summary.borderMean) - Math.min(...summary.borderMean) < 35, "Frame 2 paper must remain softly tinted rather than saturated.");
  assert(summary.borderVariance.every((value) => value > 0.05), "Frame 2 must retain subtle real paper texture in the saved PNG.");
}

function burgundy(summary) {
  assert(summary.borderMean[0] > summary.borderMean[1] * 1.5 && summary.borderMean[0] > summary.borderMean[2] * 1.3, `Frame 3 must remain burgundy: ${JSON.stringify(summary.borderMean)}`);
  assert(summary.borderVariance[0] > 1, "Frame 3 must render its paper texture into the saved PNG.");
}

async function assertVisibleControls(page) {
  assert.equal(await page.$eval(frameButton(1), (button) => button.getAttribute("aria-pressed")), "true");
  const findings = [];
  for (const width of [320, 390, 768, 1440]) {
    await setTestViewport(page, { width, height: 1000 });
    const layout = await page.evaluate(() => ({
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      controls: [1, 2, 3].map((number) => {
        const button = document.querySelector(`[data-testid="frame-option-${number}"]`), r = button.getBoundingClientRect();
        return { text: button.textContent.trim(), width: r.width, height: r.height, left: r.left, right: r.right, disabled: button.disabled };
      }),
      obsoleteVisibleHeadings: [...document.querySelectorAll("h2")].filter((element) => /Dải ảnh (của bạn|cùng Meme)/.test(element.textContent)
        && element.getBoundingClientRect().width > 2 && element.getBoundingClientRect().height > 2).length,
    }));
    assert(layout.scrollWidth <= width, `No horizontal overflow at ${width}px.`);
    assert.equal(layout.obsoleteVisibleHeadings, 0, "The old strip heading must be replaced by frame controls.");
    assert.equal(layout.controls.length, 3);
    for (const [index, button] of layout.controls.entries()) {
      assert.equal(button.text, `Frame ${index + 1}`); assert(button.width >= 44 && button.height >= 44);
      assert(button.left >= 0 && button.right <= width && !button.disabled);
    }
    findings.push(layout);
    await page.screenshot({ path: path.join(output, `idle-${width}.png`), fullPage: true });
  }
  await page.focus(frameButton(2)); await page.keyboard.press("Space");
  assert.equal(await page.$eval(frameButton(2), (button) => button.getAttribute("aria-pressed")), "true", "Frame controls must work with a keyboard.");
  await selectFrame(page, 1);
  return findings;
}

try {
  const ordinary = await pageForMode("ordinary"), { page } = ordinary;
  const responsive = await assertVisibleControls(page);
  const capture = await captureFour(page);
  await selectFrame(page, 2);
  const png2 = await download(page, ordinary.directory, ".button-primary", ".png");
  writeFileSync(path.join(output, "ordinary-frame-2.png"), png2.bytes);
  const summary2 = await pixelSummary(png2.bytes); ivoryPaper(summary2);
  assert.deepEqual(await page.$$eval('.photo-download img', (images) => images.map((image) => image.src)), capture.accepted);
  assert.equal(Boolean(await page.$('[data-testid="strip-composite-preview"]')), TEST_DEVICE !== "desktop", "PC retains SVG preview; mobile uses the prepared PNG.");
  await selectFrame(page, 3);
  const png3 = await download(page, ordinary.directory, ".button-primary", ".png");
  writeFileSync(path.join(output, "ordinary-frame-3.png"), png3.bytes);
  const summary3 = await pixelSummary(png3.bytes); burgundy(summary3);
  for (const width of [320, 390, 1440]) {
    await setTestViewport(page, { width, height: 1000 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, `ordinary-frame-3-screen-${width}.png`), fullPage: true });
  }
  assert.deepEqual(summary3.cells, summary2.cells, "Frames must change only the surrounding artwork, preserving all four photo cells exactly.");
  assert.deepEqual(summary2.wholeCells, summary3.wholeCells, "Frame 2 stars, paper and borders must leave every pixel in all four photo slots unchanged, including the edges.");
  await selectFrame(page, 1);
  const png1 = await download(page, ordinary.directory, ".button-primary", ".png");
  writeFileSync(path.join(output, "ordinary-frame-1.png"), png1.bytes);
  const summary1 = await pixelSummary(png1.bytes, false, false);
  assert.deepEqual(summary1.cells, summary2.cells);
  assert(summary1.borderMean[0] > summary1.borderMean[2] && summary1.borderMean[0] > 180, "Frame 1 must return to the original warm Christmas frame.");
  await selectFrame(page, 2);
  const zip = await download(page, ordinary.directory, '[data-testid="download-all"]', ".zip");
  const entries = unzipSync(zip.bytes);
  assert.equal(Object.keys(entries).length, 5);
  assert.deepEqual(Buffer.from(entries["kokobooth-strip.png"]), png2.bytes, "ZIP must package the selected frame rather than the default frame.");
  capture.accepted.forEach((photo, index) => assert.deepEqual(Buffer.from(entries[`kokobooth-photo-${String(index + 1).padStart(2, "0")}.png`]), photoBytes(photo), "ZIP must retain original captured photo bytes."));
  assert.equal(ordinary.memeRequests.length, 0);
  for (const width of [320, 390, 1440]) {
    await setTestViewport(page, { width, height: 1000 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, `ordinary-frame-2-screen-${width}.png`), fullPage: true });
  }
  report.tests.push({ name: "Frame controls replace the heading, support keyboard/touch and preserve the responsive layout", passed: true, responsive });
  report.tests.push({ name: "Four countdowns, unchanged captured photos and photo resolution, compact paper for Frames 2/3, unchanged Frame 1 and matching ZIP", passed: true, intervals: capture.intervals, frames: [summary1, summary2, summary3] });
  await ordinary.context.close();

  const meme = await pageForMode("meme"), memePage = meme.page;
  await memePage.click('[data-testid="meme-mode-toggle"]');
  await memePage.waitForFunction(() => document.querySelectorAll('.strip-artwork image[href^="data:image/webp"]').length === 4);
  const ids = () => memePage.$eval(".strip-artwork", (element) => element.dataset.memeIds.split(","));
  const selection = await ids(); assert.equal(new Set(selection).size, 4);
  const fixedSelection = async () => { assert.deepEqual(await ids(), selection); assert.equal(new Set(meme.memeRequests).size, 4); };
  const memeCapture = await captureFour(memePage, fixedSelection);
  const final3 = await readyComposite(memePage, 3); await fixedSelection();
  const finalBytes = async (src) => Buffer.from(await memePage.evaluate(async (url) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let binary = ""; for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return btoa(binary);
  }, src), "base64");
  const original3 = await finalBytes(final3), memeSummary3 = await pixelSummary(original3, true); burgundy(memeSummary3);
  // Compare the center of every finished cell to its actual selected source.
  const cellErrors = await memePage.evaluate(async (src, photos, selected) => {
    const load = async (url) => { const image = new Image(); image.src = url; await image.decode(); return image; };
    const final = await load(src), canvas = document.createElement("canvas"); canvas.width = final.width; canvas.height = final.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.drawImage(final, 0, 0);
    const errors = [];
    for (let row = 0; row < 4; row++) for (let col = 0; col < 2; col++) {
      const source = await load(col ? selected[row].src : photos[row]);
      const probe = document.createElement("canvas"); probe.width = 1380; probe.height = 1035;
      const p = probe.getContext("2d", { willReadFrequently: true }); p.drawImage(source, 0, 0, 1380, 1035);
      let error = 0, count = 0;
      for (const fraction of [0.2, 0.5, 0.8]) {
        const x = Math.round(1380 * fraction), y = Math.round(1035 * 0.5);
        const a = ctx.getImageData((col ? 1530 : 90) + x, [90, 1170, 2250, 3330][row] + y, 2, 2).data;
        const e = p.getImageData(x, y, 2, 2).data;
        for (let index = 0; index < a.length; index++) if (index % 4 !== 3) { error += Math.abs(a[index] - e[index]); count++; }
      }
      errors.push({ row, col, meanError: error / count });
    }
    return errors;
  }, final3, memeCapture.accepted, selection.map((id) => library.find((entry) => entry.id === id)));
  assert(cellErrors.every((cell) => cell.meanError < 18), `All eight cells must contain the correct captured photos and fixed memes: ${JSON.stringify(cellErrors)}`);
  await selectFrame(memePage, 2); const final2 = await readyComposite(memePage, 2);
  assert.notEqual(final2, final3); await fixedSelection();
  const memePng2 = await download(memePage, meme.directory, ".button-primary", ".png");
  assert(memePng2.bytes.equals(await finalBytes(final2)), "Download must reuse the exact current-frame preview PNG.");
  const memeSummary2 = await pixelSummary(memePng2.bytes, true); ivoryPaper(memeSummary2);
  assert.deepEqual(memeSummary2.cells, memeSummary3.cells, "Switching a meme frame must preserve all eight image cells exactly.");
  assert.deepEqual(memeSummary2.wholeCells, memeSummary3.wholeCells, "Frame 2 decoration must leave every pixel in all eight photo and meme slots unchanged, including the edges.");
  for (const width of [320, 390, 1440]) {
    await setTestViewport(memePage, { width, height: 1000 });
    assert(await memePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await memePage.screenshot({ path: path.join(output, `meme-frame-2-screen-${width}.png`), fullPage: true });
  }

  // Hold each rasterization briefly so rapid frame changes exercise cancellation.
  await memePage.evaluate((mobile) => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...options) {
      if (this.width === 3240 || this.width === 3000) return original.call(this, (blob) => setTimeout(() => callback(blob), 500), ...options);
      return original.call(this, callback, ...options);
    };
    // The mobile PNG encoder yields between bands instead of using toBlob.
    if (mobile) {
      const timeout = window.setTimeout;
      window.heldBands = []; window.holdBands = true;
      window.setTimeout = function (callback, ms, ...args) {
        if (ms === 0 && window.holdBands && typeof callback === "function") {
          window.heldBands.push(() => callback(...args)); return 0;
        }
        return timeout.call(this, callback, ms, ...args);
      };
    }
  }, TEST_DEVICE !== "desktop");
  await selectFrame(memePage, 3);
  assert(await memePage.$eval(".button-primary", (button) => button.disabled), "Download must wait for the selected frame to finish composing.");
  assert(await memePage.$eval('[data-testid="print-meme"]', (button) => button.disabled), "Print must wait for the selected frame to finish composing.");
  for (const number of [2, 1, 3]) { await selectFrame(memePage, number); await delay(30); }
  if (TEST_DEVICE !== "desktop") await memePage.evaluate(() => {
    window.holdBands = false; window.heldBands.splice(0).forEach((resume) => resume());
  });
  const latest = await readyComposite(memePage, 3); await fixedSelection();
  const latestBytes = await finalBytes(latest);
  assert.deepEqual((await pixelSummary(latestBytes, true)).cells, memeSummary3.cells);
  assert.equal(hash(latestBytes), hash(original3), "Rapid changes must settle on the latest selected frame without stale content.");
  const latestDownload = await download(memePage, meme.directory, ".button-primary", ".png");
  assert(latestDownload.bytes.equals(latestBytes));
  const printLayouts = [];
  for (const number of [3, 2]) {
    await selectFrame(memePage, number);
    const printUrl = await readyComposite(memePage, number); await fixedSelection();
    await memePage.evaluate(() => { window.printCalls = 0; window.print = () => { window.printCalls++; }; });
    await memePage.click('[data-testid="print-meme"]');
    await memePage.waitForFunction(() => window.printCalls === 1 && document.body.dataset.memePrint === "true");
    assert.equal(await memePage.$eval('[data-testid="meme-print-image"]', (image) => image.src), printUrl);
    await memePage.emulateMediaType("print");
    const layout = await memePage.evaluate(() => {
      const sheet = document.querySelector(".meme-print-sheet"), image = sheet.querySelector("img"), r = image.getBoundingClientRect();
      return { visible: getComputedStyle(sheet).display !== "none", headerHidden: getComputedStyle(document.querySelector("header")).display === "none", width: r.width, height: r.height };
    });
    assert(layout.visible && layout.headerHidden); assert(Math.abs(layout.width / layout.height - 3000 / 4575) < 0.001);
    const pdf = Buffer.from(await memePage.pdf({ path: path.join(output, `meme-frame-${number}-print.pdf`), printBackground: true, preferCSSPageSize: true }));
    const pdfText = pdf.toString("latin1");
    assert.equal((pdfText.match(/\/Type\s*\/Page\b/g) || []).length, 1);
    assert(/\/Width 3000/.test(pdfText) && /\/Height 4575/.test(pdfText));
    printLayouts.push({ frame: number, ...layout });
    await memePage.evaluate(() => window.dispatchEvent(new Event("afterprint"))); await memePage.emulateMediaType(null);
  }
  await selectFrame(memePage, 3); await readyComposite(memePage, 3);
  for (const width of [320, 390, 768, 1440]) {
    await setTestViewport(memePage, { width, height: 1000 });
    assert(await memePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await memePage.screenshot({ path: path.join(output, `meme-frame-3-${width}.png`), fullPage: true });
  }
  await fixedSelection();
  report.tests.push({ name: "Fixed memes and unchanged eight cells through compact frames and rapid changes; preview/download share a PNG, Frames 2/3 print one-page PDF without stretching", passed: true, intervals: memeCapture.intervals, selection, requests: meme.memeRequests, frames: [memeSummary2, memeSummary3], cellErrors, printLayouts });
  await meme.context.close();
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.failure = { message: error.message, stack: error.stack };
  throw error;
} finally {
  writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
