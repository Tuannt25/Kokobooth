import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { applyPhotoFilter, getKoreanSkinConfidence, gradeKoreanBeautyRGB, KOREAN_BEAUTY_SETTINGS, PHOTO_FILTER_PRESETS } from "../src/lib/photo-processing.ts";

const results = [];
function image(width, height, colorAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set(colorAt(x, y), (y * width + x) * 4);
  }
  return { width, height, data };
}
function copy(photo) { return { ...photo, data: photo.data.slice() }; }
function hash(photo) { return createHash("sha256").update(photo.data).digest("hex"); }
function process(photo, preset = "koreanSoftBeauty") { applyPhotoFilter(photo, preset, { seed: 123 }); return photo; }
function mean(photo, channel = 1, left = 8, top = 8, width = photo.width - 16, height = photo.height - 16) {
  let sum = 0;
  for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) sum += photo.data[(y * photo.width + x) * 4 + channel];
  return sum / (width * height);
}
function rmsDifference(actual, reference, channel = 1, margin = 8) {
  let sum = 0, count = 0;
  for (let y = margin; y < actual.height - margin; y++) for (let x = margin; x < actual.width - margin; x++) {
    const offset = (y * actual.width + x) * 4 + channel;
    sum += (actual.data[offset] - reference.data[offset]) ** 2; count++;
  }
  return Math.sqrt(sum / count);
}
const luminance = (rgb) => rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
const smoothstep = (low, high, value) => { const t = Math.max(0, Math.min(1, (value - low) / (high - low))); return t * t * (3 - 2 * t); };
function gradingOnly(source) {
  const { width, height } = source;
  const radius = Math.max(1, Math.round(width / KOREAN_BEAUTY_SETTINGS.referenceWidth));
  const result = copy(source);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    const rgb = [...source.data.subarray(offset, offset + 3)].map((value) => value / 255);
    const centerLuma = luminance(rgb);
    let localGaussian = 0, edge = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.max(0, Math.min(width - 1, x + dx * radius));
      const yy = Math.max(0, Math.min(height - 1, y + dy * radius));
      const neighbor = (yy * width + xx) * 4;
      const light = luminance(source.data.subarray(neighbor, neighbor + 3)) / 255;
      localGaussian += light * (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1) / 16;
      edge = Math.max(edge, Math.abs(light - centerLuma));
    }
    const edgeProtection = 1 - smoothstep(KOREAN_BEAUTY_SETTINGS.edgeLow, KOREAN_BEAUTY_SETTINGS.edgeHigh, edge);
    const color = gradeKoreanBeautyRGB(...rgb, getKoreanSkinConfidence(...rgb) * edgeProtection, localGaussian);
    for (let ch = 0; ch < 3; ch++) result.data[offset + ch] = Math.round(color[ch] * 255);
  }
  return result;
}

// Recorded from the existing implementation before the beauty module was added.
// These byte hashes detect accidental changes to either OFF preset, including alpha.
const oldPipelineHashes = {
  classic: "15ae1e2a4dcdc7446344d9401b09c57c638f0c1300df5b4570264a3479ed8b7b",
  "vintage-bw-film": "5a1b9443314439e80831c3255514cbe93f5305203346723df21e465d98e68c58",
};
for (const [preset, expected] of Object.entries(oldPipelineHashes)) {
  const fixture = image(101, 77, (x, y) => [(x * 17 + y * 5) % 256, (x * 3 + y * 13) % 256, (x * 11 + y * 7) % 256, (x * 9 + y * 3) % 256]);
  process(fixture, preset);
  assert.equal(hash(fixture), expected, `${preset}: turning beauty OFF must preserve the complete previous pixel pipeline byte for byte.`);
}
results.push({ name: "Both existing presets preserve their pre-change byte hashes", passed: true, hashes: oldPipelineHashes });
assert(PHOTO_FILTER_PRESETS.koreanSoftBeauty, "Register the requested koreanSoftBeauty preset.");

