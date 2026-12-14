import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { installSyntheticCamera } from "./helpers/synthetic-camera.mjs";
import { configureTestDevice } from "./helpers/test-device.mjs";

const output = path.resolve(".hallmark/test-results/cadence"); mkdirSync(output, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true, args: ["--disable-background-timer-throttling"] });
const report = { passed: false, profiles: [], errors: [], limitations: ["Synthetic 30fps camera in Chrome. iPhone/Android UA, viewport and 4x CPU slowdown exercise the app's mobile branches; this is not physical camera, Safari/WebKit, mobile GPU or native save-dialog verification."] };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const devices = (process.env.CADENCE_DEVICES || "desktop,android,iphone").split(",");
try {
  for (const device of devices) for (const color of [false, true]) {
    const context = await browser.createBrowserContext(), page = await context.newPage();
    page.on("pageerror", (error) => report.errors.push(error.message));
    await configureTestDevice(page, device);
    await installSyntheticCamera(page);
    await page.goto(process.env.TEST_URL || "http://localhost:3000", { waitUntil: "networkidle0" }); await page.bringToFront();
    const cpuRate = device === "desktop" ? 1 : Number(process.env.MOBILE_CPU_RATE || 4);
    await page.emulateCPUThrottling(cpuRate);
    if (color) await page.click('[data-testid="korean-beauty-toggle"]');
    await page.evaluate(() => {
      const stage = document.querySelector(".camera-stage"), canvas = document.querySelector(".camera-filter-preview"), video = document.querySelector("video");
      const probe = window.cadenceProbe = { preview: [], source: [], phases: [], ticks: [], tasks: [], workerRequests: 0 };
      const phase = () => stage.dataset.phase;
      new MutationObserver(() => probe.preview.push({ t: performance.now(), n: +canvas.dataset.frames, phase: phase() })).observe(canvas, { attributes: true, attributeFilter: ["data-frames"] });
      new MutationObserver(() => probe.phases.push({ t: performance.now(), phase: phase() })).observe(stage, { attributes: true, attributeFilter: ["data-phase"] });
      video.addEventListener("playing", () => {
        const frame = (now, metadata) => { probe.source.push({ t: performance.now(), n: metadata.presentedFrames, phase: phase() }); video.requestVideoFrameCallback(frame); };
        video.requestVideoFrameCallback(frame);
      }, { once: true });
      let previous = performance.now();
      setInterval(() => { const t = performance.now(); probe.ticks.push({ t, previous, gap: t - previous }); previous = t; }, 16);
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => probe.tasks.push({ t: entry.startTime, duration: entry.duration }));
      }).observe({ type: "longtask", buffered: true });
      const postMessage = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) { probe.workerRequests++; return postMessage.apply(this, args); };
    });
    await page.click(".button-primary");
    await page.waitForFunction(() => document.querySelector(".camera-stage")?.dataset.phase === "ready");
    await page.waitForFunction(() => document.querySelector(".camera-filter-preview")?.dataset.ready === "true");
    await delay(2500);
    await page.click(".button-primary");
    await page.waitForFunction(() => document.querySelector(".camera-stage")?.dataset.phase === "review", { timeout: 35000 });
    await page.waitForFunction(() => document.querySelector(".photo-review-image")?.complete && document.querySelector(".photo-review-image")?.naturalWidth > 0);
    await delay(100);
    const metrics = await page.evaluate(() => {
      const probe = window.cadenceProbe;
      const ready = probe.phases.find((entry) => entry.phase === "ready").t;
      const start = probe.phases.find((entry) => entry.phase === "countdown").t;
      const review = probe.phases.find((entry) => entry.phase === "review").t;
      const percentile = (values, p) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0; };
      const summarize = (from, to) => {
        const samples = (entries) => entries.filter(({ t }) => t >= from && t < to);
        const preview = samples(probe.preview), source = samples(probe.source);
        const gaps = preview.slice(1).map((entry, index) => entry.t - preview[index].t);
        const ticks = probe.ticks.filter((entry) => entry.previous < to && entry.t >= from);
        const tasks = probe.tasks.filter((entry) => entry.t < to && entry.t + entry.duration >= from);
        return {
          previewFps: preview.length / ((to - from) / 1000), sourceFps: source.length / ((to - from) / 1000),
          p95FrameGap: percentile(gaps, .95), maxFrameGap: Math.max(0, ...gaps),
          maxEventLoopGap: Math.max(0, ...ticks.map((entry) => entry.gap)),
          maxLongTask: Math.max(0, ...tasks.map((entry) => entry.duration)), longTasks: tasks.length,
        };
      };
      const canvas = document.querySelector(".camera-filter-preview"), photo = document.querySelector(".photo-review-image");
      return { live: summarize(ready + 500, start), countdown: summarize(start + 150, start + 4800), shutter: summarize(start + 4800, review),
        captureAfterCountdownMs: review - start - 5000, workerRequests: probe.workerRequests, previewWidth: canvas.width,
        photoWidth: photo.naturalWidth, photoHeight: photo.naturalHeight, elapsed: review - start };
    });
    assert(metrics.elapsed >= 4900);
    assert.equal(metrics.photoWidth, color ? 1920 : 1380); assert.equal(metrics.photoHeight, color ? 1440 : 1035);
    assert(metrics.live.previewFps >= metrics.live.sourceFps * .8 && metrics.countdown.previewFps >= metrics.countdown.sourceFps * .8, "Preview must follow the synthetic camera during live view and countdown.");
    report.profiles.push({ device, preset: color ? "color" : "bw", cpuRate, ...metrics });
    console.log(JSON.stringify(report.profiles.at(-1)));
    await context.close();
  }
  assert.deepEqual(report.errors, []); report.passed = true;
} catch (error) { report.failure = error.stack; throw error; }
finally { writeFileSync(path.join(output, process.env.CADENCE_REPORT || "results.json"), JSON.stringify(report, null, 2)); await browser.close(); }
