import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import sharp from "sharp";
import { applyPhotoFilter, BEAUTY_FILM_GRAIN_SETTINGS } from "../src/lib/photo-processing.ts";

// Synthetic pixels only: the reference portrait is a texture direction, never
// source material for replacing a face or changing capture geometry.
const tests = [];
function image(width, height, colorAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colorAt(x, y), (y * width + x) * 4);
  return { width, height, data };
}
const copy = (photo) => ({ ...photo, data: photo.data.slice() });
const hash = (photo) => createHash("sha256").update(photo.data).digest("hex");
function process(source, filmGrain = false, seed = 123456) {
  const photo = copy(source);
  applyPhotoFilter(photo, "koreanSoftBeauty", { seed, filmGrain });
  return photo;
}
function difference(actual, baseline, margin = 8) {
  let sum = 0, squared = 0, maximum = 0, count = 0, changed = 0;
  for (let y = margin; y < actual.height - margin; y++) for (let x = margin; x < actual.width - margin; x++) {
    const offset = (y * actual.width + x) * 4;
    const delta = actual.data[offset] - baseline.data[offset];
    assert.equal(actual.data[offset + 1] - baseline.data[offset + 1], delta, "Grain must use one neutral offset for every RGB channel, without changing the approved color separation.");
    assert.equal(actual.data[offset + 2] - baseline.data[offset + 2], delta, "Grain must not introduce separate colored channel noise.");
    assert.equal(actual.data[offset + 3], baseline.data[offset + 3], "Film texture must preserve source alpha exactly.");
    sum += delta; squared += delta * delta; maximum = Math.max(maximum, Math.abs(delta)); count++;
    if (delta) changed++;
  }
  return { mean: sum / count, rms: Math.sqrt(squared / count), maximum, changedRatio: changed / count, count };
}

assert(BEAUTY_FILM_GRAIN_SETTINGS, "Film texture must have settings separate from the approved color and detail recipe.");
assert(BEAUTY_FILM_GRAIN_SETTINGS.maxOffset <= 4, "The clean studio finish must cap barely perceptible texture instead of restoring pronounced film noise.");
const source = image(920, 240, (x, y) => [150, 140, 130, (x * 3 + y * 7) % 256]);
const originalHash = hash(source), baseline = process(source), grained = process(source, true);
const repeated = process(source, true), anotherSeed = process(source, true, 987654);
assert.equal(hash(source), originalHash, "Processing a working copy must leave the synthetic source intact.");
assert.equal(hash(grained), hash(repeated), "The same captured seed and pixels must produce exactly the same texture.");
assert.notEqual(hash(grained), hash(anotherSeed), "Different captures should receive distinct film texture.");
assert.notEqual(hash(grained), hash(baseline), "The final capture may receive subtle residual texture when explicitly enabled.");
const explicitOff = copy(source); applyPhotoFilter(explicitOff, "koreanSoftBeauty", { seed: 123456, filmGrain: false });
const defaultOff = copy(source); applyPhotoFilter(defaultOff, "koreanSoftBeauty", { seed: 123456 });
assert.deepEqual(explicitOff, defaultOff, "The default/base processor must remain grain-free for the approved grade and moving preview.");
assert.equal(grained.width, source.width); assert.equal(grained.height, source.height);
for (let offset = 3; offset < source.data.length; offset += 4) assert.equal(grained.data[offset], source.data[offset]);
tests.push({ name: "Opt-in deterministic capture grain preserves source, alpha, dimensions and the grain-free base recipe", passed: true });

const middle = difference(grained, baseline);
assert(middle.rms >= 0.5 && middle.rms <= 1.6, `Clean studio midtones should retain only subtle texture without obvious artificial film noise: ${JSON.stringify(middle)}.`);
assert(Math.abs(middle.mean) < 0.1, `Residual texture must not change average exposure or the approved palette: ${middle.mean}.`);
assert(middle.maximum <= 4 && middle.changedRatio > 0.2, "Residual texture should be finely distributed without large defects.");
tests.push({ name: "Clean midtones receive subtle bounded neutral texture without an exposure or hue shift", passed: true, ...middle });

