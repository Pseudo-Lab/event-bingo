import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  GoogleLogoMark,
  GridIcon,
  MapPinIcon,
  PlusIcon,
  SlidersIcon,
  UsersIcon,
  XIcon,
} from "../../components/AppIcons";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { Textarea } from "../../components/ui/textarea";
import {
  getAdminEventDetail,
  getAdminEvents,
  getAdminMe,
  updateAdminEvent,
  type AdminEventUpsertInput,
} from "../../api/admin_api";
import { getApiBaseUrl } from "../../lib/apiBase";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "../../lib/supabaseClient";
import { clearAdminSession, setAdminSession } from "../../utils/adminSession";
import type { AdminEvent, AdminSession } from "../Admin/adminTypes";
import {
  buildAutoFilledKeywordList,
  buildEventKeywordPresetKeywords,
  getEventKeywordPresetDefinitions,
} from "../Admin/adminKeywordUtils";
import { EventShareQrCard } from "./EventShareQrCard";
import { OrganizerPreviewCard } from "./OrganizerPreviewCard";
import OrganizerShell from "./OrganizerShell";

type Form = {
  name: string;
  location: string;
  eventTeam: string;
  startAt: string;
  endAt: string;
  adminEmail: string;
  boardSize: 3 | 4 | 5;
  bingoMissionCount: number;
  expectedAttendeeCount: string;
  restrictBeforeStart: boolean;
  englishSupportEnabled: boolean;
  keywords: string;
  keywordTranslations: Record<string, string>;
  gameMode: "individual" | "team";
  teamSize: number;
};
type Draft = {
  id: string;
  content: Form;
  revision: number;
  published_event_id: number | null;
  updated_at: string;
};
const emptyForm = (email: string): Form => ({
  name: "",
  location: "",
  eventTeam: "",
  startAt: "",
  endAt: "",
  adminEmail: email,
  boardSize: 4,
  bingoMissionCount: 3,
  expectedAttendeeCount: "",
  restrictBeforeStart: true,
  englishSupportEnabled: false,
  keywords: "",
  keywordTranslations: {},
  gameMode: "individual",
  teamSize: 1,
});
const wordsOf = (form: Form) => [
  ...new Set(
    form.keywords
      .split("\n")
      .map((w) => w.trim())
      .filter(Boolean),
  ),
];
const localKst = (date: string) =>
  new Date(new Date(date).getTime() + 9 * 3600000).toISOString().slice(0, 16);
const fromEvent = (event: AdminEvent): Form => ({
  ...emptyForm(event.adminEmail),
  name: event.name,
  location: event.location,
  eventTeam: event.eventTeam,
  startAt: localKst(event.startAt),
  endAt: localKst(event.endAt),
  boardSize: event.boardSize,
  bingoMissionCount: event.bingoMissionCount,
  expectedAttendeeCount: event.expectedAttendeeCount?.toString() || "",
  restrictBeforeStart: event.restrictBeforeStart,
  englishSupportEnabled: event.englishSupportEnabled,
  keywords: event.keywords.join("\n"),
  keywordTranslations: event.keywordTranslations,
  gameMode: event.gameMode || "individual",
  teamSize: event.teamSize || 1,
});
async function draftRequest<T>(
  token: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}/api/admin/drafts${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : response.status === 401
          ? "로그인이 만료되었습니다. 다시 로그인해주세요."
          : "초안을 저장하지 못했습니다. 입력값을 확인하고 다시 시도해주세요.",
    );
  return data;
}

