import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import QRCode from "qrcode";
import faviconUrl from "/favicon.svg";
import { getEventHomePath } from "../../config/eventProfiles";
import { useEventProfile } from "../../hooks/useEventProfile";
import "./EventProjectorPage.css";

export default function EventProjectorPage() {
  const { eventSlug } = useParams();
  const { eventProfile, loadState } = useEventProfile(eventSlug);
  const [qrSrc, setQrSrc] = useState("");
  const [qrError, setQrError] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [fullscreenError, setFullscreenError] = useState(false);
  const shareUrl = new URL(getEventHomePath(eventSlug), window.location.origin).href;
  const eventName = eventProfile.subTitle;

  useEffect(() => {
    let active = true;
    setQrSrc("");
    setQrError(false);
    if (loadState !== "ready") return;

    void QRCode.toString(shareUrl, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 4,
      color: { dark: "#10241d", light: "#ffffff" },
    }).then((svg) => {
      if (active) setQrSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }).catch(() => {
      if (active) setQrError(true);
    });
    return () => { active = false; };
  }, [loadState, shareUrl]);

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = async () => {
    setFullscreenError(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError(true);
    }
  };

  const unavailable = loadState === "error" || loadState === "not_found" || qrError;

  return (
    <section className="event-projector" aria-label="현장 안내 화면">
      <header className="event-projector__header">
        <div className="event-projector__brand">
          <img src={faviconUrl} width={32} height={32} alt="" />
          <span>Bingo Networking</span>
        </div>
        <button type="button" className="event-projector__fullscreen" onClick={() => void toggleFullscreen()}>
          {fullscreen ? "전체 화면 종료" : "전체 화면"}
        </button>
        {!unavailable && loadState === "ready" && <h1>{eventName}</h1>}
      </header>

      {fullscreenError && (
        <p role="alert" className="event-projector__fullscreen-error">
          전체 화면으로 전환하지 못했습니다. 브라우저의 전체 화면 기능을 이용해 주세요.
        </p>
      )}

      {unavailable ? (
        <div className="event-projector__state" role="alert">
          <h1>{loadState === "not_found" ? "행사를 찾을 수 없습니다." : "현장 안내 화면을 준비하지 못했습니다."}</h1>
          <p>행사 링크를 확인해 주세요.</p>
          {loadState !== "not_found" && (
            <button type="button" className="event-projector__fullscreen" onClick={() => window.location.reload()}>
              다시 시도
            </button>
          )}
        </div>
      ) : loadState !== "ready" ? (
        <div className="event-projector__state" role="status">행사 정보를 불러오고 있습니다…</div>
      ) : (
        <div className="event-projector__content">
          <div className="event-projector__intro">
            <p className="event-projector__description">관심사를 나누고, 빙고를 채워보세요.</p>
            <iframe
              className="event-projector__motion"
              src="/motion/bingo-home-motion.html"
              title="빙고 사용법 모션그래픽"
            />
            <ol className="event-projector__steps" aria-label="참가 순서">
              <li><span>1</span>Google 로그인</li>
              <li><span>2</span>이름·관심사 선택</li>
              <li><span>3</span>빙고 시작</li>
            </ol>
          </div>

          <figure className="event-projector__qr">
            <figcaption>
              <strong>스캔하고 행사에 참여하세요</strong>
            </figcaption>
            {qrSrc ? (
              <img src={qrSrc} alt={`${eventName} 참가 QR 코드`} />
            ) : (
              <div className="event-projector__qr-loading" role="status">QR을 준비하고 있습니다…</div>
            )}
          </figure>
        </div>
      )}

    </section>
  );
}
