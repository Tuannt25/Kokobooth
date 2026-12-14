import { zipSync } from "fflate";
import { exportStrip, type CapturedPhoto } from "./frame";
import { DEFAULT_FRAME_ID, type FrameId } from "./frame-style";

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const PNG_END = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

function capturedPngBytes(photo: CapturedPhoto): Uint8Array {
  const invalidPhoto = () => new Error("Có ảnh chưa đọc được. Hãy thử chụp lại ảnh đó.");
  const match = typeof photo?.dataUrl === "string"
    ? /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo.dataUrl)
    : null;
  if (!match || match[1].length % 4 !== 0) throw invalidPhoto();

  let decoded: string;
  try {
    decoded = atob(match[1]);
  } catch {
    throw invalidPhoto();
  }
  const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (
    bytes.length < 45
    || PNG_SIGNATURE.some((value, index) => bytes[index] !== value)
    || view.getUint32(8) !== 13
    || view.getUint32(12) !== 0x49484452 // IHDR
    || view.getUint32(16) === 0
    || view.getUint32(20) === 0
    || PNG_END.some((value, index) => bytes[bytes.length - PNG_END.length + index] !== value)
  ) throw invalidPhoto();
  return bytes;
}

/** Keep captured PNG bytes intact; the existing exporter creates the framed PNG. */
export async function exportPhotoBundle(photos: CapturedPhoto[], frameId: FrameId = DEFAULT_FRAME_ID, preparedStrip?: Blob): Promise<Blob> {
  if (photos.length !== 4) throw new Error("Cần giữ đủ bốn ảnh để tải trọn bộ.");

  // Only local capture data is accepted. No network request or image re-encoding.
  const individualPhotos = photos.map(capturedPngBytes);
  const strip = preparedStrip ?? await exportStrip(photos, frameId);
  const files: Record<string, Uint8Array> = {
    "kokobooth-strip.png": new Uint8Array(await strip.arrayBuffer()),
  };
  individualPhotos.forEach((bytes, index) => {
    files[`kokobooth-photo-${String(index + 1).padStart(2, "0")}.png`] = bytes;
  });

  // PNG is already compressed: storing it avoids extra CPU work and quality loss.
  const archive = zipSync(files, { level: 0 });
  return new Blob([archive], { type: "application/zip" });
}
