/* ── Date Formatting ─────────────────────────────────────── */

export const formatLandingDate = (value: string) => {
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(value));
  } catch {
    return value;
  }
};

export const formatEventCaseDate = (dateStr: string) => {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }

  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const partValue = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${partValue("year")}.${partValue("month")}.${partValue("day")} (${partValue("weekday")})`;
};

/* ── Poster Themes ───────────────────────────────────────── */

export const POSTER_THEMES = [
  { bg: "from-[#eefaf3] to-[#dcf4e9]", accent: "bg-[#9fe3c3]/45", text: "text-[#10241d]", sub: "text-[#0b6847]", date: "text-[#355448]", badge: "bg-[#0f7a53] text-white" },
  { bg: "from-[#eef7f7] to-[#dfeff0]", accent: "bg-[#9bd5d6]/45", text: "text-[#10241d]", sub: "text-[#0e6068]", date: "text-[#345357]", badge: "bg-[#0e6068] text-white" },
  { bg: "from-[#f4fae8] to-[#e5f4cc]", accent: "bg-[#bfe482]/45", text: "text-[#142614]", sub: "text-[#366418]", date: "text-[#3e582a]", badge: "bg-[#366418] text-white" },
  { bg: "from-[#fdf6ea] to-[#fae9ce]", accent: "bg-[#f3c686]/45", text: "text-[#291d11]", sub: "text-[#924a08]", date: "text-[#63482c]", badge: "bg-[#924a08] text-white" },
] as const;

export type PosterTheme = (typeof POSTER_THEMES)[number];

/* ── Fixed Event Cases ───────────────────────────────────── */

export type EventCaseAttendeeScale = "50" | "80" | "100" | "200" | "200+";

export const EVENT_CASE_ATTENDEE_SCALE_LABELS: Record<EventCaseAttendeeScale, string> = {
  "50": "50명 규모",
  "80": "약 80명 규모",
  "100": "100명 규모",
  "200": "200명 규모",
  "200+": "200명+ 규모",
};

export type EventCase = {
  id: string;
  name: string;
  startAt: string;
  place: string;
  organizerMeta: string;
  attendeeScale: EventCaseAttendeeScale;
  tags: string[];
};

export const EVENT_CASES: EventCase[] = [
  {
    id: "codex-skillathon-meetup-2026",
    name: "Codex Skillathon Meetup",
    startAt: "2026-05-16T00:00:00+09:00",
    place: "비공개",
    organizerMeta: "Search OS 주최 · Codex Ambassador 지원",
    attendeeScale: "80",
    tags: ["Codex", "AI 자동화", "Skillathon"],
  },
  {
    id: "3rd-product-dna-open-forum",
    name: "2025 Product DNA Open Forum",
    startAt: "2025-10-25T00:00:00+09:00",
    place: "한빛미디어 리더스홀",
    organizerMeta: "가짜연구소 주최",
    attendeeScale: "100",
    tags: ["인과추론", "프로덕트 분석", "데이터 분석가"],
  },
  {
    id: "korea-business-experimentation-symposium-2025",
    name: "Korea Business Experimentation Symposium 2025",
    startAt: "2025-07-12T00:00:00+09:00",
    place: "고려대학교 LG-POSCO 경영관",
    organizerMeta: "한국경영정보학회 주최",
    attendeeScale: "100",
    tags: ["비즈니스 실험", "데이터 분석", "연구자"],
  },
  {
    id: "10th-pseudocon",
    name: "PseudoCon 2025",
    startAt: "2025-05-17T00:00:00+09:00",
    place: "서울창업허브 공덕 10층",
    organizerMeta: "가짜연구소 주최",
    attendeeScale: "200+",
    tags: ["AI/DS", "오픈소스", "개발자"],
  },
];
