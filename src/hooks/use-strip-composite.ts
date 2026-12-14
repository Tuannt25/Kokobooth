"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { exportStrip, EXPORT_SCALE, getStripLayout, type CapturedPhoto } from "@/lib/frame";
import { DEFAULT_FRAME_ID, type FrameId } from "@/lib/frame-style";

type StripComposite = { blob: Blob; url: string; width: number; height: number };

/** The completed preview and download share one fully rasterized local PNG. */
export function useStripComposite(photos: readonly CapturedPhoto[], enabled: boolean, frameId: FrameId = DEFAULT_FRAME_ID) {
  const [retryCount, setRetryCount] = useState(0);
  // Identity, rather than just frameId, also distinguishes rapid A → B → A.
  const request = useMemo(() => ({ photos, frameId, retryCount, enabled }), [photos, frameId, retryCount, enabled]);
  const [rendered, setRendered] = useState<{ request: typeof request; value: StripComposite } | null>(null);
  const [failure, setFailure] = useState<{ request: typeof request; message: string } | null>(null);
  const readyToCompose = enabled && photos.length === 4;
  const composite = readyToCompose && rendered?.request === request ? rendered.value : null;
  const error = readyToCompose && failure?.request === request ? failure.message : "";

  useEffect(() => {
    if (!readyToCompose) return;
    const controller = new AbortController();
    let cancelled = false;
    let resultUrl: string | null = null;
    void exportStrip([...request.photos], request.frameId, controller.signal).then((blob) => {
      if (cancelled) return;
      const layout = getStripLayout(request.frameId);
      resultUrl = URL.createObjectURL(blob);
      setRendered({ request, value: {
        blob,
        url: resultUrl,
        width: layout.width * EXPORT_SCALE,
        height: layout.height * EXPORT_SCALE,
      } });
    }).catch(() => {
      if (!cancelled) setFailure({ request, message: "Chưa ghép được dải ảnh. Bốn ảnh vẫn được giữ; hãy thử lại." });
    });
    return () => {
      cancelled = true;
      controller.abort();
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [readyToCompose, request]);

  const retry = useCallback(() => setRetryCount((count) => count + 1), []);
  return { composite, error, retry, composing: readyToCompose && !composite && !error };
}
