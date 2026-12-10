import assert from "node:assert/strict";
import { applyClassicMonochrome, applyPhotoFilter, createPhotoFilterProcessor, DEFAULT_PHOTO_FILTER, getCaptureGeometry, PHOTO_FILTER_PRESETS } from "../src/lib/photo-processing.ts";
import { optimizeCameraTrack } from "../src/lib/camera-quality.ts";

function image(width, height, colorAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const color = colorAt(x, y);
    data.set(color, (y * width + x) * 4);
  }
  return { data, width, height };
}

const colored = image(5, 5, () => [180, 100, 60, 173]);
applyClassicMonochrome(colored);
for (let offset = 0; offset < colored.data.length; offset += 4) {
  assert.equal(colored.data[offset], colored.data[offset + 1]);
  assert.equal(colored.data[offset + 1], colored.data[offset + 2]);
  assert.equal(colored.data[offset + 3], 173);
}

const tones = image(5, 1, (x) => [20, 60, 128, 200, 240].map((value) => [value, value, value, 255])[x]);
applyClassicMonochrome(tones);
assert(tones.data[0] < 10, "Deep shadows should no longer look like lifted gray.");
assert(tones.data[12] > 205, "Highlights should separate from the midtones.");
assert(tones.data[8] > 120 && tones.data[8] < 135, "Midtones should remain usable for skin detail.");

const flat = image(9, 9, () => [128, 128, 128, 255]);
applyClassicMonochrome(flat);
assert.equal(new Set([...flat.data].filter((_, index) => index % 4 !== 3)).size, 1, "Sharpening must not add texture to a flat surface.");

const edge = image(10, 5, (x) => x < 5 ? [50, 50, 50, 255] : [200, 200, 200, 255]);
applyClassicMonochrome(edge);
const at = (x) => edge.data[(2 * 10 + x) * 4];
assert(at(4) < at(1) && at(5) > at(8), "Sharpening should increase local edge separation.");
assert(at(1) - at(4) <= 10 && at(5) - at(8) <= 10, "Edge boosts must be capped to avoid strong halos.");

const hd = getCaptureGeometry(1920, 1080, 1380, 1035);
assert.deepEqual(hd, { sourceX: 240, sourceY: 0, sourceWidth: 1440, sourceHeight: 1080, width: 1380, height: 1035 });
const low = getCaptureGeometry(640, 480, 1380, 1035);
assert.equal(low.width, 640);
assert.equal(low.height, 480, "Low-resolution camera input must not be enlarged before processing.");
const portrait = getCaptureGeometry(720, 1280, 1380, 1035);
assert.equal(portrait.width / portrait.height, 4 / 3);
assert.equal(portrait.sourceY, 370);

// Test the film's visible behavior without coupling the assertions to its LUT.
function averageRegion(photo, x, y, width, height, channel = 1) {
  let sum = 0;
  for (let row = y; row < y + height; row++) for (let column = x; column < x + width; column++) {
    sum += photo.data[(row * photo.width + column) * 4 + channel];
  }
  return sum / (width * height);
}

function filmFlat(value, seed = 42) {
  const photo = image(160, 120, () => [value, value, value, 255]);
  applyPhotoFilter(photo, "vintage-bw-film", { seed });
  return photo;
}

const centralTone = (photo) => averageRegion(photo, 64, 48, 32, 24);
assert.equal(PHOTO_FILTER_PRESETS["vintage-bw-film"].name, "Vintage B&W Film");
assert.equal(DEFAULT_PHOTO_FILTER, "vintage-bw-film");

const classicDirect = image(17, 13, (x, y) => [x * 13, y * 17, 100, 70 + x]);
const classicThroughRegistry = { ...classicDirect, data: classicDirect.data.slice() };
applyClassicMonochrome(classicDirect);
applyPhotoFilter(classicThroughRegistry, "classic");
assert.deepEqual(classicThroughRegistry, classicDirect, "Registering vintage must preserve every pixel from the classic preset.");

