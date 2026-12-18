"use client";

/* eslint-disable @next/next/no-img-element -- Camera snapshots and private signed images are composed locally. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePhotobooth } from "@/hooks/use-photobooth";
import { useFilteredPreview } from "@/hooks/use-filtered-preview";
import { type CapturedPhoto } from "@/lib/frame";
import { DEFAULT_FRAME_ID, FRAME_OPTIONS, type FrameId } from "@/lib/frame-style";
import { DEFAULT_PHOTO_FILTER, PHOTO_FILTER_PRESETS, type PhotoFilterId } from "@/lib/photo-processing";
import { createRemoteRoom, getRemoteRoom, loadRemotePhotos, remoteLink, uploadRemotePhotos } from "@/lib/remote-client";
import { composeRemoteStrip, createRemoteStripSvg } from "@/lib/remote-strip";
import type { CreatedRemoteRoom, RoomSnapshot } from "@/lib/remote-types";
import { Icon } from "./icon";
import { FestiveLights } from "./festive-lights";

type Access = { roomId: string; token: string; role: "owner" | "guest" | "viewer" };
type Composite = Awaited<ReturnType<typeof composeRemoteStrip>>;
const NO_PHOTOS: CapturedPhoto[] = [];

function readableError(error: unknown) {
  return error instanceof Error ? error.message : "Chưa kết nối được với lượt chụp. Bạn hãy thử lại.";
}

function readAccess(roomId: string): Access | null {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  for (const [key, role] of [["owner", "owner"], ["invite", "guest"], ["view", "viewer"]] as const) {
    const token = fragment.get(key);
    if (token) return { roomId, token, role };
  }
  return null;
}

function expiryLabel(expiresAt: string) {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(expiresAt));
}

export function RemotePhotobooth({ initialRoomId }: { initialRoomId?: string }) {
  const [frameId, setFrameId] = useState<FrameId>(DEFAULT_FRAME_ID);
  const [filterId, setFilterId] = useState<PhotoFilterId>(DEFAULT_PHOTO_FILTER);
  const [locked, setLocked] = useState(false);
  const [access, setAccess] = useState<Access | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState<boolean | null>(initialRoomId ? true : null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [hydrated, setHydrated] = useState<{ left: CapturedPhoto[]; right: CapturedPhoto[] } | null>(null);
  const [composite, setComposite] = useState<Composite | null>(null);
  const [composing, setComposing] = useState(false);
  const [composeError, setComposeError] = useState("");
  const [composeAttempt, setComposeAttempt] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [expired, setExpired] = useState(false);
  const createdRef = useRef<CreatedRemoteRoom | null>(null);
  const uploadRef = useRef(false);
  const mountedRef = useRef(true);
  const fetchRef = useRef<AbortController | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const effectiveFrame = room?.frameId ?? frameId;
  const effectiveFilter = room?.filterId ?? filterId;
  const { videoRef, phase, photos, pendingPhoto, count, message, cameraReady, openCamera, start, pause, reset, cancelOpening, acceptPhoto, retakePhoto } = usePhotobooth(effectiveFilter);
  useFilteredPreview(videoRef, previewRef, cameraReady && !pendingPhoto, effectiveFilter);
  const role = room?.role ?? access?.role ?? "owner";
  const canCapture = !expired && configured === true && (!initialRoomId || Boolean(room)) && role !== "viewer" && (
    !room || (role === "owner" && room.status === "awaiting_host") || (role === "guest" && room.status === "awaiting_guest")
  );
  const captureComplete = photos.length === 4;
  const finished = room?.status === "complete";
  const left = expired ? NO_PHOTOS : hydrated?.left.length ? hydrated.left : role === "owner" ? photos : NO_PHOTOS;
  const right = expired ? NO_PHOTOS : hydrated?.right.length ? hydrated.right : role === "guest" ? photos : NO_PHOTOS;
  const previewSvg = useMemo(() => createRemoteStripSvg(left, right, false, 1, effectiveFrame), [left, right, effectiveFrame]);
  const ownUrl = access?.role === "owner" ? remoteLink(access.roomId, "owner", access.token) : "";
  const inviteUrl = room?.inviteToken && access ? remoteLink(access.roomId, "guest", room.inviteToken) : "";
  const resultUrl = room?.viewToken && access && finished ? remoteLink(access.roomId, "viewer", room.viewToken) : "";

  const refresh = useCallback(async (current: Access) => {
    fetchRef.current?.abort();
    const controller = new AbortController();
    fetchRef.current = controller;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const next = await getRemoteRoom(current.roomId, current.token, controller.signal);
      if (!controller.signal.aborted && mountedRef.current) {
        setRoom(next);
        if (next.status === "awaiting_guest" && current.role === "owner") setNotice("Bạn của bạn chưa hoàn tất. Link mời và bốn ảnh của bạn vẫn được giữ.");
      }
    } catch (cause) {
      if (!controller.signal.aborted && mountedRef.current) setError(readableError(cause));
    } finally {
      if (!controller.signal.aborted && mountedRef.current) setLoading(false);
    }
  }, []);

  const checkConfiguration = useCallback(async () => {
    fetchRef.current?.abort();
    const controller = new AbortController();
    fetchRef.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/remote/status", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      const status = await response.json();
      if (!response.ok || typeof status?.configured !== "boolean") throw new Error("Chưa kiểm tra được kết nối của chế độ từ xa. Bạn hãy thử lại.");
      if (!controller.signal.aborted && mountedRef.current) setConfigured(status.configured);
    } catch (cause) {
      if (!controller.signal.aborted && mountedRef.current) { setConfigured(null); setError(readableError(cause)); }
    } finally {
      if (!controller.signal.aborted && mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; fetchRef.current?.abort(); };
  }, []);

  useEffect(() => {
    // The shared skip link normally navigates to #main. Remote credentials
    // already occupy the fragment, so scroll/focus without replacing the link.
    const link = document.querySelector<HTMLAnchorElement>(".skip-link");
    const skip = (event: MouseEvent) => {
      event.preventDefault();
      const main = document.getElementById("main");
      main?.focus({ preventScroll: true });
      main?.scrollIntoView({ block: "start" });
    };
    link?.addEventListener("click", skip);
    return () => link?.removeEventListener("click", skip);
  }, []);

  useEffect(() => {
    if (initialRoomId) return;
    const task = window.setTimeout(() => void checkConfiguration(), 0);
    return () => { window.clearTimeout(task); fetchRef.current?.abort(); };
  }, [initialRoomId, checkConfiguration]);

  useEffect(() => {
    if (!initialRoomId) return;
    const load = () => {
      const current = readAccess(initialRoomId);
      // This callback also handles opening another role link in the same tab.
      if (!current) {
        setAccess(null);
        setLoading(false);
        setError("Link này thiếu mã truy cập. Hãy mở đầy đủ đường link đã nhận, gồm cả phần sau dấu #.");
        return;
      }
      setAccess(current);
      void refresh(current);
    };
    const task = window.setTimeout(load, 0);
    window.addEventListener("hashchange", load);
    return () => { window.clearTimeout(task); window.removeEventListener("hashchange", load); fetchRef.current?.abort(); };
  }, [initialRoomId, refresh]);

  useEffect(() => {
    if (!room) return;
    const milliseconds = new Date(room.expiresAt).getTime() - Date.now();
    const update = () => { setExpired(true); reset(); };
    const timer = window.setTimeout(update, Math.max(0, milliseconds));
    return () => window.clearTimeout(timer);
  }, [room, reset]);

  useEffect(() => {
    if (!room) return;
    const controller = new AbortController();
    let ownedUrl: string | null = null;
    const prepare = async () => {
      setComposing(true);
      setComposeError("");
      setComposite(null);
      setHydrated(null);
      if (expired) { setComposing(false); return; }
      try {
        const [leftPhotos, rightPhotos] = await Promise.all([
          loadRemotePhotos(room.left, controller.signal),
          loadRemotePhotos(room.right, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setHydrated({ left: leftPhotos, right: rightPhotos });
        if (room.status === "complete") {
          const prepared = await composeRemoteStrip(leftPhotos, rightPhotos, room.frameId, controller.signal);
          ownedUrl = prepared.url;
          if (controller.signal.aborted) { URL.revokeObjectURL(prepared.url); return; }
          setComposite(prepared);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setComposeError(readableError(cause));
      } finally {
        if (!controller.signal.aborted) setComposing(false);
      }
    };
    void prepare();
    return () => { controller.abort(); if (ownedUrl) URL.revokeObjectURL(ownedUrl); };
  }, [room, composeAttempt, expired]);

  useEffect(() => { if (phase === "review") keepRef.current?.focus({ preventScroll: true }); }, [phase, pendingPhoto]);
  useEffect(() => {
    // Another tab may have completed this same side. Release the live stream
    // when a refetch changes this screen from capture to the saved result.
    if (canCapture || !cameraReady) return;
    const task = window.setTimeout(reset, 0);
    return () => window.clearTimeout(task);
  }, [canCapture, cameraReady, reset]);
  useEffect(() => {
    const done = () => { delete document.body.dataset.remotePrint; setPrinting(false); };
    window.addEventListener("afterprint", done);
    return () => { window.removeEventListener("afterprint", done); delete document.body.dataset.remotePrint; };
  }, []);

  async function submitPhotos() {
    if (uploadRef.current || !captureComplete || !canCapture) return;
    uploadRef.current = true;
    setUploading(true);
    setUploadedCount(0);
    setError("");
    setNotice("");
    try {
      let current = access;
      if (!current) {
        const created = createdRef.current ?? await createRemoteRoom(effectiveFrame, effectiveFilter);
        createdRef.current = created;
        current = { roomId: created.roomId, role: "owner", token: created.ownerToken };
        // Keep a recoverable owner link without navigating away from local snapshots.
        window.history.replaceState(null, "", remoteLink(created.roomId, "owner", created.ownerToken));
      }
      const next = await uploadRemotePhotos(current.roomId, current.token, photos, (done) => { if (mountedRef.current) setUploadedCount(done); });
      if (!mountedRef.current) return;
      setAccess(current);
      setRoom(next);
      setNotice(next.status === "complete" ? "Hai bạn đã ở chung một khung hình. Đang chuẩn bị ảnh để lưu và in." : "Đã lưu đủ bốn ảnh. Gửi link mời cho bạn của bạn nhé.");
    } catch (cause) {
      if (mountedRef.current) setError(`${readableError(cause)} Bốn ảnh vừa chụp vẫn ở đây để bạn thử gửi lại.`);
    } finally {
      uploadRef.current = false;
      if (mountedRef.current) setUploading(false);
    }
  }

  async function copyLink(url: string, success: string) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(success);
    } catch { setNotice("Chưa sao chép tự động được. Hãy chọn và sao chép đường link trong ô bên dưới."); }
  }

  function download() {
    if (!composite || !finished || expired || Date.now() >= new Date(room!.expiresAt).getTime() || printing) return;
    const link = document.createElement("a");
    link.href = composite.url;
    link.download = `kokobooth-cung-ban-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setNotice("Ảnh đã sẵn sàng tải xuống, gồm đủ tám ảnh và khung của hai bạn.");
  }

  async function print() {
    if (!composite || !finished || expired || Date.now() >= new Date(room!.expiresAt).getTime() || printing) return;
    setPrinting(true);
    try {
      const image = new Image();
      image.src = composite.url;
      await image.decode();
      document.body.dataset.remotePrint = "true";
      window.print();
    } catch {
      delete document.body.dataset.remotePrint;
      setError("Chưa mở được bản in. Hãy thử lại hoặc lưu PNG để in từ trình xem ảnh.");
    } finally {
      // Keep the print sheet selected until afterprint; Safari can return from
      // window.print() before the print dialog has finished reading the page.
      setPrinting(false);
    }
  }

  const cameraAction = pendingPhoto ? acceptPhoto : !cameraReady ? () => { setLocked(true); void openCamera(); } : start;
  const cameraLabel = phase === "opening" ? "Đang mở camera…" : phase === "countdown" ? "Đang chụp…" : pendingPhoto ? photos.length === 3 ? "Giữ & hoàn tất" : "Giữ & chụp tiếp" : !cameraReady ? phase === "idle" ? "Bật camera" : "Kết nối lại camera" : photos.length ? "Tiếp tục chụp" : "Chụp ảnh đầu tiên";
  const step = finished ? 3 : room?.status === "awaiting_guest" && role === "owner" ? 2 : 1;
  const statusLabel = expired ? "Lượt chụp đã hết hạn." : finished ? "Tám khoảnh khắc, một khung hình." : role === "guest" ? "Đến lượt bạn, cột bên phải nhé." : room?.status === "awaiting_guest" ? "Bốn ảnh đã sẵn sàng. Chờ người ở xa." : "Bạn chụp trước, người thương chụp sau.";

  return (
    <div className="remote-page photobooth-page">
      <header className="site-header container">
        <Link className="wordmark" href="/">Kokobooth</Link>
        <Link className="remote-back" href="/">Về góc chụp của bạn <span aria-hidden="true">↗</span></Link>
      </header>
      <main className="container remote-main" id="main" tabIndex={-1}>
        <section className="remote-intro">
          <div><p className="remote-eyebrow">XA MỘT CHÚT, GẦN MỘT KHUNG HÌNH</p><h1>Chụp cùng <em>bạn ở xa.</em></h1><p>Mỗi người bốn khoảnh khắc. Gửi nhau một đường link, giữ chung một kỷ niệm.</p></div>
          <FestiveLights />
        </section>
        <ol className="remote-steps" aria-label="Các bước chụp cùng nhau">
          {["Bạn chụp 4 ảnh", "Gửi link cho bạn", "Cùng lưu kỷ niệm"].map((label, index) => <li key={label} className={step === index + 1 ? "is-current" : step > index + 1 ? "is-done" : ""} aria-current={step === index + 1 ? "step" : undefined}><span>{step > index + 1 ? <Icon name="check" /> : `0${index + 1}`}</span>{label}</li>)}
        </ol>
        <div className="remote-status-row"><p data-testid="remote-status" role="status">{loading ? "Đang mở lượt chụp…" : statusLabel}</p>{room && <span className="remote-expiry">Link hết hạn {expiryLabel(room.expiresAt)}</span>}</div>
        {error && <div className="remote-feedback remote-error" role="alert" data-testid="remote-error"><p>{error}</p>{access && !uploading && <button className="text-button" onClick={() => void refresh(access)}>Kiểm tra lại lượt chụp</button>}</div>}
        {notice && <p className="remote-feedback" role="status">{notice}</p>}
        <div className="remote-workbench">
          <section className="remote-session" aria-label="Lượt chụp của bạn">
            {canCapture ? <>
              <div className="remote-session-heading"><h2>{role === "guest" ? "Nửa khung hình còn lại" : "Bắt đầu từ phía bạn"}</h2><span className="capture-spec"><Icon name="timer" />5 giây mỗi ảnh</span></div>
              {!room && <div className="remote-settings">
                <div className="frame-options" aria-label="Chọn frame dùng chung">{FRAME_OPTIONS.map((option) => <button key={option.id} type="button" className="frame-option" data-testid={`remote-${option.id}`} aria-pressed={effectiveFrame === option.id} disabled={locked || uploading} onClick={() => setFrameId(option.id)} title={option.description}>{option.label}</button>)}</div>
                <button className="remote-color-toggle" data-testid="remote-filter-color" aria-pressed={effectiveFilter === "koreanSoftBeauty"} disabled={locked || uploading} onClick={() => setFilterId((value) => value === "koreanSoftBeauty" ? DEFAULT_PHOTO_FILTER : "koreanSoftBeauty")}><Icon name="sparkle" />Bật màu <span>{effectiveFilter === "koreanSoftBeauty" ? "Bật" : "Tắt"}</span></button>
              </div>}
              <p className="remote-settings-note">{room || locked ? `Cả hai dùng ${FRAME_OPTIONS.find((option) => option.id === effectiveFrame)?.label} · ${effectiveFilter === "koreanSoftBeauty" ? "ảnh màu" : "trắng đen"}.` : "Chọn frame và màu trước khi bật camera. Lựa chọn này dùng cho cả hai."}</p>
              <div className={`camera-stage ${cameraReady ? "is-live" : ""} ${captureComplete ? "is-complete" : ""}`} data-phase={phase}>
                <video ref={videoRef} className="camera-video" style={{ filter: PHOTO_FILTER_PRESETS[effectiveFilter].fallbackFilter }} poster="/camera-poster.svg" autoPlay playsInline muted hidden={!cameraReady || Boolean(pendingPhoto)} aria-label="Camera xem trước như gương" />
                <canvas ref={previewRef} className="camera-filter-preview" data-preset={effectiveFilter} hidden={!cameraReady || Boolean(pendingPhoto)} aria-hidden="true" />
                {pendingPhoto ? <div className="photo-review"><img className="photo-review-image" src={pendingPhoto.dataUrl} alt={`Ảnh ${photos.length + 1} vừa chụp, đang chờ bạn giữ hoặc chụp lại`} /></div> : captureComplete ? <div className="contact-sheet">{photos.map((photo, index) => <figure key={`${photo.capturedAt}-${index}`}><img src={photo.dataUrl} alt={`Ảnh ${index + 1} bạn đã giữ`} /><figcaption>0{index + 1}</figcaption></figure>)}</div> : !cameraReady ? <div className="camera-empty"><div className="camera-symbol"><Icon name="camera" /></div><h3>{role === "guest" ? "Người thương đang chờ bạn." : "Một nửa khung hình là bạn."}</h3><p>Bật camera, tìm góc đẹp rồi mình chụp nhé.</p></div> : null}
                {count !== null && <div className="countdown" role="status" aria-live="off"><span className="countdown-number">{count}</span><span>Ảnh {photos.length + 1} / 4</span></div>}
              </div>
              {pendingPhoto && <div className="review-decision"><h3>Giữ khoảnh khắc này nhé?</h3><p>Chụp lại nếu bạn muốn. Ảnh của người kia vẫn giữ nguyên.</p></div>}
              {!captureComplete && <div className="camera-controls">
                <div className="capture-progress"><ol aria-label="Tiến độ chụp">{[0, 1, 2, 3].map((index) => <li key={index} className={index < photos.length ? "is-filled" : index === photos.length ? "is-current" : ""}>{index < photos.length ? <Icon name="check" /> : `0${index + 1}`}</li>)}</ol><span>{role === "guest" ? "Cột bên phải của bạn" : "Cột bên trái của bạn"}</span></div>
                <div className="action-group remote-camera-actions">
                  {phase === "countdown" && <button className="icon-button" aria-label="Tạm dừng đếm ngược" onClick={() => pause()}><Icon name="pause" /></button>}
                  {phase === "opening" && <button className="button button-secondary" onClick={cancelOpening}>Hủy</button>}
                  {pendingPhoto && <button className="button button-secondary" data-testid="retake-photo" onClick={retakePhoto}>Chụp lại</button>}
                  <button ref={keepRef} className="button button-primary" data-testid={pendingPhoto ? "keep-photo" : "remote-camera-action"} disabled={phase === "opening" || phase === "countdown"} onClick={cameraAction}><Icon name={pendingPhoto ? "check" : "camera"} />{cameraLabel}</button>
                </div>
              </div>}
              {message && <p className="remote-feedback" role="status">{message}</p>}
              {pendingPhoto && !cameraReady && <button className="text-button" onClick={() => void openCamera()}>Kết nối lại camera để chụp lại</button>}
              {captureComplete && <div className="remote-submit"><h3>Bốn khoảnh khắc đã đủ.</h3><p>{role === "guest" ? "Gửi ảnh để hoàn tất khung hình của hai bạn." : "Lưu ảnh tạm và tạo link để người kia chụp tiếp."}</p><button className="button button-primary" data-testid="remote-upload" onClick={() => void submitPhotos()} disabled={uploading} aria-busy={uploading}>{uploading ? `Đang gửi ảnh ${uploadedCount}/4…` : role === "guest" ? "Gửi ảnh & hoàn tất" : "Tạo link mời bạn"}<Icon name={uploading ? "refresh" : "check"} /></button><p className="remote-small">Giữ trang này mở đến khi gửi thành công. Lỗi mạng có thể thử gửi lại.</p></div>}
            </> : !initialRoomId && !loading && configured !== true ? <div className="remote-waiting"><span className="remote-waiting-mark"><Icon name="lock" /></span><h2>Góc chụp từ xa chưa sẵn sàng.</h2><p>{configured === false ? "Chế độ chụp từ xa cần được chủ website kết nối kho ảnh trước khi sử dụng." : "Chưa kiểm tra được kết nối kho ảnh. Bạn có thể thử lại sau một chút."}</p><button className="button button-secondary remote-refresh" data-testid="remote-config-retry" onClick={() => void checkConfiguration()}>Kiểm tra lại kết nối</button><p className="remote-small">Bạn vẫn có thể chụp thường và chụp cùng meme ở trang chính.</p><Link className="text-button" href="/">Về trang chụp ảnh</Link></div> : expired ? <div className="remote-waiting"><h2>Kỷ niệm này đã hết thời gian lưu tạm.</h2><p>Ảnh và link chỉ được giữ trong 48 giờ. Bạn có thể bắt đầu một lượt mới để chụp cùng nhau nhé.</p><Link className="button button-primary" href="/remote">Tạo lượt chụp mới</Link></div> : loading && !room ? <div className="remote-waiting"><Icon name="refresh" /><h2>Đang mở khung hình của hai bạn…</h2><p>Đợi một chút để tải ảnh đã được lưu.</p></div> : room ? <div className="remote-waiting">
              <span className="remote-waiting-mark"><Icon name={finished ? "check" : "sparkle"} /></span>
              <p className="remote-eyebrow">{finished ? "HAI NGƯỜI, MỘT KỶ NIỆM" : "MỘT LỜI MỜI NHỎ"}</p>
              <h2>{finished ? "Đã có nhau trong khung hình." : "Gửi người ở xa một chút Noel."}</h2>
              <p>{finished ? "Khung ảnh đã đủ tám khoảnh khắc. Cả hai cùng lưu và in được từ đường link này." : role === "owner" ? "Ảnh của bạn đã được lưu. Gửi link mời, rồi quay lại cập nhật khi người kia chụp xong." : "Lượt này đang chờ người tạo hoàn tất bốn ảnh đầu tiên. Bạn quay lại sau một chút nhé."}</p>
              {!finished && role === "owner" && inviteUrl && <div className="remote-link-block"><label htmlFor="remote-invite">Link gửi cho bạn của bạn</label><input id="remote-invite" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} /><button className="button button-primary" data-testid="remote-copy-invite" onClick={() => void copyLink(inviteUrl, "Đã sao chép link mời. Gửi link này cho bạn của bạn nhé.")}>Sao chép link mời bạn <span aria-hidden="true">↗</span></button></div>}
              {ownUrl && <details className="remote-own-link"><summary>Giữ link để quay lại lượt của bạn</summary><p>Lưu link này trước khi đóng trang. Chỉ chia sẻ link mời ở trên cho người chụp cùng.</p><input aria-label="Link quay lại lượt của bạn" readOnly value={ownUrl} onFocus={(event) => event.currentTarget.select()} /><button className="text-button" data-testid="remote-copy-owner" onClick={() => void copyLink(ownUrl, "Đã sao chép link quay lại lượt của bạn.")}>Sao chép link của tôi</button></details>}
              {access && <button className="button button-secondary remote-refresh" data-testid="remote-refresh" disabled={loading || uploading || printing} onClick={() => void refresh(access)}><Icon name="refresh" />{loading ? "Đang cập nhật…" : "Cập nhật ảnh"}</button>}
              {room && <p className="remote-small">Ảnh và link tự hết hạn {expiryLabel(room.expiresAt)}. Nhớ lưu thành phẩm về máy trước nhé.</p>}
            </div> : <div className="remote-waiting"><h2>Chưa mở được lượt chụp.</h2><p>Kiểm tra lại đường link đầy đủ bạn nhận được hoặc bắt đầu một lượt mới.</p><Link className="button button-primary" href="/remote">Tạo lượt chụp mới</Link></div>}
          </section>
          <section className="remote-result" aria-label="Khung ảnh của hai bạn">
            <div className="remote-strip-labels"><span>Bạn chụp trước</span><span>Bạn ở xa</span></div>
            <div className="remote-strip-mat">
              {composite && !expired ? <img data-testid="remote-composite-preview" className="remote-strip-image" src={composite.url} width={composite.width} height={composite.height} alt="Thành phẩm đủ tám ảnh: bốn ảnh người chụp trước bên trái, bốn ảnh người ở xa bên phải" /> : <div className="remote-strip-image" data-testid="remote-strip-artwork" dangerouslySetInnerHTML={{ __html: previewSvg }} />}
            </div>
            <p className="remote-result-note">{expired ? "Lượt chụp đã hết hạn sau 48 giờ." : finished ? composing ? "Đang ghép đủ tám ảnh ở độ phân giải gốc…" : composite ? "Đủ 8 ảnh · Cùng một khung · Sẵn sàng lưu & in" : "Đang chuẩn bị thành phẩm của hai bạn." : "Mỗi người một cột, mỗi hàng một khoảnh khắc."}</p>
            {composeError && <div className="remote-feedback remote-error" role="alert"><p>{composeError}</p><button className="text-button" onClick={() => setComposeAttempt((attempt) => attempt + 1)}>Thử tải và ghép lại ảnh</button></div>}
            {finished && !expired && <div className="remote-result-actions"><button className="button button-primary" data-testid="remote-download" disabled={!composite || composing || printing} onClick={download}><Icon name="download" />Lưu ảnh của hai bạn</button><button className="button button-secondary" data-testid="remote-print" disabled={!composite || composing || printing} onClick={() => void print()}>{printing ? "Đang mở bản in…" : "In ảnh"}</button>{resultUrl && <><button className="text-button" data-testid="remote-copy-result" onClick={() => void copyLink(resultUrl, "Đã sao chép link thành phẩm của hai bạn.")}>Sao chép link thành phẩm <span aria-hidden="true">↗</span></button><input className="remote-result-link" aria-label="Link thành phẩm" value={resultUrl} readOnly onFocus={(event) => event.currentTarget.select()} /></>}</div>}
          </section>
        </div>
        <footer className="site-footer"><span><Icon name="lock" /> Chế độ từ xa lưu ảnh tạm trên mạng trong 48 giờ.</span><span>Không cần tài khoản · Ai có link hợp lệ có thể mở lượt chụp.</span></footer>
      </main>
      {composite && !expired && <div className="remote-print-sheet" aria-hidden="true"><img data-testid="remote-print-image" src={composite.url} width={composite.width} height={composite.height} alt="" /></div>}
    </div>
  );
}
