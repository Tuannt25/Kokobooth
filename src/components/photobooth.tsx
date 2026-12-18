"use client";

/* eslint-disable @next/next/no-img-element -- In-memory camera images must stay local and bypass image optimization. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePhotobooth } from "@/hooks/use-photobooth";
import { useFilteredPreview } from "@/hooks/use-filtered-preview";
import { useMemeSession } from "@/hooks/use-meme-session";
import { useStripComposite } from "@/hooks/use-strip-composite";
import { createMemeStripSvg } from "@/lib/meme-strip";
import { createStripSvg, exportStrip } from "@/lib/frame";
import { usesMobilePhotoExport } from "@/lib/photo-device";
import { DEFAULT_FRAME_ID, FRAME_OPTIONS, type FrameId } from "@/lib/frame-style";
import {
  DEFAULT_PHOTO_FILTER,
  PHOTO_FILTER_PRESETS,
  type PhotoFilterId,
} from "@/lib/photo-processing";
import { Icon } from "./icon";
import { FestiveLights } from "./festive-lights";
import {
  CameraSanta,
  ChristmasSnow,
  ChristmasSurround,
} from "./christmas-surround";

const subscribeDevice = () => () => {};
const serverDeviceSnapshot = () => false;

export function Photobooth() {
  const mobileExport = useSyncExternalStore(subscribeDevice, usesMobilePhotoExport, serverDeviceSnapshot);
  const [frameId, setFrameId] = useState<FrameId>(DEFAULT_FRAME_ID);
  const [beautyEnabled, setBeautyEnabled] = useState(false);
  const activeFilter: PhotoFilterId = beautyEnabled
    ? "koreanSoftBeauty"
    : DEFAULT_PHOTO_FILTER;
  const {
    videoRef,
    phase,
    photos,
    pendingPhoto,
    count,
    message,
    cameraReady,
    openCamera,
    start,
    pause,
    reset,
    cancelOpening,
    acceptPhoto,
    retakePhoto,
  } = usePhotobooth(activeFilter);
  const previewRef = useRef<HTMLCanvasElement>(null);
  useFilteredPreview(
    videoRef,
    previewRef,
    cameraReady && !pendingPhoto,
    activeFilter,
  );
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const exportingRef = useRef(false);
  const [downloadError, setDownloadError] = useState("");
  const [saved, setSaved] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const savedUrl = useRef<string | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(
    () => () => {
      if (savedUrl.current) URL.revokeObjectURL(savedUrl.current);
    },
    [],
  );
  const complete = phase === "complete";
  const meme = useMemeSession(photos, complete, frameId);
  const ordinary = useStripComposite(photos, mobileExport && complete && !meme.enabled, frameId);
  const strip = useMemo(() => createStripSvg(photos, undefined, 1, frameId), [photos, frameId]);
  const memeStrip = useMemo(() => meme.enabled ? createMemeStripSvg(photos, meme.assets, false, 1, frameId) : "", [meme.enabled, photos, meme.assets, frameId]);
  const waitingForMeme = meme.enabled && (!meme.ready || (complete && !meme.composite));
  const waitingForStrip = mobileExport && complete && !meme.enabled && !ordinary.composite;
  const taking = phase === "countdown";
  const opening = phase === "opening";
  const reviewing = Boolean(pendingPhoto);
  useEffect(() => {
    if (phase === "review")
      keepButtonRef.current?.focus({ preventScroll: true });
  }, [phase, pendingPhoto]);

  async function download(bundle = false) {
    if (exportingRef.current || printing || photos.length !== 4 || waitingForMeme || waitingForStrip) return;
    exportingRef.current = true;
    setExporting(true);
    setDownloadError("");
    try {
      const composite = meme.enabled ? meme.composite : ordinary.composite;
      if ((meme.enabled || mobileExport) && !composite) throw new Error("Dải ảnh chưa sẵn sàng.");
      const blob = bundle && !meme.enabled
        ? await (await import("@/lib/photo-download")).exportPhotoBundle(photos, frameId, composite?.blob)
        : !meme.enabled && !mobileExport ? await exportStrip(photos, frameId) : null;
      if (savedUrl.current) {
        URL.revokeObjectURL(savedUrl.current);
        savedUrl.current = null;
      }
      const url = blob ? URL.createObjectURL(blob) : composite!.url;
      if (blob) savedUrl.current = url;
      const link = document.createElement("a");
      link.href = url;
      const today = new Date();
      const localDate = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
      ].join("-");
      link.download = `kokobooth-${meme.enabled ? "meme" : "noel"}-${localDate}.${bundle && !meme.enabled ? "zip" : "png"}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setSaved(true);
    } catch {
      setDownloadError(
        "Chưa tạo được file tải xuống. Bốn ảnh vẫn được giữ lại, bạn hãy thử tải lại.",
      );
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }

  function restart() {
    if (exportingRef.current || printing) return;
    if (savedUrl.current) {
      URL.revokeObjectURL(savedUrl.current);
      savedUrl.current = null;
    }
    reset();
    setSaved(false);
    setDownloadError("");
    setConfirmRestart(false);
    if (meme.enabled) meme.newRound();
  }

  async function printMeme() {
    if (!meme.composite || exporting || printing) return;
    setPrinting(true);
    try {
      const image = new Image(); image.src = meme.composite.url;
      await image.decode();
      document.body.dataset.memePrint = "true";
      window.print();
    } catch {
      delete document.body.dataset.memePrint;
      setDownloadError("Chưa mở được bản in. Bạn có thể lưu PNG để in từ trình xem ảnh.");
    } finally { setPrinting(false); }
  }

  function chooseFrame(next: FrameId) {
    if (exportingRef.current || printing || frameId === next) return;
    setFrameId(next);
    setSaved(false);
    setDownloadError("");
  }
  useEffect(() => {
    const cleanupPrint = () => { delete document.body.dataset.memePrint; };
    window.addEventListener("afterprint", cleanupPrint);
    return () => { window.removeEventListener("afterprint", cleanupPrint); cleanupPrint(); };
  }, []);

  const actionLabel = meme.loading ? "Đang tải meme…" : meme.composing || ordinary.composing ? "Đang ghép ảnh…" : complete
    ? exporting
      ? "Đang tạo ảnh…"
      : "Lưu dải ảnh"
    : opening
      ? "Đang mở camera…"
      : taking
        ? "Đang chụp…"
        : reviewing
          ? photos.length === 3
            ? "Giữ & hoàn tất"
            : "Giữ & chụp tiếp"
          : !cameraReady
            ? phase === "idle"
              ? "Bật camera"
              : "Kết nối lại camera"
            : photos.length
              ? "Tiếp tục chụp"
              : "Chụp ảnh đầu tiên";
  const stageLabel = complete
    ? "Bốn khoảnh khắc của bạn"
    : taking
      ? `Đang chụp ảnh ${photos.length + 1} trên 4`
      : cameraReady
        ? "Camera đã sẵn sàng"
        : opening
          ? "Đang chờ camera"
          : "Camera của bạn";

  return (
    <div className="photobooth-page">
      <ChristmasSurround />
      <header className="site-header container">
        <Link className="wordmark" href="/" aria-label="Kokobooth, trang chủ">
          Kokobooth
        </Link>
        <div className="header-right">
          <a className="season-label" href="#strip-heading">
            <Icon name="sparkle" />
            Khung Giáng sinh
          </a>
          <details className="help">
            <summary>Cách chụp</summary>
            <div className="help-content">
              <h2>Mình chụp thế nào?</h2>
              <ol>
                <li>Bật camera và tìm góc thật xinh.</li>
                <li>Mỗi ảnh đếm 5 giây. Xem lại rồi giữ ảnh hoặc chụp lại.</li>
                <li>
                  Lưu dải ảnh có khung, từng ảnh riêng hoặc tất cả trong một
                  file ZIP.
                </li>
              </ol>
              <p>
                Ảnh chỉ nằm trong phiên này. Nhớ tải về trước khi đóng trang
                nhé.
              </p>
            </div>
          </details>
        </div>
      </header>

      <main className="container main-content" id="main">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">
            <span>Giữ lại một</span> <em>chút Noel.</em>
          </h1>
          <FestiveLights />
        </section>

        <div className="workbench">
          <ChristmasSnow />
          <section className="camera-section" aria-label="Khu vực chụp ảnh">
            <div className="region-heading camera-heading">
              <h2 className="visually-hidden">{stageLabel}</h2>
              <span className="capture-spec">
                <Icon name="timer" />5 giây mỗi ảnh
              </span>
            </div>

            <div className="camera-frame-wrap">
              <CameraSanta />
              <button
                type="button"
                className="beauty-toggle"
                data-testid="korean-beauty-toggle"
                aria-label="Korean Beauty"
                aria-pressed={beautyEnabled}
                aria-describedby="beauty-filter-note"
                title="Áp dụng cho camera và các lần chụp tiếp theo. Ảnh đã chụp giữ nguyên."
                onClick={() => setBeautyEnabled((enabled) => !enabled)}
              >
                <Icon name="sparkle" />
                <span>Bật màu</span>
                <span className="beauty-toggle-state" aria-hidden="true">
                  {beautyEnabled ? "Bật" : "Tắt"}
                </span>
              </button>
              <span id="beauty-filter-note" className="visually-hidden">
                Áp dụng cho camera và các lần chụp tiếp theo. Ảnh đã chụp giữ
                nguyên.
              </span>
              <div
                className={`camera-stage ${cameraReady ? "is-live" : ""} ${complete ? "is-complete" : ""}`}
                data-phase={phase}
              >
                <video
                  ref={videoRef}
                  className="camera-video"
                  style={{
                    filter: PHOTO_FILTER_PRESETS[activeFilter].fallbackFilter,
                  }}
                  poster="/camera-poster.svg"
                  autoPlay
                  playsInline
                  muted
                  aria-label="Camera xem trước, ảnh hiển thị như gương"
                  hidden={!cameraReady || reviewing}
                />
                <canvas
                  ref={previewRef}
                  className="camera-filter-preview"
                  data-preset={activeFilter}
                  hidden={!cameraReady || reviewing}
                  aria-hidden="true"
                />

                {complete && meme.enabled && meme.composite ? (
                  <div className="meme-camera-result">
                    <img src={meme.composite.url} width={meme.composite.width} height={meme.composite.height} alt="Thành phẩm gồm bốn ảnh của bạn bên trái và bốn meme bên phải" />
                  </div>
                ) : complete ? (
                  <div className="contact-sheet" aria-label="Bốn ảnh vừa chụp">
                    {photos.map((photo, index) => (
                      <figure key={photo.capturedAt}>
                        <img
                          src={photo.dataUrl}
                          width="920"
                          height="690"
                          alt={`Ảnh vừa chụp ${index + 1}`}
                        />
                        <figcaption>0{index + 1}</figcaption>
                      </figure>
                    ))}
                  </div>
                ) : pendingPhoto ? (
                  <div
                    className="photo-review"
                    aria-label={`Xem lại ảnh ${photos.length + 1} trên 4`}
                  >
                    <img
                      className="photo-review-image"
                      src={pendingPhoto.dataUrl}
                      alt={`Ảnh ${photos.length + 1} vừa chụp, chưa được giữ`}
                      width="1380"
                      height="1035"
                    />
                  </div>
                ) : (
                  !cameraReady && (
                    <div className="camera-empty">
                      <div
                        className="viewfinder-corners empty-viewfinder"
                        aria-hidden="true"
                      >
                        <i />
                        <i />
                        <i />
                        <i />
                      </div>
                      <div className="camera-symbol">
                        <Icon name="camera" />
                      </div>
                      <h3>
                        {opening
                          ? "Chờ bạn cho phép camera…"
                          : phase === "error"
                            ? "Mình thử lại nhé."
                            : "Góc nhỏ, kỷ niệm lớn."}
                      </h3>
                      <p>
                        {opening
                          ? "Trình duyệt sẽ hỏi quyền dùng camera của bạn."
                          : "Bật camera, rủ người thương vào khung hình."}
                      </p>
                      {!opening && (
                        <span className="empty-camera-note">
                          Ảnh của bạn sẽ hiện ở đây
                        </span>
                      )}
                    </div>
                  )
                )}

                {cameraReady && !reviewing && (
                  <>
                    <div className="viewfinder-corners" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                    <span
                      className="camera-treatment"
                      title={PHOTO_FILTER_PRESETS[activeFilter].name}
                    >
                      {beautyEnabled ? "Beauty" : "Trắng đen"}
                    </span>
                  </>
                )}
                {taking && (
                  <div className="countdown" aria-live="off">
                    <span
                      className="countdown-number"
                      key={`${photos.length}-${count}`}
                    >
                      {count}
                    </span>
                    <span>Ảnh {photos.length + 1} / 4</span>
                  </div>
                )}
                {phase === "paused" && cameraReady && (
                  <div className="paused-overlay">
                    <Icon name="pause" />
                    <span>Chút nữa mình chụp tiếp.</span>
                  </div>
                )}
              </div>
            </div>

            {reviewing && (
              <div className="review-decision" aria-labelledby="review-title">
                <h3 id="review-title">Giữ ảnh này nhé?</h3>
                <p>
                  Ảnh {photos.length + 1}/4. Chụp lại nếu bạn muốn đổi dáng.
                </p>
              </div>
            )}

            <div
              className={`camera-controls ${reviewing ? "is-reviewing" : ""}`}
            >
              <div
                className="capture-progress"
                aria-label={`Đã chụp ${photos.length} trên 4 ảnh`}
              >
                <ol>
                  {[0, 1, 2, 3].map((index) => (
                    <li
                      key={index}
                      className={
                        index < photos.length
                          ? "is-filled"
                          : (taking || reviewing) && index === photos.length
                            ? "is-current"
                            : ""
                      }
                    >
                      <span>
                        {index < photos.length ? (
                          <Icon name="check" />
                        ) : (
                          `0${index + 1}`
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
                <span>
                  {complete
                    ? "Đủ bốn khoảnh khắc rồi."
                    : reviewing
                      ? `Đã giữ ${photos.length}/4 ảnh.`
                      : "Bốn dáng, một câu chuyện."}
                </span>
              </div>
              <div
                className={`action-group ${reviewing ? "review-actions" : ""}`}
              >
                {reviewing && (
                  <button
                    type="button"
                    className="button button-secondary"
                    data-testid="retake-photo"
                    disabled={opening}
                    onClick={() =>
                      cameraReady ? void retakePhoto() : void openCamera()
                    }
                  >
                    <Icon name="refresh" />
                    {cameraReady ? "Chụp lại" : "Bật camera để chụp lại"}
                  </button>
                )}
                {(taking || (phase === "paused" && cameraReady)) && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={
                      taking ? "Tạm dừng chụp" : "Kết thúc phiên chụp"
                    }
                    onClick={() => (taking ? pause() : setConfirmRestart(true))}
                  >
                    <Icon name={taking ? "pause" : "close"} />
                  </button>
                )}
                <button
                  type="button"
                  className="button button-primary"
                  ref={keepButtonRef}
                  data-testid={reviewing ? "keep-photo" : undefined}
                  disabled={taking || opening || exporting || printing || waitingForMeme || waitingForStrip}
                  aria-busy={opening || exporting || meme.loading || meme.composing || ordinary.composing}
                  onClick={() =>
                    complete
                      ? void download()
                      : reviewing
                        ? void acceptPhoto()
                        : cameraReady
                          ? void start()
                          : void openCamera()
                  }
                >
                  <Icon
                    name={
                      complete ? "download" : reviewing ? "check" : "camera"
                    }
                  />
                  {actionLabel}
                </button>
              </div>
            </div>

            <div className="session-feedback" aria-live="polite" role="status">
              {message || downloadError || meme.error || ordinary.error ? (
                <p className="error-message">{downloadError || message || meme.error || ordinary.error}</p>
              ) : complete ? (
                <p>
                  {meme.composing || ordinary.composing
                    ? "Đang ghép đủ bốn ảnh vào khung…"
                    : saved
                    ? "File đã được gửi đến lượt tải của trình duyệt."
                    : "Dải ảnh đã sẵn sàng. Lưu một chút vui về máy nhé."}
                </p>
              ) : (
                <p>
                  <Icon name="lock" />
                  Ảnh ở lại trên thiết bị của bạn.
                </p>
              )}
              {ordinary.error && <button type="button" className="text-button" data-testid="strip-retry" onClick={ordinary.retry}>Ghép lại ảnh</button>}
            </div>
            <div className="meme-mode-controls">
              <button type="button" className="button meme-mode-button" data-testid="meme-mode-toggle"
                aria-pressed={meme.enabled}
                disabled={taking || opening || exporting || photos.length > 0 || reviewing}
                title={photos.length || reviewing ? "Chụp một dải mới trước khi đổi chế độ." : meme.enabled ? "Tắt chế độ Meme để chụp thường." : undefined}
                onClick={meme.toggle}>
                <Icon name="camera" />Chụp cùng Meme
              </button>
              {!taking && !opening && !reviewing && photos.length === 0 && <Link href="/remote" className="button meme-mode-button" data-testid="remote-mode-link">Chụp cùng bạn bè từ xa</Link>}
              {meme.enabled && <span className="meme-mode-note" role="status">{meme.loading ? "Đang tải 4 meme…" : meme.composing ? "Đang ghép đủ 8 ô…" : "Chế độ Meme · 4 ảnh + 4 meme"}</span>}
              {meme.enabled && meme.error && <button type="button" className="text-button" data-testid="meme-retry" onClick={meme.retry}>Thử lại</button>}
              {complete && meme.enabled && <button type="button" className="button button-secondary" data-testid="print-meme" disabled={!meme.composite || exporting || printing} onClick={() => void printMeme()}>In ảnh</button>}
            </div>
            <span className="visually-hidden" role="status" aria-live="polite">
              {reviewing
                ? `Ảnh ${photos.length + 1} đã chụp. Chọn giữ ảnh để tiếp tục hoặc chụp lại.`
                : taking
                  ? `Đang chụp ảnh ${photos.length + 1} trên 4.`
                  : complete
                    ? "Đã giữ đủ bốn ảnh. Bạn có thể tải dải ảnh, từng ảnh hoặc tất cả."
                    : ""}
            </span>

            {opening && (
              <button
                type="button"
                className="text-button"
                onClick={cancelOpening}
              >
                Hủy mở camera
              </button>
            )}
            {complete && !meme.enabled && (
              <section
                className="download-options"
                aria-labelledby="download-heading"
              >
                <div className="download-heading">
                  <div>
                    <h3 id="download-heading">Lưu thêm từng khoảnh khắc</h3>
                    <p>Ảnh riêng giữ nguyên bộ lọc và chất lượng đã chụp.</p>
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    data-testid="download-all"
                    disabled={exporting || printing || waitingForStrip}
                    aria-busy={exporting}
                    onClick={() => void download(true)}
                  >
                    <Icon name="download" />
                    Lưu tất cả (.zip)
                  </button>
                </div>
                <p className="bundle-note">
                  File ZIP gồm dải ảnh có khung và 4 ảnh riêng.
                </p>
                <ol className="photo-downloads">
                  {photos.map((photo, index) => (
                    <li key={photo.capturedAt}>
                      <a
                        className="photo-download"
                        data-testid={`download-photo-${index + 1}`}
                        href={photo.dataUrl}
                        download={`kokobooth-anh-${String(index + 1).padStart(2, "0")}-${photo.capturedAt}.png`}
                        aria-label={`Tải ảnh ${index + 1} riêng, định dạng PNG`}
                      >
                        <img
                          src={photo.dataUrl}
                          width="96"
                          height="72"
                          alt=""
                        />
                        <span>Ảnh 0{index + 1}</span>
                        <Icon name="download" />
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {complete && !confirmRestart && (
              <button
                type="button"
                className="text-button retake-button"
                disabled={exporting || printing}
                onClick={() => setConfirmRestart(true)}
              >
                <Icon name="refresh" />
                Chụp một dải mới
              </button>
            )}
            {confirmRestart && (
              <div className="restart-confirmation">
                <p>
                  Chụp lại sẽ xóa ảnh trong phiên này. Bạn đã lưu ảnh cần giữ
                  chưa?
                </p>
                <div>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={exporting || printing}
                    onClick={() => setConfirmRestart(false)}
                  >
                    Giữ ảnh hiện tại
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={exporting || printing}
                    onClick={restart}
                  >
                    Chụp lại
                  </button>
                </div>
              </div>
            )}
          </section>

          <aside className="strip-section" aria-labelledby="strip-heading">
            <ChristmasSnow betweenSections />
            <div className="region-heading frame-heading">
              <h2 id="strip-heading" className="visually-hidden">Chọn khung ảnh</h2>
              <div className="frame-options" role="group" aria-label="Chọn khung ảnh">
                {FRAME_OPTIONS.map((frame, index) => (
                  <button key={frame.id} type="button" className="frame-option"
                    data-testid={`frame-option-${index + 1}`} aria-pressed={frameId === frame.id}
                    title={frame.description} disabled={exporting || printing}
                    onClick={() => chooseFrame(frame.id)}>{frame.label}</button>
                ))}
              </div>
              <span className="photo-count">{photos.length}/4</span>
            </div>
            <div className="strip-mat">
              {meme.enabled && meme.composite ? <img className="strip-artwork meme-artwork" data-testid="meme-composite-preview" data-frame-id={frameId} data-meme-ids={meme.selected.map((item) => item.id).join(",")} src={meme.composite.url} width={meme.composite.width} height={meme.composite.height} alt="Dải ảnh hoàn chỉnh 2 cột 4 hàng, cùng ảnh được tải và in" /> : ordinary.composite ? <img
                className="strip-artwork"
                data-testid="strip-composite-preview"
                data-frame-id={frameId}
                src={ordinary.composite.url}
                width={ordinary.composite.width}
                height={ordinary.composite.height}
                alt="Dải ảnh hoàn chỉnh gồm bốn ảnh của bạn, cùng ảnh được tải xuống"
              /> : <div
                className={`strip-artwork ${meme.enabled ? "meme-artwork" : ""}`}
                data-testid="strip-preview"
                data-frame-id={frameId}
                data-meme-ids={meme.enabled ? meme.selected.map((item) => item.id).join(",") : undefined}
                dangerouslySetInnerHTML={{ __html: meme.enabled ? memeStrip : strip }}
              />}
              <span className="mat-caption">Một mùa vui để giữ.</span>
            </div>
            <div className="frame-caption">
              <span>{FRAME_OPTIONS.find((frame) => frame.id === frameId)?.description}</span>
            </div>
          </aside>
        </div>
        <noscript>
          <p className="noscript-note">
            Hãy bật JavaScript để sử dụng camera và tạo dải ảnh. Ảnh được xử lý
            trên thiết bị của bạn.
          </p>
        </noscript>
      </main>

      <footer className="site-footer container">
        <span></span>
        <span>Made by Koko and maahh G codex</span>
      </footer>
      {meme.enabled && meme.composite && <section className="meme-print-sheet" aria-hidden="true">
        <img data-testid="meme-print-image" data-frame-id={frameId} src={meme.composite.url} width={meme.composite.width} height={meme.composite.height} alt="Dải ảnh cùng Meme, 8 ô" />
      </section>}
    </div>
  );
}