const originalFilm = image(97, 73, (x, y) => [70 + x, 60 + y, 120, (x * 3 + y * 7) % 256]);
const filmA = { ...originalFilm, data: originalFilm.data.slice() };
const filmB = { ...originalFilm, data: originalFilm.data.slice() };
const filmAnotherSeed = { ...originalFilm, data: originalFilm.data.slice() };
const filmBuffer = filmA.data;
applyPhotoFilter(filmA, "vintage-bw-film", { seed: 123 });
applyPhotoFilter(filmB, "vintage-bw-film", { seed: 123 });
applyPhotoFilter(filmAnotherSeed, "vintage-bw-film", { seed: 456 });
assert.deepEqual(filmA.data, filmB.data, "The same input and grain seed must render identically for preview and export.");
assert.notDeepEqual(filmA.data, filmAnotherSeed.data, "A different grain seed must generate a different film texture.");
assert.equal(filmA.width, originalFilm.width);
assert.equal(filmA.height, originalFilm.height);
assert.equal(filmA.data, filmBuffer, "Processing must retain the input pixel buffer and resolution.");
for (let offset = 3; offset < filmA.data.length; offset += 4) {
  assert.equal(filmA.data[offset], originalFilm.data[offset], "The filter must preserve alpha, including transparent pixels.");
}

const levels = [0, 8, 20, 40, 64, 96, 128, 160, 192, 208, 224, 240, 255];
const response = levels.map((value) => centralTone(filmFlat(value)));
for (let index = 1; index < response.length; index++) {
  assert(response[index] > response[index - 1], "Increasing scene light must preserve ordered, separated tones.");
}
const responseAt = (level) => response[levels.indexOf(level)];
assert(responseAt(0) < 10, "Film blacks should remain deep rather than becoming a gray matte wash.");
assert(responseAt(40) - responseAt(20) > 6, "Dark clothing and hair tones must retain shadow separation.");
assert(responseAt(128) > 120 && responseAt(128) < 155, "Skin-range midtones should stay luminous without washing out.");
assert(responseAt(255) < 253 && responseAt(255) > 230, "The highlight shoulder must leave headroom instead of clipping to white.");
assert(responseAt(255) - responseAt(224) < responseAt(160) - responseAt(128), "Highlights should compress more gently than middle tones.");

const filmTexture = filmFlat(128);
const warmChannels = [0, 1, 2].map((channel) => averageRegion(filmTexture, 64, 48, 32, 24, channel));
assert(warmChannels[0] > warmChannels[1] && warmChannels[1] > warmChannels[2], "Vintage monochrome should have the reference's warm brown bias.");
assert(warmChannels[0] - warmChannels[2] > 11 && warmChannels[0] - warmChannels[2] < 21, "Midtones should be visibly warm like the reference while staying near monochrome.");
const warmShadow = filmFlat(40);
const shadowChannels = [0, 1, 2].map((channel) => averageRegion(warmShadow, 64, 48, 32, 24, channel));
assert(shadowChannels[0] > shadowChannels[1] && shadowChannels[1] > shadowChannels[2], "Dark hair and clothing should retain a brown-black tint rather than turn neutral gray.");
assert(shadowChannels[0] - shadowChannels[2] > 3 && shadowChannels[0] - shadowChannels[2] < 14 && shadowChannels[1] < 50,
  "Warm shadows must remain deep, with a restrained color split.");
const warmWhite = filmFlat(255);
const highlightChannels = [0, 1, 2].map((channel) => averageRegion(warmWhite, 64, 48, 32, 24, channel));
assert(highlightChannels[0] > highlightChannels[1] && highlightChannels[1] > highlightChannels[2], "Highlights should feel ivory instead of pure neutral white.");
assert(highlightChannels[0] < 254 && highlightChannels[2] > 230, "Ivory warmth must retain bright-channel headroom without yellowing the whites.");
assert(highlightChannels[0] - highlightChannels[2] < warmChannels[0] - warmChannels[2], "Highlight warmth should taper so bright skin does not acquire a heavy sepia cast.");
const noiseSamples = [];
for (let y = 48; y < 72; y++) for (let x = 64; x < 96; x++) {
  const offset = (y * filmTexture.width + x) * 4;
  noiseSamples.push(filmTexture.data[offset + 1]);
  assert(Math.abs((filmTexture.data[offset] - filmTexture.data[offset + 2]) - (warmChannels[0] - warmChannels[2])) <= 1.1,
    "Grain must be neutral rather than introducing colored speckles.");
}
const noiseMean = noiseSamples.reduce((sum, value) => sum + value, 0) / noiseSamples.length;
const noiseRms = Math.sqrt(noiseSamples.reduce((sum, value) => sum + (value - noiseMean) ** 2, 0) / noiseSamples.length);
assert(noiseRms > 0.5 && noiseRms < 3.5, "Film texture should be visible but fine enough to preserve skin detail.");
assert(Math.max(...noiseSamples) - Math.min(...noiseSamples) < 16, "Grain must not become high-amplitude salt-and-pepper noise.");

