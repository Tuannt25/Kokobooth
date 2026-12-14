import { applyPhotoFilter, DEFAULT_PHOTO_FILTER, getCaptureGeometry, type PhotoFilterId } from "./photo-processing";
import { DEFAULT_FRAME_ID, renderFrameBackground, type FrameId } from "./frame-style";
import { processPhotoInWorker } from "./photo-worker";
import { rasterizeStrip } from "./strip-raster";
import { usesMobilePhotoExport } from "./photo-device";

export const STRIP_WIDTH = 1200;
export const STRIP_HEIGHT = 3600;
export const EXPORT_SCALE = 1.5;
export const EXPORT_WIDTH = STRIP_WIDTH * EXPORT_SCALE;
export const EXPORT_HEIGHT = STRIP_HEIGHT * EXPORT_SCALE;
export const PHOTO_WIDTH = 920;
export const PHOTO_HEIGHT = 690;
export const PHOTO_Y = [240, 960, 1680, 2400] as const;

/** Frames 2/3 trim paper only; photo dimensions, row gaps and export scale stay fixed. */
export function getStripLayout(frameId: FrameId, meme = false) {
  if (frameId === DEFAULT_FRAME_ID) {
    return { width: meme ? 2160 : STRIP_WIDTH, height: STRIP_HEIGHT, photoX: 140, memeX: 1100, photoY: PHOTO_Y };
  }
  return { width: meme ? 2000 : 1040, height: 3050, photoX: 60, memeX: 1020, photoY: PHOTO_Y.map((y) => y - 180) };
}

export type CapturedPhoto = { dataUrl: string; capturedAt: number };

const paletteTokens = {
  paper: "--color-frame-paper",
  red: "--color-frame-red",
  wire: "--color-frame-wire",
  warm: "--color-bulb-warm",
  green: "--color-bulb-green",
  bulbRed: "--color-bulb-red",
  core: "--color-bulb-core",
  empty: "--color-frame-empty",
  ink: "--color-frame-ink",
  font: "--font-strip",
} as const;

type Palette = Record<keyof typeof paletteTokens, string>;

const escapeXml = (value: string) => value.replace(/[<>&"']/g, (character) => ({
  "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
})[character]!);

export function framePalette(resolved = false): Palette {
  const styles = resolved ? getComputedStyle(document.documentElement) : null;
  return Object.fromEntries(Object.entries(paletteTokens).map(([key, token]) => [
    key, styles ? styles.getPropertyValue(token).trim() : `var(${token})`,
  ])) as Palette;
}

