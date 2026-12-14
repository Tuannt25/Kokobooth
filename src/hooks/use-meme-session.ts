"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import library from "@/generated/memes.json";
import { composeMemeStrip, loadMemes, selectMemes, type LoadedMeme, type MemeComposite, type MemeEntry } from "@/lib/meme-strip";
import type { CapturedPhoto } from "@/lib/frame";
import { DEFAULT_FRAME_ID, type FrameId } from "@/lib/frame-style";

export function useMemeSession(photos: readonly CapturedPhoto[], complete: boolean, frameId: FrameId = DEFAULT_FRAME_ID) {
  const [enabled, setEnabled] = useState(false);
  const [selected, setSelected] = useState<MemeEntry[]>([]);
  const [assets, setAssets] = useState<LoadedMeme[]>([]);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  // A new request identity also distinguishes A → B → A while an older PNG is
  // being released, so a revoked object URL can never become current again.
  const request = useMemo(() => ({ photos, assets, frameId, retryCount }), [photos, assets, frameId, retryCount]);
  const [rendered, setRendered] = useState<{ request: typeof request; value: MemeComposite } | null>(null);
  const [buildFailure, setBuildFailure] = useState<{ request: typeof request; message: string } | null>(null);
  const composite = rendered?.request === request ? rendered.value : null;
  const currentError = error || (buildFailure?.request === request ? buildFailure.message : "");

  const load = useCallback(async (selection: MemeEntry[]) => {
    controllerRef.current?.abort();
    const controller = new AbortController(); controllerRef.current = controller;
    setError("");
    const timeout = window.setTimeout(() => {
      if (controllerRef.current !== controller) return;
      controller.abort(); setError("Meme tải quá lâu. Bấm thử lại để tải đúng bộ đã chọn.");
    }, 15000);
    try {
      const loaded = await loadMemes(selection, controller.signal);
      if (!controller.signal.aborted) setAssets(loaded);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Chưa tải được meme. Hãy thử lại.");
    } finally { window.clearTimeout(timeout); }
  }, []);

  const newRound = useCallback(() => {
    controllerRef.current?.abort();
    setAssets([]); setRendered(null); setBuildFailure(null); setError("");
    try {
      const next = selectMemes(library);
      setSelected(next); void load(next);
    } catch (failure) {
      setSelected([]); setError((failure as Error).message);
    }
  }, [load]);

  const toggle = useCallback(() => {
    if (enabled) {
      controllerRef.current?.abort(); setEnabled(false); setSelected([]); setAssets([]); setRendered(null); setBuildFailure(null); setError("");
    } else { setEnabled(true); newRound(); }
  }, [enabled, newRound]);

  const retry = useCallback(() => {
    setError("");
    setBuildFailure(null);
    if (assets.length === 4) setRetryCount((count) => count + 1);
    else if (selected.length === 4) void load(selected);
    else newRound();
  }, [assets.length, selected, load, newRound]);

  useEffect(() => {
    if (!enabled || !complete || request.photos.length !== 4 || request.assets.length !== 4) return;
    const controller = new AbortController();
    let cancelled = false, resultUrl: string | null = null;
    void composeMemeStrip(request.photos, request.assets, request.frameId, controller.signal).then((result) => {
      if (cancelled) { URL.revokeObjectURL(result.url); return; }
      resultUrl = result.url; setRendered({ request, value: result });
    }).catch(() => { if (!cancelled) setBuildFailure({ request, message: "Chưa ghép được dải meme. Ảnh đã chụp vẫn được giữ; hãy thử lại." }); });
    return () => { cancelled = true; controller.abort(); if (resultUrl) URL.revokeObjectURL(resultUrl); };
  }, [enabled, complete, request]);
  useEffect(() => () => controllerRef.current?.abort(), []);

  return { enabled, selected, assets, composite, error: currentError, toggle, newRound, retry,
    ready: assets.length === 4,
    loading: enabled && assets.length !== 4 && !currentError,
    composing: enabled && complete && assets.length === 4 && !composite && !currentError };
}