const cornerTones = [[0, 0], [152, 0], [0, 112], [152, 112]].map(([x, y]) => averageRegion(filmTexture, x, y, 8, 8));
for (const corner of cornerTones) {
  assert(noiseMean - corner > 3 && noiseMean - corner < 18, "Vignette should gently darken corners without drawing a heavy border.");
}
assert(Math.max(...cornerTones) - Math.min(...cornerTones) < 2, "Vignette must stay symmetric instead of changing crop geometry.");

const filmEdge = image(920, 64, (x) => x < 460 ? [64, 64, 64, 255] : [192, 192, 192, 255]);
applyPhotoFilter(filmEdge, "vintage-bw-film", { seed: 42 });
const edgeColumn = (x) => averageRegion(filmEdge, x, 24, 1, 16);
assert(edgeColumn(461) - edgeColumn(458) > 100, "Softness must preserve facial-scale edge contrast instead of visibly blurring it.");
const maximumEdgeHalo = Math.max(edgeColumn(456) - edgeColumn(459), edgeColumn(460) - edgeColumn(463));
assert(maximumEdgeHalo <= 10,
  "Detail recovery must bound dark and bright edge overshoot instead of producing strong sharpening halos.");
const edgeMidpoint = (edgeColumn(450) + edgeColumn(470)) / 2;
assert(edgeColumn(459) < edgeMidpoint && edgeColumn(460) > edgeMidpoint, "Processing must leave the scene edge at its original pixel position.");

// Calibrate each source tone using a uniform photograph at the same coordinates.
// This separates spatial detail recovery from the film curve, vignette and seeded grain.
const blurredLevels = [64, 64, 72, 96, 120, 160, 184, 192, 192];
const blurredEdge = image(920, 64, (x) => {
  const level = x < 455 ? 64 : x > 463 ? 192 : blurredLevels[x - 455];
  return [level, level, level, 255];
});
applyPhotoFilter(blurredEdge, "vintage-bw-film", { seed: 42 });
const uniformToneColumns = blurredLevels.map((level, index) => {
  const uniformTone = image(920, 64, () => [level, level, level, 255]);
  applyPhotoFilter(uniformTone, "vintage-bw-film", { seed: 42 });
  return averageRegion(uniformTone, 455 + index, 24, 1, 16);
});
const recoveredSlope = averageRegion(blurredEdge, 460, 24, 1, 16) - averageRegion(blurredEdge, 459, 24, 1, 16);
const tonalSlope = uniformToneColumns[5] - uniformToneColumns[4];
assert(recoveredSlope > tonalSlope + 2,
  "A slightly blurred feature must gain real local separation beyond the global film contrast curve.");
for (let index = 0; index < blurredLevels.length; index++) {
  assert(Math.abs(averageRegion(blurredEdge, 455 + index, 24, 1, 16) - uniformToneColumns[index]) <= 10,
    "Restored facial details must stay restrained across both sides of a blurred edge.");
}

const smallNoise = image(920, 64, (x, y) => {
  const level = (x + y) % 2 ? 129 : 127;
  return [level, level, level, 255];
});
const noiseFloor = [127, 129].map((level) => image(920, 64, () => [level, level, level, 255]));
for (const photo of [smallNoise, ...noiseFloor]) applyPhotoFilter(photo, "vintage-bw-film", { seed: 42 });
let noiseAmplification = 0;
for (let y = 2; y < 62; y++) for (let x = 2; x < 918; x++) {
  const offset = (y * smallNoise.width + x) * 4 + 1;
  const baseline = noiseFloor[(x + y) % 2];
  noiseAmplification = Math.max(noiseAmplification, Math.abs(smallNoise.data[offset] - baseline.data[offset]));
}
assert(noiseAmplification <= 1, "Small sensor fluctuations must not be sharpened into extra skin texture.");

