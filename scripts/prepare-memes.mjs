import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "public/memes");
const outputDir = path.join(sourceDir, "optimized");
const generatedDir = path.join(root, "src/generated");
const reportDir = path.join(root, ".hallmark/test-results/memes");
const extensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const files = (await readdir(sourceDir, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase()))
  .map((entry) => entry.name).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
await Promise.all([outputDir, generatedDir, reportDir].map((dir) => mkdir(dir, { recursive: true })));
const entries = [], report = [], seen = new Set();
for (const filename of files) {
  const original = await readFile(path.join(sourceDir, filename));
  const sourceHash = hash(original);
  const metadata = await sharp(original, { failOn: "error" }).metadata();
  if (!metadata.width || !metadata.height || (metadata.pages || 1) > 1) throw new Error(`Ảnh không hợp lệ hoặc có animation: ${filename}`);
  // Decode the entire source, not just its header, before accepting the file.
  await sharp(original, { failOn: "error" }).stats();
  const encode = (quality) => sharp(original, { failOn: "error" }).autoOrient()
    .resize({ width: 1380, height: 1035, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").webp({ quality, effort: 5, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });
  let quality = 88;
  let { data, info } = await encode(quality);
  if (data.length > original.length || data.length > 300 * 1024) {
    const smaller = await encode(85);
    if (smaller.data.length < data.length) { ({ data, info } = smaller); quality = 85; }
  }
  const contentHash = hash(data);
  const outputName = `${contentHash}.webp`;
  await writeFile(path.join(outputDir, outputName), data);
  // Verify the exact written output and leave original files untouched.
  await sharp(await readFile(path.join(outputDir, outputName)), { failOn: "error" }).stats();
  if (hash(await readFile(path.join(sourceDir, filename))) !== sourceHash) throw new Error(`Ảnh gốc đã thay đổi: ${filename}`);
  const item = { source: filename, sourceSha256: sourceHash, sourceWidth: metadata.width, sourceHeight: metadata.height,
    sourceBytes: original.length, output: outputName, width: info.width, height: info.height, bytes: info.size,
    quality, originalUnchanged: true, duplicate: seen.has(contentHash) };
  report.push(item);
  if (!seen.has(contentHash)) entries.push({ id: contentHash, src: `/memes/optimized/${outputName}`, width: info.width, height: info.height, bytes: info.size });
  seen.add(contentHash);
}
// Deterministic metadata only: the browser never imports original image bytes.
await writeFile(path.join(generatedDir, "memes.json"), `${JSON.stringify(entries, null, 2)}\n`);
// Remove only obsolete generated WebP files inside the resolved output folder.
for (const name of await readdir(outputDir)) {
  if (!/^[a-f0-9]{64}\.webp$/.test(name) || seen.has(name.slice(0, 64))) continue;
  const target = path.resolve(outputDir, name);
  if (!target.startsWith(`${path.resolve(outputDir)}${path.sep}`)) throw new Error("Đường dẫn tối ưu không hợp lệ.");
  await rm(target);
}
await writeFile(path.join(reportDir, "optimization.json"), JSON.stringify({ entries: report, sourceCount: files.length, uniqueCount: entries.length,
  sourceBytes: report.reduce((n, entry) => n + entry.sourceBytes, 0), outputBytes: entries.reduce((n, entry) => n + entry.bytes, 0) }, null, 2));
console.table(report.map(({ source, sourceWidth, sourceHeight, width, height, sourceBytes, bytes }) => ({ source,
  input: `${sourceWidth}×${sourceHeight}`, output: `${width}×${height}`, sourceKB: +(sourceBytes / 1024).toFixed(1), webpKB: +(bytes / 1024).toFixed(1) })));
console.log(`Meme manifest: ${entries.length} ảnh riêng biệt; ${files.length} ảnh gốc được giữ nguyên.`);
