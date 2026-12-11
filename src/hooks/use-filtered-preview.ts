"use client";

import { useEffect, type RefObject } from "react";
import { createPhotoPreviewRenderer } from "@/lib/photo-preview";
import { type PhotoFilterId } from "@/lib/photo-processing";

export function useFilteredPreview(
  videoRef: RefObject<HTMLVideoElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  enabled: boolean,
  preset: PhotoFilterId,
) {
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!enabled || !video || !canvas) return;
    canvas.dataset.ready = "false";
    const renderer = createPhotoPreviewRenderer(canvas, preset);
    canvas.dataset.renderer = renderer ? "webgl" : "native";
    // Native video stays smooth even when GPU filtering is unavailable.
    if (!renderer) return;
    let disposed = false;
    let request = 0;
    let renderedFrames = 0;
    let lastMediaTime = -1;
    let quality = 1;
    let windowStart = 0, previousPresented = 0, missedFrames = 0, samples = 0, workMs = 0, stableMs = 0;
    const videoFrames = typeof video.requestVideoFrameCallback === "function";
    canvas.dataset.frames = "0";
    const schedule = () => videoFrames ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    const draw = (now: number, metadata?: VideoFrameCallbackMetadata) => {
      if (disposed) return;
      // Register first so uploading/drawing this frame cannot delay the next subscription.
      request = schedule();
      if (document.hidden) {
        windowStart = previousPresented = missedFrames = samples = workMs = stableMs = 0;
        return;
      }
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && (videoFrames || video.currentTime !== lastMediaTime)) {
        lastMediaTime = metadata?.mediaTime ?? video.currentTime;
        const started = performance.now();
        if (renderer.render(video)) {
          if (canvas.dataset.ready !== "true") canvas.dataset.ready = "true";
          canvas.dataset.frames = String(++renderedFrames);
        } else canvas.dataset.ready = "false";
        if (renderer.setQuality) {
          if (!windowStart) windowStart = now;
          if (metadata && previousPresented) missedFrames += Math.max(0, metadata.presentedFrames - previousPresented - 1);
          previousPresented = metadata?.presentedFrames ?? 0;
          samples++; workMs += performance.now() - started;
          const elapsed = now - windowStart;
          if (elapsed >= 1200 && samples >= 8) {
            const overloaded = missedFrames > Math.max(2, samples * .15) || workMs / samples > 10;
            stableMs = overloaded ? 0 : stableMs + elapsed;
            if (overloaded) quality = Math.max(.6, quality - .2);
            else if (stableMs >= 10000) { quality = Math.min(1, quality + .2); stableMs = 0; }
            renderer.setQuality(quality);
            windowStart = now; missedFrames = samples = workMs = 0;
          }
        }
      }
    };
    request = schedule();
    return () => {
      disposed = true;
      if (videoFrames) video.cancelVideoFrameCallback(request);
      else cancelAnimationFrame(request);
      canvas.dataset.ready = "false";
      renderer.destroy();
    };
  }, [canvasRef, enabled, preset, videoRef]);
}