const protectedEdge = image(920, 64, (x) => x < 460 ? [0, 0, 0, 255] : [255, 255, 255, 255]);
applyPhotoFilter(protectedEdge, "vintage-bw-film", { seed: 42 });
const protectedColumn = (x) => averageRegion(protectedEdge, x, 24, 1, 16);
assert(protectedColumn(459) > 0 && protectedColumn(460) < 253,
  "Detail recovery must retain deep-black and bright-skin headroom next to high-contrast edges.");
assert(Math.abs(protectedColumn(459) - protectedColumn(456)) < 3 && Math.abs(protectedColumn(460) - protectedColumn(463)) < 3,
  "Near-black and near-white edges must receive less sharpening than midtone features.");

const reusableProcessor = createPhotoFilterProcessor();
for (const [width, height] of [[33, 25], [79, 41], [33, 25]]) {
  const reused = image(width, height, (x, y) => [80 + x, 90 + y, 120, 255]);
  const independent = { ...reused, data: reused.data.slice() };
  reusableProcessor(reused, { seed: 123 });
  applyPhotoFilter(independent, "vintage-bw-film", { seed: 123 });
  assert.deepEqual(reused, independent, "Preview workspace reuse and resize must match fresh capture processing.");
}

const cameraApplications = [];
await optimizeCameraTrack({
  readyState: "live",
  getCapabilities: () => ({ focusMode: ["manual", "continuous"], exposureMode: ["continuous"], whiteBalanceMode: ["continuous"] }),
  applyConstraints: async (constraints) => { cameraApplications.push(constraints); },
});
assert.deepEqual(cameraApplications, [{ advanced: [{ focusMode: "continuous", exposureMode: "continuous", whiteBalanceMode: "continuous" }] }],
  "Supported camera controls should keep focus, exposure and white balance updating while people move.");

const focusApplications = [];
await optimizeCameraTrack({
  readyState: "live",
  getCapabilities: () => ({ focusMode: ["continuous"], exposureMode: ["manual"], whiteBalanceMode: ["single-shot"] }),
  applyConstraints: async (constraints) => { focusApplications.push(constraints); },
});
assert.deepEqual(focusApplications, [{ advanced: [{ focusMode: "continuous" }] }],
  "Unsupported automatic camera controls must be omitted instead of risking a driver rejection.");

let unsupportedApplications = 0;
await optimizeCameraTrack({
  readyState: "live",
  getCapabilities: () => ({ focusMode: ["manual"] }),
  applyConstraints: async () => { unsupportedApplications++; },
});
assert.equal(unsupportedApplications, 0, "A basic webcam without automatic controls must keep its current settings.");
await assert.doesNotReject(() => optimizeCameraTrack({
  readyState: "live",
  getCapabilities: () => ({ focusMode: ["continuous"] }),
  applyConstraints: async () => { throw new Error("Driver rejected advertised focus control"); },
}), "A rejected optional focus request must not prevent the camera from opening.");
await assert.doesNotReject(() => optimizeCameraTrack({
  readyState: "live",
  getCapabilities: () => { throw new Error("Device disconnected"); },
}), "A disconnected driver must not cause an unhandled startup failure.");
let stoppedTrackReads = 0;
await optimizeCameraTrack({ readyState: "ended", getCapabilities: () => { stoppedTrackReads++; return {}; } });
assert.equal(stoppedTrackReads, 0, "Stopped tracks must not be queried or reconfigured.");
await assert.doesNotReject(() => optimizeCameraTrack({ readyState: "live" }), "Browsers without camera capability discovery must remain supported.");

console.log("Photo processing passed: classic unchanged; vintage tones, retained shadows and highlights, fine neutral grain, bounded detail recovery without amplifying tiny sensor noise, preserved edges/alpha/resolution, deterministic preview/export and optional camera-control fallbacks.");
console.log(JSON.stringify({ recoveredEdgeSlope: recoveredSlope, toneOnlyEdgeSlope: tonalSlope, maximumEdgeHalo, noiseAmplification }, null, 2));
