import { applyPhotoFilter, type PhotoFilterId } from "./photo-processing";

type CaptureRequest = { id: number; pixels: ArrayBuffer; width: number; height: number; preset: PhotoFilterId; seed: number };

self.onmessage = async (event: MessageEvent<CaptureRequest>) => {
  const { id, pixels, width, height, preset, seed } = event.data;
  try {
    const image = new ImageData(new Uint8ClampedArray(pixels), width, height);
    applyPhotoFilter(image, preset, { seed, filmGrain: true });
    try {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Offscreen capture unavailable");
      context.putImageData(image, 0, 0);
      const blob = await canvas.convertToBlob({ type: "image/png" });
      self.postMessage({ id, blob });
    } catch {
      // Older browsers can still filter in the worker; only PNG encoding returns to the UI.
      self.postMessage({ id, pixels: image.data.buffer, width, height }, { transfer: [image.data.buffer] });
    }
  } catch {
    // The main-thread fallback uses the original frozen canvas, never a later camera frame.
    self.postMessage({ id });
  }
};