export default function OrganizerPage() {
  const location = useLocation(),
    navigate = useNavigate();
  const loginOnly = location.pathname === "/login";
  const [session, setSession] = useState<AdminSession | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    if (loginOnly) {
      // Explicit login must not reuse a retained session.
      setSession(null);
      setLoading(false);
      return;
    }
    let active = true;
    const client = getSupabaseClient();
    const resolve = async () => {
      try {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (data.session) {
          const next = await getAdminMe(data.session.access_token);
          if (active) {
            setSession(next);
            setAdminSession(next);
            setError("");
          }
        } else if (active) {
          setSession(null);
          clearAdminSession();
        }
      } catch (e) {
        if (active) {
          setSession(null);
          clearAdminSession();
          setError(
            e instanceof Error ? e.message : "로그인을 확인하지 못했습니다.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void resolve();
    const { data } = client.auth.onAuthStateChange(() => {
      setTimeout(() => {
        if (active) void resolve();
      }, 0);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [location.pathname, loginOnly, navigate]);
  const login = async () => {
    setBusy(true);
    setError("");
    try {
      // Keep the already configured /admin callback; only accept known local destinations.
      sessionStorage.setItem(
        "bingo-organizer-next",
        location.pathname.startsWith("/organizer")
          ? location.pathname
          : "/organizer",
      );
      const { error } = await getSupabaseClient().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: new URL("/admin", window.location.origin).href,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw error;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "로그인을 시작하지 못했습니다.",
      );
      setBusy(false);
    }
  };
  const handleSignOut = async () => {
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) throw error;
      clearAdminSession();
      setSession(null);
      navigate("/organizer");
    } catch {
      setError("로그아웃하지 못했습니다. 다시 시도해주세요.");
    }
  };
  useEffect(() => {
    if (session && location.pathname === "/admin") {
      const target = sessionStorage.getItem("bingo-organizer-next");
      sessionStorage.removeItem("bingo-organizer-next");
      navigate(target?.startsWith("/organizer") ? target : session.role === "admin" ? "/admin/events" : "/organizer", {
        replace: true,
      });
    }
  }, [session, location.pathname, navigate]);
  const editing = location.pathname !== "/organizer";
  const headerControls = session ? (
    <div className="flex items-center gap-1.5 sm:gap-3">
      {session.role === "admin" && (
        <Link to="/admin/dashboard" className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-bold text-[#395248] hover:bg-[#ebf5ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]">
          운영 관리자
        </Link>
      )}
      <Link
        to="/organizer"
        className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-bold text-[#395248] transition-colors hover:bg-[#ebf5ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]"
      >
        내 행사
      </Link>
      <details
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a, button")) event.currentTarget.open = false;
        }}
      >
        <summary
          aria-label="프로필 메뉴"
          className="flex min-h-[44px] max-w-[160px] cursor-pointer list-none items-center gap-2 rounded-full bg-[#ebf5ef] px-3 text-sm font-bold text-[#10241d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53] [&::-webkit-details-marker]:hidden"
        >
          <span className="truncate">{session.name}</span>
          <ChevronDownIcon className="h-4 w-4 shrink-0" />
        </summary>
        <div className="absolute right-0 top-full z-50 mt-2 w-44 rounded-2xl border border-[#10382a]/10 bg-white p-2 shadow-lg">
          <button
            type="button"
            className="flex min-h-[44px] w-full items-center rounded-xl px-3 text-sm font-semibold text-[#435b52] hover:bg-[#ebf5ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]"
            onClick={() => void handleSignOut()}
          >
            로그아웃
          </button>
        </div>
      </details>
    </div>
  ) : undefined;

  return (
    <OrganizerShell
      variant={session ? "organizer" : "auth"}
      wide={Boolean(session && editing)}
      headerRight={headerControls}
    >
      {session && error && <div role="alert" className="renewal-alert error">{error}</div>}
      {loading ? (
        <section className="renewal-card mx-auto my-8 max-w-md text-center" role="status">
          <p className="text-base font-extrabold text-[#10241d]">
            로그인 상태를 확인하고 있습니다…
          </p>
          <p className="mt-2 text-sm text-[#435b52]">
            잠시만 기다려 주십시오. Google 계정 상태를 확인하는 중입니다.
          </p>
        </section>
      ) : !session ? (
        <section className="renewal-card renewal-card--tonal mx-auto my-6 max-w-md sm:my-10">
          <div className="text-center">
            <h1 className="text-2xl font-extrabold text-[#10241d] sm:text-3xl">
              로그인
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-[#435b52]">
              Google 계정으로 빙고를 시작하세요.
            </p>
          </div>

          {error ? (
            <div role="alert" className="renewal-alert error mt-5">
              {error}
            </div>
          ) : null}

          <div className="mt-6">
            {isSupabaseConfigured() ? (
              <button
                type="button"
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-[#dadce0] bg-white px-5 text-[15px] font-bold text-[#1f2937] shadow-[0_2px_6px_rgba(16,24,40,0.06)] transition-colors hover:bg-[#f8fafd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={login}
                disabled={busy}
              >
                <GoogleLogoMark />
                <span>{busy ? "Google로 이동 중…" : "Google로 계속하기"}</span>
              </button>
            ) : (
              <div role="alert" className="renewal-alert error">
                Google 로그인 설정이 필요합니다.
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-[#435b52]">
            <Link to="/terms" className="inline-flex min-h-[24px] items-center rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]">
              이용약관
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/privacy" className="inline-flex min-h-[24px] items-center rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]">
              개인정보처리방침
            </Link>
          </div>
        </section>
      ) : (
        <OrganizerContent key={location.pathname} session={session} />
      )}
    </OrganizerShell>
  );
}

function OrganizerContent({ session }: { session: AdminSession }) {
  const { eventId, draftId } = useParams();
  const location = useLocation(),
    navigate = useNavigate();
  const editing = location.pathname !== "/organizer";
  const [events, setEvents] = useState<AdminEvent[]>([]),
    [drafts, setDrafts] = useState<Draft[]>([]),
    [selected, setSelected] = useState<AdminEvent | null>(null);
  const [form, setForm] = useState<Form>(() => emptyForm(session.email));
  const [baseline, setBaseline] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const newId = useRef(crypto.randomUUID());
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [settingsOpen, setSettingsOpen] = useState(false),
    [keywordInput, setKeywordInput] = useState(""),
    [filter, setFilter] = useState("all");
  const saveLock = useRef(false);
  const scrolledCreatedEvent = useRef<string | null>(null);
  const keywords = wordsOf(form);
  const dirty = baseline !== "" && JSON.stringify(form) !== baseline;
  const readOnly = Boolean(selected && !selected.canEdit);
  const hasParticipants = Boolean(selected && selected.participantCount > 0);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [all, saved] = await Promise.all([
        getAdminEvents(session.accessToken),
        draftRequest<{ drafts: Draft[] }>(session.accessToken, ""),
      ]);
      setEvents(all);
      setDrafts(saved.drafts);
      if (eventId) {
        const event = await getAdminEventDetail(session.accessToken, eventId);
        setSelected(event);
        const next = fromEvent(event);
        setForm(next);
        setBaseline(JSON.stringify(next));
      } else if (draftId) {
        const found = saved.drafts.find((d) => d.id === draftId);
        if (!found)
          throw new Error(
            "초안을 찾을 수 없습니다. 내 행사에서 다시 확인해주세요.",
          );
        setDraft(found);
        setForm({ ...emptyForm(session.email), ...found.content });
        setBaseline(
          JSON.stringify({ ...emptyForm(session.email), ...found.content }),
        );
      } else setBaseline(JSON.stringify(emptyForm(session.email)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "행사를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [draftId, eventId, session.accessToken, session.email]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (
      !loading &&
      selected?.id != null &&
      String(selected.id) === eventId &&
      scrolledCreatedEvent.current !== eventId &&
      new URLSearchParams(location.search).get("created") === "1"
    ) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      scrolledCreatedEvent.current = eventId;
    }
  }, [loading, selected?.id, eventId, location.search]);
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (
        a &&
        a.target !== "_blank" &&
        a.href !== location.pathname &&
        !window.confirm("저장하지 않은 변경사항이 있습니다. 이동할까요?")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, location.pathname]);
  function change<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setNotice("");
  }
  async function persistDraft() {
    const saved = await draftRequest<Draft>(
      session.accessToken,
      `/${draft?.id || newId.current}`,
      "PUT",
      { revision: draft?.revision || 0, content: form },
    );
    setDraft(saved);
    setDrafts((ds) => [saved, ...ds.filter((d) => d.id !== saved.id)]);
    setBaseline(JSON.stringify(form));
    return saved;
  }
  const save = async (publish: boolean) => {
    if (saveLock.current || readOnly) return;
    setError("");
    setNotice("");
    let input: AdminEventUpsertInput | undefined;
    if (publish) {
      if (
        !form.name.trim() ||
        !form.location.trim() ||
        !form.eventTeam.trim() ||
        !form.startAt ||
        !form.endAt ||
        !/^\S+@\S+\.\S+$/.test(form.adminEmail)
      ) {
        setError(
          "행사 이름·운영팀·장소·시작/종료 시각·문의 이메일을 확인해주세요.",
        );
        return;
      }
      if (
        new Date(form.endAt + "+09:00") <= new Date(form.startAt + "+09:00")
      ) {
        setError("종료 시각은 시작 시각보다 늦어야 합니다.");
        return;
      }
      if (
        form.expectedAttendeeCount &&
        (!Number.isInteger(Number(form.expectedAttendeeCount)) ||
          Number(form.expectedAttendeeCount) < 1 ||
          Number(form.expectedAttendeeCount) > 100000)
      ) {
        setError("예상 참가자 수는 1명 이상 100,000명 이하로 입력해주세요.");
        return;
      }
      if (!keywords.length) {
        setError("키워드를 한 개 이상 입력해주세요.");
        return;
      }
      if (
        keywords.length < form.boardSize ** 2 &&
        !window.confirm(
          `키워드가 ${form.boardSize ** 2 - keywords.length}개 부족합니다. 기본 키워드로 채워 개설할까요?`,
        )
      )
        return;
      input = {
        ...form,
        startAt: form.startAt + ":00+09:00",
        endAt: form.endAt + ":00+09:00",
        expectedAttendeeCount: form.expectedAttendeeCount
          ? Number(form.expectedAttendeeCount)
          : undefined,
        keywords: buildAutoFilledKeywordList(keywords, form.boardSize),
        teamSize: form.gameMode === "individual" ? 1 : form.teamSize,
      };
    }
    saveLock.current = true;
    setBusy(true);
    try {
      if (!publish) {
        await persistDraft();
        setNotice("임시저장했습니다. 내 행사에서 이어서 작성할 수 있습니다.");
      } else if (selected && input) {
        const saved = await updateAdminEvent(
          session.accessToken,
          selected.id,
          input,
        );
        setSelected(saved);
        const next = fromEvent(saved);
        setForm(next);
        setBaseline(JSON.stringify(next));
        setNotice("변경사항을 저장했습니다.");
      } else if (input) {
        const saved = draft && !dirty ? draft : await persistDraft();
        const result = await draftRequest<{ event_id: number }>(
          session.accessToken,
          `/${saved.id}/publish`,
          "POST",
          {
            name: input.name,
            location: input.location,
            event_team: input.eventTeam,
            start_at: input.startAt,
            end_at: input.endAt,
            admin_email: input.adminEmail,
            board_size: input.boardSize,
            bingo_mission_count: input.bingoMissionCount,
            expected_attendee_count: input.expectedAttendeeCount,
            restrict_before_start: input.restrictBeforeStart,
            english_support_enabled: input.englishSupportEnabled,
            keywords: input.keywords,
            keyword_translations: input.keywordTranslations,
            game_mode: input.gameMode,
            team_size: input.teamSize,
          },
        );
        navigate(`/organizer/events/${result.event_id}?created=1`, {
          replace: true,
        });
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "저장하지 못했습니다. 입력은 유지됩니다. 다시 시도해주세요.",
      );
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  };
  const targetCount = form.boardSize ** 2;
  const visibleDrafts =
    filter === "all" || filter === "draft" ? drafts : [];
  const visibleEvents = events.filter(
    (e) => filter === "all" || e.status === filter,
  );
  const statusCounts: Record<string, number> = {
    all: drafts.length + events.length,
    draft: drafts.length,
    scheduled: events.filter((e) => e.status === "scheduled").length,
    in_progress: events.filter((e) => e.status === "in_progress").length,
    ended: events.filter((e) => e.status === "ended").length,
  };

  const addKeywordChip = () => {
    const incoming = keywordInput
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!incoming.length) return;
    const merged = Array.from(new Set([...keywords, ...incoming]));
    change("keywords", merged.join("\n"));
    setKeywordInput("");
  };

  const removeKeywordChip = (targetWord: string) => {
    const remaining = keywords.filter((item) => item !== targetWord);
    change("keywords", remaining.join("\n"));
  };

  if (loading) {
    return (
      <div
        role="status"
        className="renewal-card renewal-card--tonal mx-auto max-w-2xl py-12 text-center"
      >
        <p className="text-base font-extrabold text-[#10241d]">
          행사를 불러오고 있습니다…
        </p>
        <p className="mt-1.5 text-sm text-[#526a61]">
          행사 목록과 저장된 초안을 확인하고 있습니다.
        </p>
      </div>
    );
  }

  if (error && !baseline) {
    return (
      <div
        role="alert"
        className="renewal-card mx-auto max-w-xl space-y-4 border-[#fecdca] bg-[#fef3f2]"
      >
        <h1 className="text-xl font-extrabold text-[#912018]">
          행사를 불러오지 못했습니다
        </h1>
        <p className="text-sm font-medium text-[#7a271a]">{error}</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="renewal-btn secondary"
            onClick={() => void load()}
          >
            다시 시도
          </button>
          <Link className="renewal-link" to="/organizer">
            내 행사로
          </Link>
        </div>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="space-y-6">
        <section className="renewal-card renewal-card--tonal flex flex-wrap items-center justify-between gap-5">
          <div className="space-y-2">
            <span className="renewal-badge">행사 관리</span>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#10241d] sm:text-3xl">
              내 행사
            </h1>
            <p className="text-sm leading-6 text-[#435b52] sm:text-base">
              준비 중인 초안부터 운영 중인 현장까지 내 행사를 한곳에서 관리합니다.
            </p>
          </div>
          <Link className="renewal-btn" to="/organizer/new">
            <PlusIcon className="h-4 w-4" />
            <span>행사 만들기</span>
          </Link>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="renewal-tabs" role="group" aria-label="행사 상태 필터">
            {[
              ["all", "전체"],
              ["draft", "임시저장"],
              ["scheduled", "예정"],
              ["in_progress", "진행 중"],
              ["ended", "종료"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`renewal-tab ${filter === value ? "active" : ""}`}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                <span>{label}</span>
                <span className="rounded-full bg-[#e6efea] px-2 py-0.5 text-xs font-extrabold text-[#395248] tabular-nums">
                  {statusCounts[value] ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>

        {(visibleDrafts.length > 0 || visibleEvents.length > 0) ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {visibleDrafts.map((d) => (
              <article
                className="renewal-card flex flex-col justify-between gap-5 transition hover:border-[#0f7a53]/35 hover:shadow-[var(--shadow-elevated)]"
                key={d.id}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="renewal-badge renewal-badge--amber">
                      임시저장
                    </span>
                    <span className="text-xs font-bold text-[#526a61] tabular-nums">
                      초안 #{d.revision}
                    </span>
                  </div>
                  <h2 className="text-xl font-extrabold text-[#10241d]">
                    {d.content.name || "이름 없는 행사"}
                  </h2>
                  <p className="text-sm leading-6 text-[#526a61]">
                    참가자에게 공개되지 않은 초안입니다.
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-[#10382a]/10 pt-4">
                  <span className="text-xs font-bold text-[#526a61] tabular-nums">
                    {(d.content.boardSize || 5)}×{(d.content.boardSize || 5)} 보드
                  </span>
                  <Link
                    className="renewal-btn secondary text-sm"
                    to={`/organizer/drafts/${d.id}`}
                  >
                    이어서 작성
                  </Link>
                </div>
              </article>
            ))}

            {visibleEvents.map((e) => {
              const statusMeta = {
                scheduled: { label: "진행 예정", badge: "renewal-badge" },
                in_progress: { label: "진행 중", badge: "renewal-badge" },
                ended: { label: "종료", badge: "renewal-badge renewal-badge--neutral" },
              }[e.status];

              return (
                <article
                  className="renewal-card flex flex-col justify-between gap-5 transition hover:border-[#0f7a53]/35 hover:shadow-[var(--shadow-elevated)]"
                  key={e.id}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={statusMeta.badge}>{statusMeta.label}</span>
                      {!e.canEdit && (
                        <span className="renewal-badge renewal-badge--neutral">
                          읽기 전용
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-extrabold text-[#10241d]">
                      {e.name}
                    </h2>
                    <div className="space-y-1.5 text-sm font-medium text-[#435b52] tabular-nums">
                      <p className="flex items-center gap-2">
                        <CalendarIcon className="h-4 w-4 shrink-0 text-[#0f7a53]" />
                        <span>{localKst(e.startAt).replace("T", " ")} KST</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPinIcon className="h-4 w-4 shrink-0 text-[#0f7a53]" />
                        <span className="truncate">{e.location}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <GridIcon className="h-4 w-4 shrink-0 text-[#0f7a53]" />
                        <span>
                          {e.boardSize}×{e.boardSize} 보드 · 목표{" "}
                          {e.bingoMissionCount}줄
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#10382a]/10 pt-4">
                    <Link
                      className="renewal-link text-sm"
                      to={`/organizer/events/${e.id}`}
                    >
                      행사 관리
                    </Link>
                    <Link
                      className="renewal-btn secondary px-3.5 text-sm"
                      to={`/admin/events/${e.id}/dashboard`}
                    >
                      통계
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="renewal-card my-4 py-12 text-center">
            <h2 className="text-xl font-extrabold text-[#10241d]">
              표시할 행사가 없습니다
            </h2>
            <p className="mt-2 text-sm text-[#526a61]">
              새 행사를 만들거나 다른 상태 필터를 선택해 주십시오.
            </p>
            <div className="mt-5 flex justify-center">
              <Link className="renewal-btn" to="/organizer/new">
                <PlusIcon className="h-4 w-4" />
                <span>행사 만들기</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          className="inline-flex min-h-[36px] items-center rounded-lg text-sm font-bold text-[#395248] transition-colors hover:text-[#0f7a53]"
          to="/organizer"
        >
          ← 내 행사
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            <span className="renewal-badge mb-2">
              {selected ? "행사 관리" : "새 행사 만들기"}
            </span>
            <h1 className="break-words text-2xl font-extrabold tracking-tight text-[#10241d] sm:text-3xl">
              {selected ? selected.name : "새 행사 설정"}
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-[#435b52] sm:text-base">
              {selected
                ? "행사 정보를 수정하고 참가 링크와 QR을 확인하세요."
                : "기본 정보와 대화를 여는 키워드를 설정하면 참가 링크와 QR을 생성합니다."}
            </p>
          </div>
        </div>
      </div>

      {(notice || location.search.includes("created=1")) && (
        <div role="status" className="renewal-alert">
          <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#0f7a53]" />
          <span>
            {notice || "행사를 개설했습니다. 아래 참가 링크와 QR 상태를 확인해 주십시오."}
          </span>
        </div>
      )}

      {selected && (
        <EventShareQrCard
          eventId={selected.id}
          slug={selected.slug}
          eventName={selected.name}
          location={selected.location}
          startAt={selected.startAt}
          endAt={selected.endAt}
          status={selected.status}
          restrictBeforeStart={selected.restrictBeforeStart}
          isCreatedBanner={location.search.includes("created=1")}
        />
      )}

      {readOnly && (
        <div role="status" className="renewal-alert">
          읽기 전용 행사입니다. 이 계정에는 설정 변경 권한이 없습니다.
        </div>
      )}


      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save(true);
        }}
        noValidate
      >
        <div className="renewal-grid renewal-editor-grid">
          <fieldset
            disabled={busy || Boolean(readOnly)}
            className="min-w-0 space-y-6"
          >
            <section className="renewal-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#10382a]/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#ecf7f1] text-[#0f7a53]">
                    <UsersIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold text-[#10241d]">
                      기본 정보
                    </h2>
                    <p className="text-xs font-medium text-[#526a61] sm:text-sm">
                      참가자에게 보여줄 행사 이름과 일정을 입력해주세요.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#526a61]">
                  한국 시간(KST) 기준
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="renewal-field sm:col-span-2">
                  <span>행사 이름 *</span>
                  <Input
                    maxLength={100}
                    value={form.name}
                    onChange={(e) => change("name", e.target.value)}
                    placeholder="예: 함께 만나는 가을 네트워킹"
                  />
                </label>
                <label className="renewal-field">
                  <span>운영팀 *</span>
                  <Input
                    maxLength={120}
                    value={form.eventTeam}
                    onChange={(e) => change("eventTeam", e.target.value)}
                    placeholder="예: 커뮤니티 운영팀"
                  />
                </label>
                <label className="renewal-field">
                  <span>행사 장소 *</span>
                  <Input
                    maxLength={200}
                    value={form.location}
                    onChange={(e) => change("location", e.target.value)}
                    placeholder="예: 성수 커뮤니티 라운지"
                  />
                </label>
                <label className="renewal-field">
                  <span>시작 시각 *</span>
                  <Input
                    type="datetime-local"
                    value={form.startAt}
                    onChange={(e) => change("startAt", e.target.value)}
                  />
                </label>
                <label className="renewal-field">
                  <span>종료 시각 *</span>
                  <Input
                    type="datetime-local"
                    value={form.endAt}
                    onChange={(e) => change("endAt", e.target.value)}
                  />
                </label>
                <label className="renewal-field">
                  <span>예상 참가자 수</span>
                  <Input
                    type="number"
                    min={1}
                    max={100000}
                    value={form.expectedAttendeeCount}
                    onChange={(e) =>
                      change("expectedAttendeeCount", e.target.value)
                    }
                    placeholder="예: 60"
                  />
                </label>
                <label className="renewal-field">
                  <span>문의 이메일 *</span>
                  <Input
                    type="email"
                    maxLength={100}
                    value={form.adminEmail}
                    onChange={(e) => change("adminEmail", e.target.value)}
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-[#10382a]/10 bg-[#f6faf7] px-4 py-3 text-xs leading-5 text-[#435b52] sm:text-sm">
                <p className="font-bold text-[#10241d]">
                  날짜와 시간은 한국 시간(KST, UTC+9) 기준입니다.
                </p>
                <p className="mt-1">
                  {form.restrictBeforeStart
                    ? "시작 시각부터 입장할 수 있습니다. 사전 입장 허용 여부는 세부 설정에서 변경합니다."
                    : "시작 시각 전에도 입장할 수 있습니다."}
                </p>
              </div>
            </section>

            <section className="renewal-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#10382a]/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#ecf7f1] text-[#0f7a53]">
                    <GridIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold text-[#10241d]">
                      대화를 여는 키워드
                    </h2>
                    <p className="text-xs font-medium text-[#526a61] sm:text-sm">
                      참가자가 나눌 대화 주제를 한 줄에 하나씩 입력합니다.
                    </p>
                  </div>
                </div>
                <span className="renewal-badge tabular-nums">
                  {keywords.length} / {targetCount}개
                </span>
              </div>

              {hasParticipants && (
                <div className="renewal-alert">
                  첫 빙고판이 이미 생성되어 키워드와 보드 규칙이 잠겨 있습니다.
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[#395248]">
                  추천 키워드 묶음으로 빠르게 채우기
                </p>
                <div className="flex flex-wrap gap-2">
                  {getEventKeywordPresetDefinitions().map((p) => (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      key={p.id}
                      disabled={hasParticipants}
                      onClick={() => {
                        if (
                          !keywords.length ||
                          window.confirm("기존 키워드를 예시로 교체할까요?")
                        )
                          change(
                            "keywords",
                            buildEventKeywordPresetKeywords(
                              p.id,
                              form.boardSize,
                            ).join("\n"),
                          );
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-[#395248]">
                  키워드 칩으로 하나씩 추가
                </p>
                <div className="flex gap-2">
                  <Input
                    className="min-w-0 flex-1"
                    value={keywordInput}
                    disabled={hasParticipants}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addKeywordChip();
                      }
                    }}
                    placeholder="키워드를 입력하고 Enter 또는 추가를 누르세요"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0 whitespace-nowrap px-4"
                    disabled={hasParticipants || !keywordInput.trim()}
                    onClick={addKeywordChip}
                  >
                    추가
                  </Button>
                </div>
                {keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {keywords.slice(0, 36).map((word) => (
                      <span key={word} className="renewal-chip">
                        <span>{word}</span>
                        {!readOnly && !hasParticipants && (
                          <button
                            type="button"
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-[#0f7a53]/15"
                            aria-label={`${word} 키워드 삭제`}
                            onClick={() => removeKeywordChip(word)}
                          >
                            <XIcon className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <label className="renewal-field">
                <span>행사 키워드</span>
                <Textarea
                  rows={8}
                  maxLength={12000}
                  disabled={hasParticipants}
                  value={form.keywords}
                  onChange={(e) => change("keywords", e.target.value)}
                  placeholder={"커피 취향\n최근 관심사\n올해 목표"}
                />
              </label>

              <p className="text-xs font-bold text-[#526a61] tabular-nums sm:text-sm">
                {keywords.length} / {targetCount}개 · 부족하면 개설 전 자동
                채우기를 확인합니다.
              </p>

              <label className="renewal-field">
                <span>기존 행사에서 키워드 가져오기</span>
                <Select
                  value=""
                  disabled={hasParticipants}
                  onChange={(e) => {
                    const source = events.find(
                      (item) => item.id === Number(e.target.value),
                    );
                    if (
                      source &&
                      (!keywords.length ||
                        window.confirm("기존 키워드를 교체할까요?"))
                    )
                      change("keywords", source.keywords.join("\n"));
                  }}
                >
                  <option value="">행사 선택</option>
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </Select>
              </label>
            </section>

            <section className="renewal-card">
              <button
                type="button"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-4 text-left"
              >
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#ecf7f1] text-[#0f7a53]">
                    <SlidersIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <span className="block text-lg font-extrabold text-[#10241d]">
                      세부 설정
                    </span>
                    <span className="block text-xs font-medium text-[#526a61] tabular-nums sm:text-sm">
                      {form.boardSize} × {form.boardSize} 보드 · 목표{" "}
                      {form.bingoMissionCount}줄 ·{" "}
                      {form.gameMode === "team"
                        ? `팀전 (${form.teamSize}명)`
                        : "개인전"}
                    </span>
                  </div>
                </div>
                <ChevronDownIcon
                  className={`h-5 w-5 shrink-0 text-[#435b52] transition-transform duration-200 ${
                    settingsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {settingsOpen && (
                <div className="mt-5 space-y-5 border-t border-[#10382a]/10 pt-5">
                  <p className="rounded-2xl border border-[#10382a]/10 bg-[#f6faf7] px-4 py-3 text-xs leading-5 text-[#435b52] sm:text-sm">
                    첫 빙고판 생성 후 키워드·판 크기·목표·게임 모드·팀 인원
                    변경은 제한됩니다. 행사 이름·장소·문의 이메일은 계속 수정할 수
                    있습니다.
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="renewal-field">
                      <span>빙고판 크기</span>
                      <Select
                        disabled={hasParticipants}
                        value={form.boardSize}
                        onChange={(e) =>
                          change(
                            "boardSize",
                            Number(e.target.value) as 3 | 4 | 5,
                          )
                        }
                      >
                        {[3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n} × {n}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="renewal-field">
                      <span>목표 빙고 줄 수</span>
                      <Select
                        disabled={hasParticipants}
                        value={form.bingoMissionCount}
                        onChange={(e) =>
                          change("bingoMissionCount", Number(e.target.value))
                        }
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}줄
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="renewal-field">
                      <span>게임 모드</span>
                      <Select
                        disabled={hasParticipants}
                        value={form.gameMode}
                        onChange={(e) =>
                          change(
                            "gameMode",
                            e.target.value as "individual" | "team",
                          )
                        }
                      >
                        <option value="individual">개인전</option>
                        <option value="team">팀전</option>
                      </Select>
                    </label>
                    {form.gameMode === "team" && (
                      <label className="renewal-field">
                        <span>팀 인원</span>
                        <Input
                          type="number"
                          min={1}
                          max={50}
                          disabled={hasParticipants}
                          value={form.teamSize}
                          onChange={(e) =>
                            change("teamSize", Number(e.target.value))
                          }
                        />
                      </label>
                    )}
                  </div>

                  <div className="space-y-3 rounded-2xl border border-[#10382a]/10 bg-[#fafdfb] p-4">
                    <label className="flex min-h-[36px] cursor-pointer items-center gap-3 text-sm font-bold text-[#10241d]">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-[#0f7a53]"
                        checked={form.restrictBeforeStart}
                        onChange={(e) =>
                          change("restrictBeforeStart", e.target.checked)
                        }
                      />
                      <span>시작 전 입장 제한</span>
                    </label>
                    <label className="flex min-h-[36px] cursor-pointer items-center gap-3 text-sm font-bold text-[#10241d]">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-[#0f7a53]"
                        checked={form.englishSupportEnabled}
                        onChange={(e) =>
                          change("englishSupportEnabled", e.target.checked)
                        }
                      />
                      <span>영문 참가자 지원</span>
                    </label>
                  </div>

                  {form.englishSupportEnabled && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {keywords.map((word) => (
                        <label key={word} className="renewal-field">
                          <span>{word} · 영문</span>
                          <Input
                            maxLength={100}
                            value={form.keywordTranslations[word] || ""}
                            onChange={(e) =>
                              change("keywordTranslations", {
                                ...form.keywordTranslations,
                                [word]: e.target.value,
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </fieldset>

          <OrganizerPreviewCard
            eventName={form.name}
            eventTeam={form.eventTeam}
            location={form.location}
            startAt={form.startAt}
            boardSize={form.boardSize}
            bingoMissionCount={form.bingoMissionCount}
            gameMode={form.gameMode}
            teamSize={form.teamSize}
            restrictBeforeStart={form.restrictBeforeStart}
            keywords={keywords}
          />
        </div>

        {error && (
          <div role="alert" className="renewal-alert error mt-6 flex-col gap-1">
            <span>{error}</span>
            <p className="text-xs font-medium text-[#7a271a] sm:text-sm">
              입력값은 유지됩니다. 확인 후 다시 저장해주세요.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-[#10382a]/12 bg-white px-5 py-4 shadow-[var(--shadow-card)]">
          <span className="text-sm font-bold text-[#435b52]" role="status">
            {busy
              ? "저장 중…"
              : dirty
                ? "저장하지 않은 변경사항"
                : notice
                  ? "저장 완료"
                  : "입력 후 저장해주세요"}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {!selected && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || Boolean(readOnly)}
                onClick={() => void save(false)}
              >
                임시저장
              </Button>
            )}
            <Button type="submit" disabled={busy || Boolean(readOnly)}>
              {busy ? "저장 중…" : selected ? "변경사항 저장" : "행사 개설하기"}
            </Button>
          </div>
        </div>
      </form>

    </div>
  );
}
