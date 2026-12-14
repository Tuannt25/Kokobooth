import { bulb, EXPORT_SCALE, exportSvgToPng, framePalette, getStripLayout, PHOTO_HEIGHT, PHOTO_WIDTH, PHOTO_Y, STRIP_HEIGHT, type CapturedPhoto } from "./frame";
import { DEFAULT_FRAME_ID, renderFrameBackground, type FrameId } from "./frame-style";

export type MemeEntry = { id: string; src: string; width: number; height: number; bytes: number };
export type LoadedMeme = MemeEntry & { dataUrl: string };
export type MemeComposite = { blob: Blob; url: string; width: number; height: number; frameId: FrameId };
export const MEME_STRIP_WIDTH = 2160;
export const MEME_EXPORT_WIDTH = MEME_STRIP_WIDTH * EXPORT_SCALE;
export const MEME_EXPORT_HEIGHT = STRIP_HEIGHT * EXPORT_SCALE;

/** Called only by explicit session actions, never by render, download or print. */
export function selectMemes(library: readonly MemeEntry[], random = Math.random): MemeEntry[] {
  const unique = [...new Map(library.map((meme) => [meme.id, meme])).values()];
  if (unique.length < 4) throw new Error("Cần ít nhất 4 meme khác nhau. Bạn vẫn có thể chụp thường.");
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, 4);
}

export async function loadMemes(selected: readonly MemeEntry[], signal: AbortSignal): Promise<LoadedMeme[]> {
  if (selected.length !== 4) throw new Error("Chưa chọn đủ bốn meme cho lượt này.");
  return Promise.all(selected.map(async (meme) => {
    const response = await fetch(meme.src, { signal, cache: "force-cache" });
    if (!response.ok) throw new Error("Có meme chưa tải được. Bấm thử lại; bộ meme và ảnh đã chụp được giữ nguyên.");
    const blob = await response.blob();
    if (blob.type !== "image/webp") throw new Error("Ảnh meme không đúng định dạng WebP.");
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Chưa đọc được ảnh meme."));
      reader.readAsDataURL(blob);
    });
    const image = new Image(); image.src = dataUrl;
    await image.decode();
    if (signal.aborted) throw new DOMException("Lượt meme đã dừng", "AbortError");
    return { ...meme, dataUrl };
  }));
}

const escape = (value: string) => value.replace(/[<>&"']/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character]!);

/** Same palette, slot size, four row positions, bulbs and PNG exporter as normal. */
export function createMemeStripSvg(photos: readonly CapturedPhoto[], memes: readonly LoadedMeme[], resolved = false, scale = 1, frameId: FrameId = DEFAULT_FRAME_ID): string {
  const palette = framePalette(resolved);
  if (frameId !== DEFAULT_FRAME_ID) {
    const layout = getStripLayout(frameId, true);
    const slots = layout.photoY.map((y, index) => {
      const photo = photos[index], meme = memes[index];
      return `<g data-row="${index + 1}"><rect x="${layout.photoX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" fill="#12110f"/><rect x="${layout.memeX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" fill="#12110f"/>`
        + (photo ? `<image href="${escape(photo.dataUrl)}" x="${layout.photoX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>` : "")
        + (meme ? `<image href="${escape(meme.dataUrl)}" x="${layout.memeX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="none"/>` : "") + "</g>";
    }).join("");
    const photoSlots = layout.photoY.flatMap((y) => [layout.photoX, layout.memeX].map((x) => ({ x, y, width: PHOTO_WIDTH, height: PHOTO_HEIGHT })));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width * scale}" height="${layout.height * scale}" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="Dải ảnh Chụp cùng Meme, 2 cột 4 hàng">${renderFrameBackground(frameId, layout.width, layout.height, photoSlots)}${slots}</svg>`;
  }
  const slots = PHOTO_Y.map((y, index) => {
    const photo = photos[index], meme = memes[index];
    return `<g data-row="${index + 1}"><rect x="140" y="${y}" width="920" height="690" fill="${palette.empty}"/><rect x="1100" y="${y}" width="920" height="690" fill="${palette.paper}"/>`
      + (photo ? `<image href="${escape(photo.dataUrl)}" x="140" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>` : `<text x="600" y="${y + 370}" text-anchor="middle" font-size="70" fill="${palette.ink}" opacity=".4">0${index + 1}</text>`)
      + (meme ? `<image href="${escape(meme.dataUrl)}" x="1100" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="none"/>` : "") + "</g>";
  }).join("");
  const lights = [240, 600, 1080, 1560, 1920].map((x, i) => bulb(x, 50, i % 2 ? -12 : 16, i % 2 ? palette.bulbRed : palette.warm, palette)
    + bulb(x, 3510, i % 2 ? 170 : 193, i % 2 ? palette.green : palette.warm, palette)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${MEME_STRIP_WIDTH * scale}" height="${STRIP_HEIGHT * scale}" viewBox="0 0 2160 3600" style="font-family:${escape(palette.font)}" role="img" aria-label="Dải ảnh Chụp cùng Meme, 2 cột 4 hàng">
    <defs><filter id="light-glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="12"/></filter></defs>
    <rect width="2160" height="3600" fill="${palette.paper}"/>
    <rect x="24" y="24" width="2112" height="3552" rx="4" fill="none" stroke="${palette.red}" stroke-width="8"/>
    <path d="M100 62Q1080 100 2060 62M100 3538Q1080 3500 2060 3538" fill="none" stroke="${palette.wire}" stroke-width="7"/>
    ${lights}
    ${slots}<text x="1080" y="3330" text-anchor="middle" fill="${palette.red}" font-size="83">Merry Christmas</text>
    <text x="1080" y="3402" text-anchor="middle" fill="${palette.ink}" font-size="36">a little moment, a little magic</text></svg>`;
}

export async function composeMemeStrip(photos: readonly CapturedPhoto[], memes: readonly LoadedMeme[], frameId: FrameId = DEFAULT_FRAME_ID, signal?: AbortSignal): Promise<MemeComposite> {
  if (photos.length !== 4 || memes.length !== 4) throw new Error("Cần đủ 4 ảnh đã giữ và 4 meme đã tải.");
  await document.fonts.ready;
  const layout = getStripLayout(frameId, true);
  const width = layout.width * EXPORT_SCALE, height = layout.height * EXPORT_SCALE;
  const blob = await exportSvgToPng(createMemeStripSvg(photos, memes, true, EXPORT_SCALE, frameId), width, height, signal);
  return { blob, url: URL.createObjectURL(blob), width, height, frameId };
}
