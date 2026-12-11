import type { PhotoFilterId } from "./photo-processing";

type ProcessedPhoto = Blob | ImageData;
type Pending = { resolve: (photo: ProcessedPhoto | null) => void; timer: ReturnType<typeof setTimeout> };
let worker: Worker | null = null;
let unavailable = false;
let sequence = 0;
const pending = new Map<number, Pending>();

function stopWorker() {
  worker?.terminate(); worker = null; unavailable = true;
  for (const entry of pending.values()) { clearTimeout(entry.timer); entry.resolve(null); }
  pending.clear();
}

/** Transfer raw pixels off the UI thread. The caller retains its frozen source canvas for fallback. */
export function processPhotoInWorker(image: ImageData, preset: PhotoFilterId, seed: number): Promise<ProcessedPhoto | null> {
  if (unavailable || typeof Worker === "undefined") return Promise.resolve(null);
  try {
    if (!worker) {
      worker = new Worker(new URL("./photo-processing.worker.ts", import.meta.url));
      worker.onmessage = (event: MessageEvent<{ id: number; blob?: Blob; pixels?: ArrayBuffer; width: number; height: number }>) => {
        const entry = pending.get(event.data.id);
        if (!entry) return;
        clearTimeout(entry.timer); pending.delete(event.data.id);
        const result = event.data;
        entry.resolve(result.blob instanceof Blob ? result.blob : result.pixels
          ? new ImageData(new Uint8ClampedArray(result.pixels), result.width, result.height) : null);
      };
      worker.onerror = (event) => { event.preventDefault(); stopWorker(); };
      worker.onmessageerror = stopWorker;
    }
    const id = ++sequence;
    return new Promise((resolve) => {
      pending.set(id, { resolve, timer: setTimeout(stopWorker, 30000) });
      try {
        worker!.postMessage({ id, pixels: image.data.buffer, width: image.width, height: image.height, preset, seed }, [image.data.buffer]);
      } catch { stopWorker(); }
    });
  } catch { stopWorker(); return Promise.resolve(null); }
}