const fixture = image(97, 73, (x, y) => [70 + x, 60 + y, 120, (x * 3 + y * 7) % 256]);
const filtered = copy(fixture), repeated = copy(fixture), buffer = filtered.data;
process(filtered); process(repeated);
assert.deepEqual(filtered, repeated, "Identical input must produce identical beauty pixels without random noise.");
assert.equal(filtered.width, fixture.width); assert.equal(filtered.height, fixture.height);
assert.equal(filtered.data, buffer, "Keep the original pixel buffer and resolution.");
for (let offset = 3; offset < fixture.data.length; offset += 4) assert.equal(filtered.data[offset], fixture.data[offset], "Beauty must preserve alpha.");
results.push({ name: "Deterministic processing preserves alpha, dimensions and the input buffer", passed: true });

const noise = (x, y) => ((x * 37 + y * 23 + x * y * 7) % 17) - 8;
const noiseResult = (color) => {
  const noisy = image(128, 96, (x, y) => [...color.map((value) => value + noise(x, y)), 255]);
  const flat = image(128, 96, () => [...color, 255]);
  const before = rmsDifference(noisy, flat);
  process(noisy); process(flat);
  return { before, after: rmsDifference(noisy, flat), ratio: rmsDifference(noisy, flat) / before };
};
const skinNoise = noiseResult([188, 139, 117]);
const blueNoise = noiseResult([76, 119, 169]);
assert(skinNoise.after < skinNoise.before * 0.96, `Selective smoothing should reduce small skin fluctuations: ${JSON.stringify(skinNoise)}.`);
assert(skinNoise.ratio < blueNoise.ratio - 0.05, "Skin should be smoothed more than non-skin clothing/background texture; do not globally blur the photograph.");
results.push({ name: "Small skin noise is reduced selectively while non-skin texture survives", passed: true, skinNoise, blueNoise });

const tones = [[18, 16, 15], [64, 48, 39], [106, 72, 56], [188, 139, 117], [228, 198, 178], [245, 235, 225]];
const graded = tones.map((tone) => {
  const result = process(image(64, 48, () => [...tone, 255]));
  return [0, 1, 2].map((channel) => mean(result, channel));
});
for (let i = 1; i < graded.length; i++) assert(graded[i][1] > graded[i - 1][1], "Increasing scene light must keep distinct ordered tones.");
assert(graded[3][1] - tones[3][1] >= 2 && graded[3][1] - tones[3][1] <= 25, "Skin-range exposure should brighten naturally without a flat white beauty wash.");
assert(graded[0][1] >= 3 && graded[0][1] < 35, "Dark hair and clothing must retain deep tones with usable shadow detail.");
assert(graded[5].every((channel) => channel < 255), "Near-white skin must retain highlight headroom rather than clip.");
assert(graded[3][0] > graded[3][1] && graded[3][1] > graded[3][2], "Skin should remain warm and colored rather than become monochrome.");
assert(graded[3][0] - graded[3][2] > 20, "Keep natural color separation in the reference's skin tones.");
const blue = process(image(64, 48, () => [60, 100, 170, 255]));
assert(mean(blue, 2) > mean(blue, 0) + 55, "Blue clothing/background must retain its own hue.");
results.push({ name: "Bright natural skin, deep ordered shadows and soft highlights retain headroom", passed: true, graded });

