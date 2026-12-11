import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { browserModuleUrl } from "./helpers/browser-module.mjs";
const { selectMemes } = await import(browserModuleUrl("src/lib/meme-strip.ts"));
const manifest = JSON.parse(readFileSync("src/generated/memes.json", "utf8"));
const optimization = JSON.parse(readFileSync(".hallmark/test-results/memes/optimization.json", "utf8"));
const hash = (data) => createHash("sha256").update(data).digest("hex");
assert(manifest.length >= 4);
assert.equal(new Set(manifest.map((meme) => meme.id)).size, manifest.length);
const before = JSON.stringify(manifest);
for (let run = 0; run < 100; run++) {
  const picked = selectMemes(manifest);
  assert.equal(picked.length, 4); assert.equal(new Set(picked.map((entry) => entry.id)).size, 4);
  assert(picked.every((entry) => manifest.some((source) => source.id === entry.id)));
}
assert.equal(JSON.stringify(manifest), before, "Selecting must not reorder shared manifest metadata.");
assert.throws(() => selectMemes([]), /ít nhất 4/);
assert.throws(() => selectMemes(manifest.slice(0, 3)), /ít nhất 4/);
assert.throws(() => selectMemes([manifest[0], manifest[0], manifest[1], manifest[2]]), /ít nhất 4/);
for (const entry of optimization.entries) {
  const source = readFileSync(`public/memes/${entry.source}`);
  assert.equal(hash(source), entry.sourceSha256, "Every original must remain byte-identical.");
  const image = await sharp(`public/memes/optimized/${entry.output}`).metadata();
  assert.equal(image.format, "webp"); assert.equal(image.width, entry.width); assert.equal(image.height, entry.height);
  assert([85, 88].includes(entry.quality));
  assert(entry.width <= entry.sourceWidth && entry.height <= entry.sourceHeight, "Do not upscale low-resolution originals.");
  assert(Math.abs(entry.width / entry.height - entry.sourceWidth / entry.sourceHeight) < 0.005, "Preserve the source aspect, including memes with text.");
  assert.equal(entry.width, entry.sourceWidth); assert.equal(entry.height, entry.sourceHeight, "The supplied small memes need no resizing.");
  assert(manifest.some((meme) => meme.id === entry.output.slice(0, 64)));
}
assert.equal(readdirSync("public/memes/optimized").length, manifest.length, "Only current generated image hashes should remain.");
console.log(JSON.stringify({ passed: true, tests: ["100 random sessions contain four unique real memes", "selection does not mutate metadata", "empty/short/duplicate libraries fail safely", "all originals SHA-256 unchanged", "WebP quality 85–88, no crop/distortion/upscale", "manifest matches all optimized files"], sourceCount: optimization.sourceCount, sourceBytes: optimization.sourceBytes, outputBytes: optimization.outputBytes }, null, 2));