const protectedTones = [[8, 7, 6], [244, 240, 236], [0, 0, 0], [255, 255, 255]].map((tone) => {
  const photo = image(920, 120, () => [...tone, 255]);
  const clean = process(photo), textured = process(photo, true);
  const stats = difference(textured, clean);
  assert(stats.maximum <= 4 && stats.rms < middle.rms, "Near-black and highlight regions should carry gentler texture than midtones.");
  assert(Math.abs(stats.mean) < 0.1, "Highlight/shadow protection must not introduce an exposure bias.");
  return { input: tone, ...stats };
});
tests.push({ name: "Shadows and highlights retain headroom with restrained neutral grain", passed: true, tones: protectedTones });

const edgeSource = image(920, 160, (x) => [...(x < 460 ? [25, 22, 20] : [188, 139, 117]), 255]);
const cleanEdge = process(edgeSource), texturedEdge = process(edgeSource, true);
const column = (photo, x) => {
  let sum = 0; for (let y = 8; y < photo.height - 8; y++) sum += photo.data[(y * photo.width + x) * 4 + 1];
  return sum / (photo.height - 16);
};
const midpoint = (column(cleanEdge, 450) + column(cleanEdge, 470)) / 2;
const crossing = (photo) => Array.from({ length: 31 }, (_, index) => index + 445).find((x) => column(photo, x) > midpoint);
assert.equal(crossing(texturedEdge), crossing(cleanEdge), "Film texture must leave a strong feature at its existing pixel coordinate.");
const cleanContrast = column(cleanEdge, 460) - column(cleanEdge, 459);
const grainContrast = column(texturedEdge, 460) - column(texturedEdge, 459);
assert(cleanContrast > 100 && Math.abs(cleanContrast - grainContrast) < 3, "A strong eye/hair boundary must keep its local contrast and sharpness.");
assert(difference(texturedEdge, cleanEdge).maximum <= 4, "Texture must not produce heavy halos around sharp features.");
tests.push({ name: "Strong feature coordinates and edge contrast stay intact", passed: true, cleanContrast, grainContrast, crossing: crossing(texturedEdge) });

for (const [width, height] of [[1, 1], [1, 17], [19, 1], [3, 3], [79, 41]]) {
  const photo = image(width, height, (x, y) => [120 + x % 50, 85 + y % 50, 70, 127]);
  const textured = process(photo, true);
  assert.equal(textured.data.length, width * height * 4);
  assert.equal(textured.width, width); assert.equal(textured.height, height);
  for (let offset = 3; offset < textured.data.length; offset += 4) assert.equal(textured.data[offset], 127);
}
tests.push({ name: "Tiny images, odd dimensions and borders preserve the complete RGBA buffer", passed: true });

const native = image(1920, 1440, () => [150, 140, 130, 255]);
const started = performance.now(), nativeClean = process(native), nativeGrain = process(native, true);
const captureMs = performance.now() - started;
const resize = async (photo) => ({ width: 1380, height: 1035, data: new Uint8ClampedArray(await sharp(Buffer.from(photo.data), {
  raw: { width: photo.width, height: photo.height, channels: 4 },
}).resize(1380, 1035, { kernel: "lanczos3" }).raw().toBuffer()) });
const [framedClean, framedGrain] = await Promise.all([resize(nativeClean), resize(nativeGrain)]);
// Resampling rounds channels independently, so texture survival is measured in
// luminance here rather than enforcing exact RGB deltas after interpolation.
let framedSquared = 0, framedSum = 0, framedCount = 0;
for (let offset = (8 * framedGrain.width + 8) * 4 + 1; offset < framedGrain.data.length - 8 * framedGrain.width * 4; offset += 4) {
  const delta = framedGrain.data[offset] - framedClean.data[offset];
  framedSquared += delta * delta; framedSum += delta; framedCount++;
}
const framedRms = Math.sqrt(framedSquared / framedCount), framedMean = framedSum / framedCount;
assert(framedRms >= 0.35 && framedRms <= 1.5, `The real native-to-strip downscale must retain only subtle clean texture: ${framedRms}.`);
assert(Math.abs(framedMean) < 0.1, "Framing must not turn residual texture into a visible exposure shift.");
tests.push({ name: "Native 1920×1440 capture keeps subtle clean texture after 1380×1035 strip resampling", passed: true, framedRms, framedMean, twoCaptureMs: Math.round(captureMs) });

mkdirSync(".hallmark/test-results", { recursive: true });
const report = { passed: true, input: "Synthetic pixels only; no webcam or reference portrait used as source", tests,
  limitations: ["Statistical and geometry fixtures verify the finishing pass. Grain appearance under actual webcam lighting still needs a device check."] };
writeFileSync(".hallmark/test-results/beauty-grain-results.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