export function bulb(x: number, y: number, angle: number, color: string, palette: Palette) {
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><ellipse cy="14" rx="27" ry="33" fill="${color}" opacity=".32" filter="url(#light-glow)"/><path d="M-6 0h12v8H-6z" fill="${palette.wire}"/><ellipse cy="24" rx="12" ry="18" fill="${color}"/><ellipse cx="-3" cy="20" rx="4" ry="9" fill="${palette.core}" opacity=".8"/></g>`;
}

export function createStripSvg(photos: CapturedPhoto[], palette = framePalette(), outputScale = 1, frameId: FrameId = DEFAULT_FRAME_ID): string {
  if (frameId !== DEFAULT_FRAME_ID) {
    const layout = getStripLayout(frameId);
    const slots = layout.photoY.map((y, index) => {
      const image = photos[index];
      return `<g><rect x="${layout.photoX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" fill="#12110f"/>${image
        ? `<image href="${escapeXml(image.dataUrl)}" x="${layout.photoX}" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>`
        : ""}</g>`;
    }).join("");
    const photoSlots = layout.photoY.map((y) => ({ x: layout.photoX, y, width: PHOTO_WIDTH, height: PHOTO_HEIGHT }));
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${layout.width * outputScale}" height="${layout.height * outputScale}" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="Dải ảnh, đã chụp ${photos.length} trên 4 ảnh">${renderFrameBackground(frameId, layout.width, layout.height, photoSlots)}${slots}</svg>`;
  }
  const colors = [palette.warm, palette.bulbRed, palette.warm, palette.green];
  const bulbs = Array.from({ length: 11 }, (_, index) => {
    const y = 220 + index * 290;
    return bulb(67 + (index % 2) * 12, y, -48 + (index % 3) * 20, colors[index % 4], palette)
      + bulb(1125 + (index % 2) * 10, y + 100, 38 - (index % 3) * 18, colors[(index + 2) % 4], palette);
  }).join("") + [160, 360, 600, 840, 1040].map((x, index) =>
    bulb(x, 65, index % 2 ? -12 : 16, colors[index % 4], palette)
    + bulb(x, 3510, index % 2 ? 170 : 193, colors[(index + 1) % 4], palette),
  ).join("");

  const slots = PHOTO_Y.map((y, index) => {
    const image = photos[index];
    return `<g><rect x="140" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" fill="${palette.empty}"/>${image
      ? `<image href="${escapeXml(image.dataUrl)}" x="140" y="${y}" width="${PHOTO_WIDTH}" height="${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>`
      : `<text x="600" y="${y + PHOTO_HEIGHT / 2 + 35}" text-anchor="middle" font-size="100" fill="${palette.ink}" opacity=".33">0${index + 1}</text>`}</g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${STRIP_WIDTH * outputScale}" height="${STRIP_HEIGHT * outputScale}" viewBox="0 0 1200 3600" role="img" aria-label="Dải ảnh Giáng sinh, đã chụp ${photos.length} trên 4 ảnh" style="font-family:${escapeXml(palette.font)}">
    <defs><filter id="light-glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="12"/></filter></defs>
    <rect width="1200" height="3600" rx="4" fill="${palette.paper}"/>
    <rect x="24" y="24" width="1152" height="3552" rx="4" fill="none" stroke="${palette.red}" stroke-width="8"/>
    <path d="M140 140H1060M140 3440H1060" stroke="${palette.red}" stroke-width="3" opacity=".5"/>
    ${slots}
    <path d="M100 70C220 28 330 112 460 65S690 108 830 68S1040 44 1125 105C1182 230 1090 360 1135 530S1094 790 1138 975S1100 1270 1137 1450S1100 1735 1135 1940S1098 2230 1138 2440S1095 2725 1138 2930S1098 3260 1128 3480C1000 3560 855 3480 700 3530S430 3480 270 3530S40 3510 70 3350C110 3210 24 3060 70 2890S28 2600 72 2430S30 2140 72 1965S30 1680 72 1480S28 1200 72 1000S28 740 74 540S30 250 100 70" fill="none" stroke="${palette.wire}" stroke-width="7" stroke-linecap="round"/>
    ${bulbs}
    <g transform="translate(600 146)"><path d="M-130 0H130M-80 0l-36-29m50 29-30 26m44-26-24-32m40 32-15 28m61-28 20-30m-4 30 33 27m-15-27 35-25" fill="none" stroke="${palette.wire}" stroke-width="10" stroke-linecap="round"/><path d="M0 0C-70-66-105 5-18 15C-94 70-82 83-2 32M0 0C70-66 105 5 18 15C94 70 82 83 2 32" fill="${palette.red}"/><circle cy="13" r="17" fill="${palette.red}"/></g>
    <g transform="translate(600 3215)"><path d="M0-45l12 28 30 3-23 20 7 31L0 20l-26 17 7-31-23-20 30-3z" fill="${palette.warm}"/></g>
    <text x="600" y="3330" text-anchor="middle" fill="${palette.red}" font-size="83">Merry Christmas</text>
    <text x="600" y="3402" text-anchor="middle" fill="${palette.ink}" font-size="36">a little moment, a little magic</text>
    <g transform="translate(1040 3314)"><path d="M0-105-45-30h20l-45 65h24l-44 60H90L46 35h24L25-30h20z" fill="${palette.wire}"/><path d="M-10 95h20v25h-20z" fill="${palette.red}"/><circle cx="-14" cy="8" r="8" fill="${palette.bulbRed}"/><circle cx="27" cy="44" r="8" fill="${palette.warm}"/></g>
  </svg>`;
}

export async function captureVideoFrame(video: HTMLVideoElement, mirrored: boolean, preset: PhotoFilterId = DEFAULT_PHOTO_FILTER): Promise<CapturedPhoto> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
    throw new Error("Camera chưa có hình. Hãy kết nối lại rồi thử tiếp.");
  }
  const geometry = preset === "koreanSoftBeauty"
    ? getCaptureGeometry(video.videoWidth, video.videoHeight, video.videoHeight * PHOTO_WIDTH / PHOTO_HEIGHT, video.videoHeight)
    : getCaptureGeometry(video.videoWidth, video.videoHeight, PHOTO_WIDTH * EXPORT_SCALE, PHOTO_HEIGHT * EXPORT_SCALE);
  const canvas = document.createElement("canvas");
  canvas.width = geometry.width;
  canvas.height = geometry.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Trình duyệt chưa thể xử lý ảnh. Hãy thử tải lại trang.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (mirrored) { context.translate(canvas.width, 0); context.scale(-1, 1); }
  context.drawImage(video, geometry.sourceX, geometry.sourceY, geometry.sourceWidth, geometry.sourceHeight, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const capturedAt = Date.now();
  // Mobile monochrome must not block the camera/countdown while filtering.
  // Desktop monochrome keeps its existing path; all recipes and pixels stay identical.
  const processed = preset === "koreanSoftBeauty" || usesMobilePhotoExport()
    ? await processPhotoInWorker(image, preset, capturedAt) : null;
  let blob = processed instanceof Blob ? processed : null;
  if (!blob) {
    // Worker transfer detaches the buffer; the canvas still holds the exact shutter-time pixels.
    const pixels = processed instanceof ImageData ? processed : image.data.byteLength ? image : context.getImageData(0, 0, canvas.width, canvas.height);
    if (!(processed instanceof ImageData)) applyPhotoFilter(pixels, preset, { seed: capturedAt, filmGrain: true });
    context.putImageData(pixels, 0, 0);
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Chưa ghi được ảnh. Hãy thử chụp lại.")), "image/png"));
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Chưa đọc được ảnh. Hãy thử chụp lại."));
    reader.readAsDataURL(blob);
  });
  return { dataUrl, capturedAt };
}

export async function exportStrip(photos: CapturedPhoto[], frameId: FrameId = DEFAULT_FRAME_ID, signal?: AbortSignal): Promise<Blob> {
  if (photos.length !== 4) throw new Error("Cần đủ bốn ảnh để tạo dải ảnh.");
  await document.fonts.ready;
  const layout = getStripLayout(frameId);
  return exportSvgToPng(createStripSvg(photos, framePalette(true), EXPORT_SCALE, frameId), layout.width * EXPORT_SCALE, layout.height * EXPORT_SCALE, signal);
}

/** Shared rasterizer. Frames supply embedded local images, never remote URLs. */
export async function exportSvgToPng(svg: string, width: number, height: number, signal?: AbortSignal): Promise<Blob> {
  if (usesMobilePhotoExport()) return rasterizeStrip(svg, width, height, signal);

  // Keep the original desktop SVG → Canvas → PNG path unchanged.
  const source = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Chưa tạo được file ảnh. Bạn hãy thử tải lại ảnh.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Chưa tạo được PNG. Hãy thử lại.")), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