const neutralTones = [0, 8, 24, 32, 64, 96, 128, 160, 192, 224, 240, 255].map((level) => {
  const photo = process(image(64, 48, () => [level, level, level, 255]));
  return { input: level, rgb: [0, 1, 2].map((ch) => mean(photo, ch)) };
});
for (let i = 1; i < neutralTones.length; i++) assert(luminance(neutralTones[i].rgb) > luminance(neutralTones[i - 1].rgb), "A neutral exposure ramp must retain ordered, distinct luminance steps.");
const neutralAt = (level) => neutralTones.find((tone) => tone.input === level).rgb;
const nearWhite = neutralAt(240);
for (const level of [0, 8, 24, 32, 64, 96, 128, 160, 192]) {
  const rgb = neutralAt(level);
  assert(Math.max(...rgb) - Math.min(...rgb) <= 3, "Neutral fabric, hair and middle tones must not acquire the previous plum/rose or amber cast.");
}
assert(luminance(neutralAt(0)) <= 5 && luminance(neutralAt(24)) >= 12 && luminance(neutralAt(24)) <= 32, "Deep neutral blacks must retain distinguishable shadow steps without becoming washed gray.");
assert(Math.max(...nearWhite) - Math.min(...nearWhite) <= 2 && neutralAt(255).every((ch) => ch < 255), "White highlights should stay nearly neutral and keep a soft, unclipped shoulder.");
results.push({ name: "Clean neutral shadows and midtones retain deep blacks and a monotonic soft white shoulder", passed: true, neutralTones });

// Independent palette bounds replace snapshots of the previous plum/rose recipe.
// The supplied collage has navy from its real backdrop and cream from its frame;
// neither is a global color cast to impose on arbitrary webcam scenes.
const paletteAnchors = [
  { name: "neutral black", input: [0, 0, 0] },
  { name: "neutral shadow", input: [24, 24, 24] },
  { name: "clean neutral middle", input: [128, 128, 128] },
  { name: "medium skin", input: [188, 139, 117] },
  { name: "cream skin highlight", input: [228, 198, 178] },
  { name: "existing rose wall", input: [175, 137, 152] },
  { name: "navy background", input: [29, 43, 70] },
  { name: "near-white", input: [240, 240, 240] },
];
const anchorsBefore = paletteAnchors.map((anchor) => [...anchor.input]);
function pointwiseColor(tone) {
  const rgb = tone.map((value) => value / 255);
  return gradeKoreanBeautyRGB(...rgb, getKoreanSkinConfidence(...rgb), luminance(rgb));
}
const ordered = paletteAnchors.map((anchor) => pointwiseColor(anchor.input));
const reversed = paletteAnchors.toReversed().map((anchor) => pointwiseColor(anchor.input)).toReversed();
assert.deepEqual(reversed, ordered, "Pointwise grading must depend only on the input color and weights, never the previous call or pixel order.");
const scratch = [9, -9, 9];
for (const anchor of paletteAnchors) {
  const rgb = anchor.input.map((value) => value / 255);
  const expected = pointwiseColor(anchor.input);
  assert.deepEqual(gradeKoreanBeautyRGB(...rgb, getKoreanSkinConfidence(...rgb), luminance(rgb), scratch), expected, "Reusing the grade output tuple must not leak another pixel's color.");
}
assert.deepEqual(paletteAnchors.map((anchor) => anchor.input), anchorsBefore, "Pointwise grading must leave all source color coordinates untouched.");
const palettePhoto = process(image(192, 128, (x, y) => [...paletteAnchors[Math.floor(y / 64) * 4 + Math.floor(x / 48)].input, 127]));
for (const [i, anchor] of paletteAnchors.entries()) {
  const actual = [0, 1, 2].map((ch) => mean(palettePhoto, ch, i % 4 * 48 + 20, Math.floor(i / 4) * 64 + 28, 8, 8));
  assert(actual.every((value, ch) => Math.abs(value - Math.round(ordered[i][ch] * 255)) <= 1), "Moving a uniform patch around the image must not change its pointwise color or add a vignette.");
  anchor.actual = actual;
}
const paletteAt = (name) => paletteAnchors.find((anchor) => anchor.name === name).actual;
const blackAnchor = paletteAt("neutral black"), shadowAnchor = paletteAt("neutral shadow"), middleAnchor = paletteAt("clean neutral middle");
for (const rgb of [blackAnchor, shadowAnchor, middleAnchor]) assert(Math.max(...rgb) - Math.min(...rgb) <= 3, "Clean neutral palette anchors must remain free from an imposed pink, purple or yellow wash.");
assert(blackAnchor.every((ch) => ch <= 5) && luminance(shadowAnchor) >= 12 && luminance(shadowAnchor) <= 32, "Black clothing should stay deep with separable dark detail.");
assert(luminance(middleAnchor) >= 126 && luminance(middleAnchor) <= 148, "A neutral middle tone should stay recognizably neutral with restrained exposure.");
const mediumSkin = paletteAt("medium skin"), creamSkin = paletteAt("cream skin highlight");
assert(mediumSkin[0] > mediumSkin[1] && mediumSkin[1] > mediumSkin[2] && mediumSkin[1] >= 145 && mediumSkin[1] <= 165 && mediumSkin[0] - mediumSkin[2] >= 45 && mediumSkin[0] - mediumSkin[2] <= 85, "Medium skin should become gently brighter peach while retaining natural color separation.");
assert(creamSkin[0] > creamSkin[1] && creamSkin[1] > creamSkin[2] && creamSkin[0] >= 225 && creamSkin[1] >= 200 && creamSkin[1] <= 226 && creamSkin[2] >= 172 && creamSkin.every((ch) => ch < 255), "Cream skin highlights must stay bright and naturally colored with unclipped headroom.");
const roseWall = paletteAnchors.find((anchor) => anchor.name === "existing rose wall").actual;
assert(roseWall[0] > roseWall[2] && roseWall[2] > roseWall[1] + 5, "Preserve a scene's existing muted rose wall instead of replacing its hue.");
const navy = paletteAt("navy background");
assert(navy[2] > navy[1] + 18 && navy[1] > navy[0] + 8 && luminance(navy) >= 25 && luminance(navy) <= 58, "A real dark navy backdrop must retain blue hue, saturation and depth instead of turning gray or purple.");
const whiteAnchor = paletteAt("near-white");
assert(whiteAnchor.every((ch) => ch >= 225 && ch <= 248) && Math.max(...whiteAnchor) - Math.min(...whiteAnchor) <= 2, "White fabric must retain a clean neutral soft highlight instead of a warm cast or clipped plateau.");
results.push({ name: "Independent clean palette bounds and order-independent pointwise grading preserve skin, neutrals and real navy at every coordinate", passed: true, paletteAnchors });

