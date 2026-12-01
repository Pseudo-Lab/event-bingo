import { describe, expect, it } from "vitest";
import { getShareScheduleMeta } from "./eventShareScheduleMeta";

describe("getShareScheduleMeta", () => {
  it("marks ended events as closed to new participants even if pre-start restriction was off", () => {
    const meta = getShareScheduleMeta("ended", "종료된 네트워킹", false, true);

    expect(meta.primaryBadge).toBe("종료된 행사");
    expect(meta.entryBadge).toBe("신규 입장 마감");
    expect(meta.headlineDefault).toBe("종료된 네트워킹 기록 안내 및 통계");
    expect(meta.headlineReady).toBe("종료된 네트워킹 기록 안내 및 통계");
    expect(meta.description).toContain("신규 참가 및 교환은 마감");
    expect(meta.description).not.toContain("입장 가능");
  });

  it("shows countdown-qualified entry guidance for scheduled events with pre-start restriction", () => {
    const meta = getShareScheduleMeta("scheduled", "사전 제한 밋업", true, false);

    expect(meta.primaryBadge).toBe("진행 예정 행사");
    expect(meta.entryBadge).toBe("시작 시각부터 입장 가능");
    expect(meta.description).toContain("카운트다운");
    expect(meta.description).toContain("시작 시각 이후");
  });

  it("shows schedule-qualified guidance when scheduled event permits early entry", () => {
    const meta = getShareScheduleMeta("scheduled", "사전 입장 밋업", false, false);

    expect(meta.primaryBadge).toBe("진행 예정 행사");
    expect(meta.entryBadge).toBe("시작 전 미리 입장 가능");
    expect(meta.description).toContain("일정에 따라");
  });

  it("distinguishes default and ready headlines for newly created active events", () => {
    const meta = getShareScheduleMeta("in_progress", "신규 행사", false, true);

    expect(meta.primaryBadge).toBe("행사가 개설되었습니다");
    expect(meta.entryBadge).toBe("입장 가능");
    expect(meta.headlineDefault).toBe("행사 개설을 완료했습니다");
    expect(meta.headlineReady).toBe("참가자 링크와 현장 QR이 준비되었습니다");
  });
});
