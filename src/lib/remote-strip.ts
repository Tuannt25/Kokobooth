import { EXPORT_SCALE, exportSvgToPng, getStripLayout, PHOTO_HEIGHT, PHOTO_WIDTH, type CapturedPhoto } from "./frame";
import { DEFAULT_FRAME_ID, type FrameId } from "./frame-style";
import { createMemeStripSvg, type LoadedMeme, type MemeComposite } from "./meme-strip";

/** Reuse the existing two-column artwork; both columns here contain camera photos.
 * The adapter never calls meme selection/loading and never runs a photo filter.
 */
export function createRemoteStripSvg(left: readonly CapturedPhoto[], right: readonly CapturedPhoto[], resolved = false, scale = 1, frameId: FrameId = DEFAULT_FRAME_ID): string {
  const rightCells: LoadedMeme[] = right.map((photo, index) => ({
    id: `friend-${index}`, src: photo.dataUrl, dataUrl: photo.dataUrl,
    width: PHOTO_WIDTH, height: PHOTO_HEIGHT, bytes: 0,
  }));
  return createMemeStripSvg(left, rightCells, resolved, scale, frameId)
    .replaceAll('preserveAspectRatio="none"', 'preserveAspectRatio="xMidYMid slice"')
    .replaceAll("Dải ảnh Chụp cùng Meme", "Dải ảnh chụp cùng bạn từ xa");
}

export async function composeRemoteStrip(left: readonly CapturedPhoto[], right: readonly CapturedPhoto[], frameId: FrameId = DEFAULT_FRAME_ID, signal?: AbortSignal): Promise<MemeComposite> {
  if (left.length !== 4 || right.length !== 4) throw new Error("Cần đủ bốn ảnh của mỗi người để lưu hoặc in.");
  if (![...left, ...right].every((photo) => photo.dataUrl.startsWith("data:image/png;base64,"))) throw new Error("Cần tải đủ tám ảnh trước khi ghép khung.");
  if (signal?.aborted) throw new DOMException("Đã dừng ghép ảnh.", "AbortError");
  await document.fonts.ready;
  const layout = getStripLayout(frameId, true);
  const width = layout.width * EXPORT_SCALE, height = layout.height * EXPORT_SCALE;
  const blob = await exportSvgToPng(createRemoteStripSvg(left, right, true, EXPORT_SCALE, frameId), width, height, signal);
  if (signal?.aborted) throw new DOMException("Đã dừng ghép ảnh.", "AbortError");
  return { blob, url: URL.createObjectURL(blob), width, height, frameId };
}