let previousGray = null, maxGrayJump = 0;
for (let i = 0; i <= 1024; i++) {
  const rgb = [i / 1024, i / 1024, i / 1024];
  const result = gradeKoreanBeautyRGB(...rgb, 0, i / 1024);
  assert(result.every((ch) => Number.isFinite(ch) && ch >= 0 && ch <= 1), "Split tones and gamut compression must always produce valid channel values.");
  if (previousGray) for (let ch = 0; ch < 3; ch++) maxGrayJump = Math.max(maxGrayJump, Math.abs(result[ch] - previousGray[ch]) * 255);
  previousGray = result;
}
assert(maxGrayJump < 1, "Shadow/midtone/highlight transitions must remain continuous rather than introducing bands or hue jumps.");
const saturatedSkinInputs = [[250, 170, 110], [255, 200, 140], [255, 230, 180], [248, 238, 228]];
const saturatedSkin = saturatedSkinInputs.map((tone) => {
  const output = pointwiseColor(tone).map((value) => value * 255);
  assert(output.every((ch) => ch >= 0 && ch <= 255), "Saturated skin highlights must stay inside gamut.");
  assert(output[0] > output[1] && output[1] > output[2], "Gamut headroom should keep warm skin hue ordering instead of clipping it into pink or gray.");
  assert(output.filter((ch) => ch >= 254.999).length <= 1 && output[1] < 250, "Bright saturated skin must retain channel differences and avoid a white plateau.");
  return { input: tone, rgb: output };
});
results.push({ name: "Split-tone transitions remain continuous and saturated skin retains hue and highlight headroom", passed: true, maxGrayJump, saturatedSkin });

