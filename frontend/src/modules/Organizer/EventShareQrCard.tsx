import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import type { AdminEventStatus } from "../Admin/adminTypes";
import { getShareScheduleMeta } from "./eventShareScheduleMeta";
import {
  BarChartIcon,
  CalendarIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  MapPinIcon,
} from "../../components/AppIcons";

type EventShareQrCardProps = {
  eventId: number;
  slug: string;
  eventName: string;
  location: string;
  startAt: string;
  endAt: string;
  status: AdminEventStatus;
  restrictBeforeStart: boolean;
  isCreatedBanner?: boolean;
};

const formatDateTimeKst = (value: string) => {
  if (!value) return "일정 미정";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(parsed)} KST`;
};

export function EventShareQrCard({
  eventId,
  slug,
  eventName,
  location,
  startAt,
  endAt,
  status,
  restrictBeforeStart,
  isCreatedBanner = false,
}: EventShareQrCardProps) {
  const [qrState, setQrState] = useState<"loading" | "ready" | "error">("loading");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrAttempt, setQrAttempt] = useState(0);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const sharePath = `/event/${slug}`;
  const shareUrl =
    typeof window !== "undefined" ? `${window.location.origin}${sharePath}` : sharePath;
  const meta = getShareScheduleMeta(
    status,
    eventName,
    restrictBeforeStart,
    isCreatedBanner,
  );

  useEffect(() => {
    let active = true;
    setQrState("loading");
    setQrDataUrl("");

    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: "#0f3a2b",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrState("ready");
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl("");
          setQrState("error");
        }
      });
    return () => {
      active = false;
    };
  }, [shareUrl, qrAttempt]);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopyState("copied");
      window.setTimeout(() => {
        setCopyState((current) => (current === "copied" ? "idle" : current));
      }, 2500);
    } catch {
      setCopyState("error");
    }
  };

  const entryBadgeClass =
    meta.entryTone === "amber"
      ? "renewal-badge renewal-badge--amber"
      : meta.entryTone === "emerald"
        ? "renewal-badge"
        : "renewal-badge renewal-badge--neutral";

  return (
    <section
      className="renewal-card renewal-card--tonal mb-6"
      aria-label="참가 링크 및 QR 공유"
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_216px] md:items-center">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                meta.primaryTone === "neutral"
                  ? "renewal-badge renewal-badge--neutral"
                  : "renewal-badge"
              }
            >
              {meta.primaryBadge}
            </span>
            <span className={entryBadgeClass}>{meta.entryBadge}</span>
          </div>

          <div>
            <h2 className="text-xl font-extrabold text-[#10241d]">
              {qrState === "ready" ? meta.headlineReady : meta.headlineDefault}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#435b52]">
              {meta.description}
            </p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-[#395248] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <CalendarIcon className="h-4 w-4 text-[#0f7a53]" />
              <span>
                {formatDateTimeKst(startAt)} ~ {formatDateTimeKst(endAt)}
              </span>
            </span>
            {location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPinIcon className="h-4 w-4 text-[#0f7a53]" />
                <span>{location}</span>
              </span>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex flex-col gap-2 rounded-2xl border border-[#10382a]/12 bg-white p-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="참가자 초대 전체 URL"
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-xl border border-[#10382a]/10 bg-[#f7faf8] px-3 py-2 font-mono text-xs font-bold text-[#10241d] focus-visible:border-[#0f7a53] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]/20 sm:text-sm"
              />
              <button
                type="button"
                className="renewal-btn secondary shrink-0 px-4 text-sm"
                onClick={() => void handleCopy()}
              >
                {copyState === "copied" ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-[#0f7a53]" />
                    <span>복사됨</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-4 w-4" />
                    <span>링크 복사</span>
                  </>
                )}
              </button>
            </div>
            {copyState === "copied" ? (
              <p role="status" className="text-xs font-bold text-[#0f7a53]">
                참가자 초대 링크를 클립보드에 복사했습니다.
              </p>
            ) : null}
            {copyState === "error" ? (
              <p role="alert" className="text-xs font-bold text-[#912018]">
                클립보드에 복사하지 못했습니다. 위 입력칸의 전체 URL을 선택해 직접 복사해 주세요.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              className="renewal-link text-sm"
              to={sharePath}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>참가 페이지 열기</span>
              <ExternalLinkIcon className="h-4 w-4" />
            </Link>
            <Link
              className="renewal-btn secondary text-sm"
              to={`/admin/events/${eventId}/dashboard`}
            >
              <BarChartIcon className="h-4 w-4 text-[#0f7a53]" />
              <span>통계 · 참가자 현황</span>
            </Link>
            {qrState === "ready" && qrDataUrl ? (
              <a
                href={qrDataUrl}
                download={`${slug || "event"}-qr.png`}
                className="renewal-btn secondary text-sm"
              >
                <DownloadIcon className="h-4 w-4" />
                <span>QR 이미지 저장</span>
              </a>
            ) : null}
          </div>
        </div>

        <div
          role="group"
          aria-label="현장 스캔용 QR"
          className="flex flex-col items-center justify-center rounded-2xl border border-[#10382a]/10 bg-white p-4 shadow-[0_6px_18px_rgba(15,58,43,0.06)]"
        >
          {qrState === "ready" && qrDataUrl ? (
            <>
              <img
                src={qrDataUrl}
                alt={`${eventName || "행사"} 참가 QR 코드`}
                className="h-36 w-36 rounded-xl"
              />
              <span className="mt-2.5 text-xs font-extrabold text-[#395248]">
                현장 스캔용 QR
              </span>
            </>
          ) : qrState === "error" ? (
            <div
              role="alert"
              className="flex min-h-[10.5rem] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-[#fecdca] bg-[#fef3f2] p-3 text-center"
            >
              <p className="text-xs font-extrabold leading-5 text-[#912018]">
                QR 코드를 생성하지 못했습니다.
              </p>
              <button
                type="button"
                className="renewal-btn secondary min-h-[36px] px-3 text-xs"
                onClick={() => setQrAttempt((attempt) => attempt + 1)}
              >
                QR 다시 생성
              </button>
            </div>
          ) : (
            <div
              role="status"
              className="grid h-36 w-36 place-items-center rounded-xl bg-[#f3f7f4] text-xs font-bold text-[#526a61]"
            >
              QR 생성 중…
            </div>
          )}
          <Link
            className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#c7dfd2] px-3 py-2 text-xs font-extrabold text-[#10241d] transition-colors hover:bg-[#f5faf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]"
            to={`${sharePath}/projector`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>현장 안내 화면 열기</span>
            <ExternalLinkIcon className="h-4 w-4 shrink-0" />
          </Link>
        </div>
      </div>
    </section>
  );
}
