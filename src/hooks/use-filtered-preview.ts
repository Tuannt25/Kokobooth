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
    const videoFrames = typeof video.requestVideoFrameCallback === "function";
    canvas.dataset.frames = "0";
    const draw = () => {
      if (disposed) return;
      if (!document.hidden && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastMediaTime) {
        lastMediaTime = video.currentTime;
        if (renderer.render(video)) {
          canvas.dataset.ready = "true";
          canvas.dataset.frames = String(++renderedFrames);
        } else canvas.dataset.ready = "false";
      }
      request = videoFrames ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    };
    request = videoFrames ? video.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    return () => {
      disposed = true;
      if (videoFrames) video.cancelVideoFrameCallback(request);
      else cancelAnimationFrame(request);
      canvas.dataset.ready = "false";
      renderer.destroy();
    };
  }, [canvasRef, enabled, preset, videoRef]);
}