const skinRampInputs = [[88, 60, 46], [112, 78, 60], [136, 96, 78], [160, 116, 94], [184, 138, 112], [208, 160, 134], [224, 182, 158], [236, 206, 184], [242, 232, 222], [248, 238, 228]];
const skinRamp = skinRampInputs.map((tone) => {
  const photo = process(image(48, 32, () => [...tone, 255]));
  const rgb = [0, 1, 2].map((ch) => mean(photo, ch));
  return { input: tone, rgb, luma: luminance(rgb) };
});
for (let i = 1; i < skinRamp.length; i++) assert(skinRamp[i].luma - skinRamp[i - 1].luma > 2, "Distinct skin exposure steps should remain visibly separated after smoothing and grading.");
for (const tone of skinRamp) assert(tone.rgb.every((ch) => ch < 255), "Skin ramps must not clip any channel into a flat white plateau.");
assert(skinRamp.at(-1).luma - skinRamp.at(-3).luma > 8, "Bright skin steps must retain highlight separation and usable headroom.");
results.push({ name: "A broad skin exposure ramp retains distinct luminance steps and highlight headroom", passed: true, skinRamp });

// Compare against the exact same global color recipe at each source coordinate.
// A gain here therefore measures restored spatial detail, not extra exposure or
// contrast masquerading as sharpness. Neutral pixels have no skin mask.
const softenedLevels = [70, 70, 78, 97, 121, 158, 177, 185, 185];
const softenedSource = image(920, 64, (x) => {
  const level = x < 455 ? 70 : x > 463 ? 185 : softenedLevels[x - 455];
  return [level, level, level, 255];
});
const softenedToneOnly = gradingOnly(softenedSource), softenedResult = process(copy(softenedSource));
const lumaColumn = (photo, x) => luminance([0, 1, 2].map((ch) => mean(photo, ch, x, 16, 1, 32)));
const baselineSlope = lumaColumn(softenedToneOnly, 460) - lumaColumn(softenedToneOnly, 459);
const restoredSlope = lumaColumn(softenedResult, 460) - lumaColumn(softenedResult, 459);
assert(restoredSlope > baselineSlope + 2, `A mildly blurred feature must gain real local slope over its grading-only reference: ${baselineSlope} → ${restoredSlope}.`);
const edgeMidpoint = (lumaColumn(softenedToneOnly, 450) + lumaColumn(softenedToneOnly, 470)) / 2;
const firstCrossing = (photo) => Array.from({ length: 31 }, (_, i) => i + 445).find((x) => lumaColumn(photo, x) > edgeMidpoint);
assert.equal(firstCrossing(softenedResult), firstCrossing(softenedToneOnly), "Sharpening must leave the softened feature at its original coordinate.");
let maxSoftEdgeBoost = 0;
for (let x = 451; x <= 467; x++) maxSoftEdgeBoost = Math.max(maxSoftEdgeBoost, Math.abs(lumaColumn(softenedResult, x) - lumaColumn(softenedToneOnly, x)));
assert(maxSoftEdgeBoost <= 9, "Detail recovery must remain bounded instead of drawing heavy halos around softened features.");
assert(Math.abs(lumaColumn(softenedResult, 450) - lumaColumn(softenedToneOnly, 450)) <= 1 && Math.abs(lumaColumn(softenedResult, 470) - lumaColumn(softenedToneOnly, 470)) <= 1, "Flat areas around the feature must not gain an artificial outline.");
results.push({ name: "Softened feature gains real spatial detail over grading-only pixels without shifting or strong halos", passed: true, baselineSlope, restoredSlope, maxSoftEdgeBoost });

