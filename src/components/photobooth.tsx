"use client";

/* eslint-disable @next/next/no-img-element -- In-memory camera images must stay local and bypass image optimization. */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePhotobooth } from "@/hooks/use-photobooth";
import { useFilteredPreview } from "@/hooks/use-filtered-preview";
import { createStripSvg, exportStrip } from "@/lib/frame";
import {
  DEFAULT_PHOTO_FILTER,
  PHOTO_FILTER_PRESETS,
} from "@/lib/photo-processing";
import { Icon } from "./icon";
import { FestiveLights } from "./festive-lights";
import {
  CameraSanta,
  ChristmasSnow,
  ChristmasSurround,
} from "./christmas-surround";

export function Photobooth() {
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
  } = usePhotobooth();
  const previewRef = useRef<HTMLCanvasElement>(null);
  useFilteredPreview(videoRef, previewRef, cameraReady && !pendingPhoto, DEFAULT_PHOTO_FILTER);
  const [exporting, setExporting] = useState(false);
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
  const strip = useMemo(() => createStripSvg(photos), [photos]);
  const complete = phase === "complete";
  const taking = phase === "countdown";
  const opening = phase === "opening";
  const reviewing = Boolean(pendingPhoto);
  useEffect(() => {
    if (phase === "review") keepButtonRef.current?.focus({ preventScroll: true });
  }, [phase, pendingPhoto]);

  async function download(bundle = false) {
    if (exportingRef.current || photos.length !== 4) return;
    exportingRef.current = true;
    setExporting(true);
    setDownloadError("");
    try {
      const blob = bundle
        ? await (await import("@/lib/photo-download")).exportPhotoBundle(photos)
        : await exportStrip(photos);
      if (savedUrl.current) URL.revokeObjectURL(savedUrl.current);
      const url = URL.createObjectURL(blob);
      savedUrl.current = url;
      const link = document.createElement("a");
      link.href = url;
      const today = new Date();
      const localDate = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
      ].join("-");
      link.download = `kokobooth-noel-${localDate}.${bundle ? "zip" : "png"}`;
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
    if (savedUrl.current) {
      URL.revokeObjectURL(savedUrl.current);
      savedUrl.current = null;
    }
    reset();
    setSaved(false);
    setDownloadError("");
    setConfirmRestart(false);
  }

  const actionLabel = complete
    ? exporting
      ? "Đang tạo ảnh…"
      : "Lưu dải ảnh"
    : opening
      ? "Đang mở camera…"
      : taking
        ? "Đang chụp…"
        : reviewing
          ? photos.length === 3 ? "Giữ & hoàn tất" : "Giữ & chụp tiếp"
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
                <li>Lưu dải ảnh có khung, từng ảnh riêng hoặc tất cả trong một file ZIP.</li>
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
              <div
                className={`camera-stage ${cameraReady ? "is-live" : ""} ${complete ? "is-complete" : ""}`}
                data-phase={phase}
              >
                <video
                  ref={videoRef}
                  className="camera-video"
                  style={{
                    filter:
                      PHOTO_FILTER_PRESETS[DEFAULT_PHOTO_FILTER].fallbackFilter,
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
                  data-preset={DEFAULT_PHOTO_FILTER}
                  hidden={!cameraReady || reviewing}
                  aria-hidden="true"
                />

                {complete ? (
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
                  <div className="photo-review" aria-label={`Xem lại ảnh ${photos.length + 1} trên 4`}>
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
                      title={PHOTO_FILTER_PRESETS[DEFAULT_PHOTO_FILTER].name}
                    >
                      Trắng đen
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
                <p>Ảnh {photos.length + 1}/4. Chụp lại nếu bạn muốn đổi dáng.</p>
              </div>
            )}

            <div className={`camera-controls ${reviewing ? "is-reviewing" : ""}`}>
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
                    : reviewing ? `Đã giữ ${photos.length}/4 ảnh.` : "Bốn dáng, một câu chuyện."}
                </span>
              </div>
              <div className={`action-group ${reviewing ? "review-actions" : ""}`}>
                {reviewing && (
                  <button
                    type="button"
                    className="button button-secondary"
                    data-testid="retake-photo"
                    disabled={opening}
                    onClick={() => cameraReady ? void retakePhoto() : void openCamera()}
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
                  disabled={taking || opening || exporting}
                  aria-busy={opening || exporting}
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
                  <Icon name={complete ? "download" : reviewing ? "check" : "camera"} />
                  {actionLabel}
                </button>
              </div>
            </div>

            <div className="session-feedback" aria-live="polite" role="status">
              {message || downloadError ? (
                <p className="error-message">{downloadError || message}</p>
              ) : complete ? (
                <p>
                  {saved
                    ? "File đã được gửi đến lượt tải của trình duyệt."
                    : "Dải ảnh đã sẵn sàng. Lưu một chút vui về máy nhé."}
                </p>
              ) : (
                <p>
                  <Icon name="lock" />
                  Ảnh ở lại trên thiết bị của bạn.
                </p>
              )}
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
            {complete && (
              <section className="download-options" aria-labelledby="download-heading">
                <div className="download-heading">
                  <div>
                    <h3 id="download-heading">Lưu thêm từng khoảnh khắc</h3>
                    <p>Ảnh riêng giữ nguyên bộ lọc và chất lượng đã chụp.</p>
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    data-testid="download-all"
                    disabled={exporting}
                    aria-busy={exporting}
                    onClick={() => void download(true)}
                  >
                    <Icon name="download" />Lưu tất cả (.zip)
                  </button>
                </div>
                <p className="bundle-note">File ZIP gồm dải ảnh có khung và 4 ảnh riêng.</p>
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
                        <img src={photo.dataUrl} width="96" height="72" alt="" />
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
                disabled={exporting}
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
                    disabled={exporting}
                    onClick={() => setConfirmRestart(false)}
                  >
                    Giữ ảnh hiện tại
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={exporting}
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
            <div className="region-heading">
              <h2 id="strip-heading">Dải ảnh của bạn</h2>
              <span className="photo-count">{photos.length}/4</span>
            </div>
            <div className="strip-mat">
              <div
                className="strip-artwork"
                data-testid="strip-preview"
                dangerouslySetInnerHTML={{ __html: strip }}
              />
              <span className="mat-caption">Một mùa vui để giữ.</span>
            </div>
            <div className="frame-caption">
              <span>Khung Giáng sinh</span>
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
    </div>
  );
}
