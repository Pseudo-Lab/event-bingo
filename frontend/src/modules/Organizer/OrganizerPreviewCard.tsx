import { CalendarIcon, MapPinIcon, UsersIcon } from "../../components/AppIcons";

type OrganizerPreviewProps = {
  eventName: string;
  eventTeam: string;
  location: string;
  startAt: string;
  boardSize: 3 | 4 | 5;
  bingoMissionCount: number;
  gameMode: "individual" | "team";
  teamSize: number;
  restrictBeforeStart: boolean;
  keywords: string[];
};

const formatPreviewStart = (startAt: string) => {
  if (!startAt) return "일정 미정";
  const parsed = new Date(startAt);
  if (Number.isNaN(parsed.getTime())) return startAt;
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

export function OrganizerPreviewCard({
  eventName,
  eventTeam,
  location,
  startAt,
  boardSize,
  bingoMissionCount,
  gameMode,
  teamSize,
  restrictBeforeStart,
  keywords,
}: OrganizerPreviewProps) {
  const totalCells = boardSize * boardSize;
  const cells = Array.from({ length: totalCells }, (_, index) => {
    return keywords[index] || `키워드 ${index + 1}`;
  });
  const gridColsClass =
    boardSize === 3 ? "grid-cols-3" : boardSize === 4 ? "grid-cols-4" : "grid-cols-5";

  return (
    <aside className="renewal-sticky">
      <div className="renewal-card renewal-card--tonal space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold text-[#0f7a53]">참가자 보드 미리보기</p>
            <h2 className="mt-0.5 text-lg font-extrabold text-[#10241d]">
              {eventName.trim() || "행사 이름을 입력하세요"}
            </h2>
          </div>
          <span className="renewal-badge tabular-nums">
            {boardSize}×{boardSize} · {bingoMissionCount}줄
          </span>
        </div>

        <div className="space-y-1.5 rounded-2xl border border-[#10382a]/10 bg-white px-3.5 py-3 text-xs font-bold text-[#395248]">
          <div className="flex items-center gap-1.5">
            <UsersIcon className="h-3.5 w-3.5 text-[#0f7a53]" />
            <span>
              {eventTeam.trim() || "운영팀"} ·{" "}
              {gameMode === "team" ? `팀전 (${teamSize}명)` : "개인전"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 tabular-nums">
            <CalendarIcon className="h-3.5 w-3.5 text-[#0f7a53]" />
            <span>{formatPreviewStart(startAt)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPinIcon className="h-3.5 w-3.5 text-[#0f7a53]" />
            <span className="truncate">{location.trim() || "행사 장소를 입력하세요"}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#0f7a53]/15 bg-[#ebf5ef] p-3">
          <div className={`grid gap-1.5 ${gridColsClass}`}>
            {cells.map((word, index) => {
              const isHighlighted = index < boardSize;
              return (
                <div
                  key={`${index}-${word}`}
                  className={`flex aspect-square items-center justify-center rounded-xl border p-1 text-center text-[11px] font-bold leading-tight break-keep ${
                    isHighlighted
                      ? "border-[#0f7a53] bg-[#0f7a53] text-white shadow-[0_3px_8px_rgba(15,122,83,0.2)]"
                      : "border-[#c7dfd2] bg-white text-[#10241d]"
                  }`}
                >
                  <span className="line-clamp-2 overflow-hidden">{word}</span>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs leading-5 text-[#435b52]">
          {restrictBeforeStart
            ? "시작 시각 이전에는 대기 카운트다운 화면이 표시됩니다."
            : "참가 링크로 입장하면 바로 이름을 정하고 키워드를 선택할 수 있습니다."}
        </p>
      </div>
    </aside>
  );
}
