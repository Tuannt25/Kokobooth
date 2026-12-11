"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureVideoFrame, type CapturedPhoto } from "@/lib/frame";
import { CAMERA_VIDEO_CONSTRAINTS, DEFAULT_PHOTO_FILTER, type PhotoFilterId } from "@/lib/photo-processing";
import { optimizeCameraTrack } from "@/lib/camera-quality";

export type Phase = "idle" | "opening" | "ready" | "countdown" | "review" | "paused" | "complete" | "error";

function abortError() { return new DOMException("Lượt chụp đã dừng", "AbortError"); }

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    const finish = () => { signal.removeEventListener("abort", abort); resolve(); };
    const timer = window.setTimeout(finish, milliseconds);
    const abort = () => { window.clearTimeout(timer); signal.removeEventListener("abort", abort); reject(abortError()); };
    signal.addEventListener("abort", abort, { once: true });
  });
}

function cameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return "Chưa có quyền camera. Hãy cho phép camera trong trình duyệt rồi thử lại.";
    if (error.name === "NotFoundError") return "Chưa tìm thấy camera. Hãy kết nối camera rồi thử lại.";
    if (error.name === "NotReadableError") return "Chưa mở được camera. Hãy đóng ứng dụng đang dùng camera rồi thử lại.";
  }
  return error instanceof Error ? error.message : "Camera đang gặp gián đoạn. Hãy thử kết nối lại.";
}

