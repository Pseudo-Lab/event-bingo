import type { AdminEventStatus } from "../Admin/adminTypes";

export type ShareScheduleMeta = {
  primaryBadge: string;
  primaryTone: "emerald" | "neutral";
  entryBadge: string;
  entryTone: "emerald" | "amber" | "neutral";
  headlineReady: string;
  headlineDefault: string;
  description: string;
};

export function getShareScheduleMeta(
  status: AdminEventStatus,
  eventName: string,
  restrictBeforeStart: boolean,
  isCreatedBanner: boolean,
): ShareScheduleMeta {
  const titleBase = eventName.trim() || "행사";
  if (status === "ended") {
    return {
      primaryBadge: "종료된 행사",
      primaryTone: "neutral",
      entryBadge: "신규 입장 마감",
      entryTone: "neutral",
      headlineReady: `${titleBase} 기록 안내 및 통계`,
      headlineDefault: `${titleBase} 기록 안내 및 통계`,
      description:
        "종료된 행사입니다. 참가자는 기존 참여 기록과 보드를 다시 확인할 수 있으며, 신규 참가 및 교환은 마감되었습니다.",
    };
  }
  if (status === "scheduled") {
    return {
      primaryBadge: isCreatedBanner ? "행사가 개설되었습니다" : "진행 예정 행사",
      primaryTone: "emerald",
      entryBadge: restrictBeforeStart
        ? "시작 시각부터 입장 가능"
        : "시작 전 미리 입장 가능",
      entryTone: restrictBeforeStart ? "amber" : "neutral",
      headlineReady: isCreatedBanner
        ? "참가자 링크와 현장 QR이 준비되었습니다"
        : `${titleBase} 참가자 초대 및 운영`,
      headlineDefault: isCreatedBanner
        ? "행사 개설을 완료했습니다"
        : `${titleBase} 참가자 초대 및 운영`,
      description: restrictBeforeStart
        ? "행사 시작 전에는 참가 페이지에 카운트다운이 표시됩니다. 시작 시각 이후 Google 로그인으로 참여할 수 있습니다."
        : "행사장 안내 화면이나 공지에 아래 링크를 공유하면, 참가자가 일정에 따라 Google 로그인으로 참여할 수 있습니다.",
    };
  }
  return {
    primaryBadge: isCreatedBanner ? "행사가 개설되었습니다" : "진행 중인 행사",
    primaryTone: "emerald",
    entryBadge: "입장 가능",
    entryTone: "emerald",
    headlineReady: isCreatedBanner
      ? "참가자 링크와 현장 QR이 준비되었습니다"
      : `${titleBase} 참가자 초대 및 운영`,
    headlineDefault: isCreatedBanner
      ? "행사 개설을 완료했습니다"
      : `${titleBase} 참가자 초대 및 운영`,
    description:
      "행사장 안내 화면이나 공지에 아래 링크와 QR을 배치하면 참가자가 Google 로그인 후 참여할 수 있습니다.",
  };
}