const hardSource = image(920, 48, (x) => { const value = x < 460 ? 70 : 185; return [value, value, value, 255]; });
const hardToneOnly = gradingOnly(hardSource), hardResult = process(copy(hardSource));
let hardStepHalo = 0;
for (let x = 455; x <= 464; x++) hardStepHalo = Math.max(hardStepHalo, Math.abs(lumaColumn(hardResult, x) - lumaColumn(hardToneOnly, x)));
assert(hardStepHalo <= 2.1, `Already sharp boundaries should receive at most a restrained one-to-two level outline: ${hardStepHalo}.`);
for (const tone of [[128, 128, 128], [188, 139, 117]]) {
  const flat = process(image(96, 64, () => [...tone, 255]));
  for (let ch = 0; ch < 3; ch++) assert.equal(new Set([...flat.data].filter((_, i) => i % 4 === ch)).size, 1, "Detail recovery must not invent texture in a completely flat patch.");
}
const tinyNoiseResults = [[128, 128, 128], [188, 139, 117]].map((tone) => {
  const source = image(96, 64, (x, y) => [...tone.map((value) => value + ((x * 7 + y * 13 + x * y) % 5 - 2)), 255]);
  const flatSource = image(96, 64, () => [...tone, 255]);
  const toneOnlyNoise = rmsDifference(gradingOnly(source), gradingOnly(flatSource));
  const enhancedNoise = rmsDifference(process(copy(source)), process(copy(flatSource)));
  assert(enhancedNoise <= toneOnlyNoise + 0.2, "Recovering feature detail must not amplify one-to-two level sensor fluctuations above the grading-only noise floor.");
  return { tone, toneOnlyNoise, enhancedNoise };
});
results.push({ name: "Already sharp edges keep tiny halos, flat patches remain flat and small sensor noise is not sharpened", passed: true, hardStepHalo, tinyNoiseResults });

// Simulate a dark eye/hair boundary against skin. No spatial warp or global blur
// may move the edge or spread dark pixels into the neighboring skin plateau.
const skin = [188, 139, 117], hair = [25, 22, 20];
const edge = process(image(128, 96, (x) => [...(x < 64 ? hair : skin), 255]));
const flatHair = process(image(128, 96, () => [...hair, 255]));
const flatSkin = process(image(128, 96, () => [...skin, 255]));
const column = (photo, x) => mean(photo, 1, x, 16, 1, 64);
const midpoint = (column(flatHair, 32) + column(flatSkin, 96)) / 2;
assert(column(edge, 63) < midpoint && column(edge, 64) > midpoint, "The eye/hair edge must remain at exactly its original pixel coordinate.");
assert(column(edge, 64) - column(edge, 63) > 100, "Selective smoothing must preserve strong facial feature separation.");
assert(Math.abs(column(edge, 64) - column(flatSkin, 96)) <= 8 && Math.abs(column(edge, 63) - column(flatHair, 32)) <= 8, "Protect strong feature boundaries from broad blur and sharpening halos.");
results.push({ name: "Dark feature edges stay sharp at the same coordinates without strong halos", passed: true });

// Exercise border handling and full supported capture size, not only neat tiles.
for (const [width, height] of [[1, 1], [1, 17], [19, 1], [3, 3], [79, 41]]) {
  const odd = image(width, height, (x, y) => [120 + x % 50, 85 + y % 50, 70, 127]);
  process(odd);
  assert.equal(odd.data.length, width * height * 4);
  for (let i = 3; i < odd.data.length; i += 4) assert.equal(odd.data[i], 127);
}
const capture = image(1380, 1035, (x, y) => [155 + x % 65, 110 + y % 65, 95, 255]);
const started = performance.now(); process(capture); const captureMs = performance.now() - started;
assert.equal(capture.data.length, 1380 * 1035 * 4);
results.push({ name: "Odd dimensions, borders and full-resolution capture process successfully", passed: true, captureMs: Math.round(captureMs) });

mkdirSync(".hallmark/test-results", { recursive: true });
const report = { passed: true, tests: results, limitations: ["Synthetic image fixtures verify processing behavior; subjective appearance and real camera lighting still need a physical device check."] };
writeFileSync(".hallmark/test-results/korean-beauty-results.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