export function usePhotobooth(preset: PhotoFilterId = DEFAULT_PHOTO_FILTER) {
  const presetRef = useRef(preset);
  useEffect(() => { presetRef.current = preset; }, [preset]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);
  const phaseRef = useRef<Phase>("idle");
  const photosRef = useRef<CapturedPhoto[]>([]);
  const pendingPhotoRef = useRef<CapturedPhoto | null>(null);
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [pendingPhoto, setPendingPhoto] = useState<CapturedPhoto | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [cameraReady, setCameraReady] = useState(false);

  const setPhase = useCallback((value: Phase) => {
    phaseRef.current = value;
    if (mountedRef.current) setPhaseState(value);
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setCameraReady(false);
  }, []);

  const pause = useCallback((reason = "Đã tạm dừng. Khi sẵn sàng, mình chụp tiếp nhé.") => {
    if (phaseRef.current !== "countdown") return;
    runRef.current?.abort();
    runRef.current = null;
    setCount(null);
    setMessage(reason);
    setPhase("paused");
  }, [setPhase]);

  const openCamera = useCallback(async () => {
    if (phaseRef.current === "opening" || runRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Camera cần HTTPS hoặc localhost. Hãy mở website bằng một kết nối an toàn.");
      setPhase(pendingPhotoRef.current ? "review" : "error");
      return;
    }
    const attempt = ++attemptRef.current;
    setMessage("");
    setPhase("opening");
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: CAMERA_VIDEO_CONSTRAINTS });
      if (!mountedRef.current || attempt !== attemptRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      stream.getVideoTracks().forEach((track) => { void optimizeCameraTrack(track); });
      const video = videoRef.current;
      if (!video) { stopCamera(); return; }
      video.srcObject = stream;
      await video.play();
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => { cleanup(); reject(new Error("Camera chưa gửi hình. Hãy thử kết nối lại.")); }, 10000);
          const cleanup = () => { window.clearTimeout(timeout); video.removeEventListener("loadeddata", loaded); video.removeEventListener("error", failed); };
          const loaded = () => { cleanup(); resolve(); };
          const failed = () => { cleanup(); reject(new Error("Camera chưa gửi hình. Hãy thử kết nối lại.")); };
          video.addEventListener("loadeddata", loaded, { once: true });
          video.addEventListener("error", failed, { once: true });
          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) loaded();
        });
      }
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      if (!stream.getVideoTracks().some((track) => track.readyState === "live")) {
        throw new Error("Camera đã ngắt kết nối. Hãy kết nối lại để chụp tiếp.");
      }
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          runRef.current?.abort();
          runRef.current = null;
          stopCamera();
          setCount(null);
          setMessage("Camera đã ngắt kết nối. Các ảnh đã chụp vẫn ở đây; hãy kết nối lại để tiếp tục.");
          setPhase(pendingPhotoRef.current ? "review" : "paused");
        };
      });
      setCameraReady(true);
      setPhase(pendingPhotoRef.current ? "review" : "ready");
    } catch (error) {
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      stopCamera();
      setMessage(cameraError(error));
      setPhase(pendingPhotoRef.current ? "review" : "error");
    }
  }, [setPhase, stopCamera]);

  const start = useCallback(async () => {
    if (!mountedRef.current || runRef.current || pendingPhotoRef.current || photosRef.current.length >= 4 || !streamRef.current?.getVideoTracks().some((track) => track.readyState === "live") || !["ready", "paused"].includes(phaseRef.current) || document.hidden) return;
    const controller = new AbortController();
    runRef.current = controller;
    setMessage("");
    try {
      setPhase("countdown");
      const deadline = performance.now() + 5000;
      setCount(5);
      let lastCount = 5;
      while (performance.now() < deadline) {
        await wait(Math.min(100, Math.max(1, deadline - performance.now())), controller.signal);
        const remaining = Math.max(1, Math.ceil((deadline - performance.now()) / 1000));
        if (remaining !== lastCount) { lastCount = remaining; setCount(remaining); }
      }
      if (controller.signal.aborted || document.hidden) throw abortError();
      const video = videoRef.current;
      if (!video || !streamRef.current?.getVideoTracks().some((track) => track.readyState === "live")) throw new Error("Camera đã ngắt kết nối. Hãy kết nối lại để chụp tiếp.");
      const photo = await captureVideoFrame(video, true, presetRef.current);
      if (!mountedRef.current || runRef.current !== controller || controller.signal.aborted || document.hidden) throw abortError();
      pendingPhotoRef.current = photo;
      setPendingPhoto(photo);
      setCount(null);
      setPhase("review");
      setMessage("");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (runRef.current === controller) {
        setCount(null);
        setMessage(cameraError(error));
        setPhase("paused");
      }
    } finally {
      if (runRef.current === controller) runRef.current = null;
    }
  }, [setPhase]);

  const acceptPhoto = useCallback(() => {
    const photo = pendingPhotoRef.current;
    if (!mountedRef.current || phaseRef.current !== "review" || !photo || photosRef.current.length >= 4) return;
    pendingPhotoRef.current = null;
    setPendingPhoto(null);
    const next = [...photosRef.current, photo];
    photosRef.current = next;
    setPhotos(next);
    setMessage("");
    if (next.length === 4) {
      stopCamera();
      setPhase("complete");
      return;
    }
    if (!document.hidden && streamRef.current?.getVideoTracks().some((track) => track.readyState === "live")) {
      setPhase("ready");
      void start();
    } else {
      setMessage("Đã giữ ảnh này. Hãy kết nối lại camera hoặc quay lại màn hình để chụp tiếp.");
      setPhase("paused");
    }
  }, [setPhase, start, stopCamera]);

  const retakePhoto = useCallback(() => {
    if (!mountedRef.current || phaseRef.current !== "review" || !pendingPhotoRef.current) return;
    if (document.hidden || !streamRef.current?.getVideoTracks().some((track) => track.readyState === "live")) {
      setMessage("Ảnh này vẫn được giữ để bạn xem. Hãy kết nối lại camera và quay lại màn hình trước khi chụp lại.");
      return;
    }
    pendingPhotoRef.current = null;
    setPendingPhoto(null);
    setPhase("ready");
    void start();
  }, [setPhase, start]);

  const reset = useCallback(() => {
    attemptRef.current++;
    runRef.current?.abort();
    runRef.current = null;
    stopCamera();
    photosRef.current = [];
    pendingPhotoRef.current = null;
    setPhotos([]);
    setPendingPhoto(null);
    setCount(null);
    setMessage("");
    setPhase("idle");
  }, [setPhase, stopCamera]);

  const cancelOpening = useCallback(() => {
    attemptRef.current++;
    stopCamera();
    setPhase(pendingPhotoRef.current ? "review" : photosRef.current.length ? "paused" : "idle");
    setMessage("");
  }, [setPhase, stopCamera]);

  useEffect(() => {
    mountedRef.current = true;
    const invalidateAttempt = () => { attemptRef.current++; };
    const onVisibility = () => { if (document.hidden && phaseRef.current === "countdown") pause("Bạn vừa rời màn hình. Ảnh đã chụp được giữ lại; tiếp tục khi sẵn sàng nhé."); };
    const onPageHide = () => {
      attemptRef.current++;
      runRef.current?.abort();
      runRef.current = null;
      if (pendingPhotoRef.current) {
        setCount(null);
        setMessage("Ảnh vừa chụp vẫn ở đây. Bạn có thể giữ ảnh hoặc bật lại camera để chụp lại.");
        setPhase("review");
      } else if (["countdown", "ready", "opening"].includes(phaseRef.current)) {
        setCount(null);
        setMessage("Phiên chụp đã tạm dừng. Hãy bật lại camera để tiếp tục.");
        setPhase("paused");
      }
      stopCamera();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      mountedRef.current = false;
      invalidateAttempt();
      runRef.current?.abort();
      runRef.current = null;
      stopCamera();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [pause, setPhase, stopCamera]);

  return { videoRef, phase, photos, pendingPhoto, count, message, cameraReady, openCamera, start, acceptPhoto, retakePhoto, pause, reset, cancelOpening };
}
