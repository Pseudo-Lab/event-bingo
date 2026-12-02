import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, maybeGetSupabaseClient } from "../../lib/supabaseClient";
import { clearAdminSession } from "../../utils/adminSession";
import { clearAuthSession } from "../../utils/authSession";
import { Link } from "react-router-dom";
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckCircleIcon,
  GridIcon,
  ShareIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "../../components/AppIcons";
import OrganizerShell from "../Organizer/OrganizerShell";
import EventCatalog from "./components/EventCatalog";
import "./components/HeroMotionStage.css";
import { SiteAnalyticsScope } from "./siteAnalytics";

function LandingHeroSection() {
  return (
    <section className="hero-renewal-grid pt-0 pb-8 lg:py-3">
      <div className="hero-intro min-w-0 pt-0.5 lg:pt-1">
        <span className="hero-eyebrow inline-flex items-center gap-2 rounded-full border border-[#0f7a53]/15 bg-white px-3 py-1 text-xs font-extrabold text-[#0b5c3f] shadow-[0_2px_10px_rgba(15,58,43,0.05)] sm:px-3.5 sm:py-1.5">
          <GridIcon className="h-3.5 w-3.5 text-[#0f7a53]" />
          행사 네트워킹 빙고 플랫폼
        </span>

        <h1 className="hero-display-headline mt-3 text-[#10241d] sm:mt-4">
          행사 네트워킹을{" "}
          <span className="block text-[#0f7a53]">더 쉽고 재밌게</span>
        </h1>

        <p className="hero-description mt-3 max-w-[30rem] text-[0.9375rem] leading-6 text-[#395248] [word-break:keep-all] sm:mt-4 sm:text-[1.0625rem] sm:leading-7">
          <span className="lg:hidden">빙고를 채우며, 새로운 사람을 만나다</span>
          <span className="hidden lg:inline">
            관심 키워드로 첫 대화를 열고,
            <br /> 현장에서 코드를 나눠 한 줄의 빙고를 완성합니다.
          </span>
        </p>

        <div className="hero-create-action mt-4 flex flex-wrap items-center gap-2.5 sm:mt-6 sm:gap-3">
          <Link
            className="renewal-link px-5 py-2.5 text-sm sm:px-6 sm:py-3 sm:text-base"
            to="/organizer"
          >
            <span>행사 관리</span>
            <ArrowRightIcon className="h-4 w-4" />
          </Link>

        </div>

        <div className="hero-supporting-info mt-4 grid gap-2 border-t border-[#10382a]/10 pt-4 sm:mt-6 sm:gap-2.5 sm:pt-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <p className="flex items-start gap-2.5 text-xs leading-5 text-[#435b52] [word-break:keep-all] sm:text-sm">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#0f7a53]" />
            <span>Google 로그인으로 바로 행사 개설</span>
          </p>
          <p className="flex items-start gap-2.5 text-xs leading-5 text-[#435b52] [word-break:keep-all] sm:text-sm">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#0f7a53]" />
            <span>참가 QR 링크와 진행 현황 확인</span>
          </p>
        </div>
      </div>

        <iframe
          className="demo-showcase-shell demo-showcase-shell--hero h-[520px] w-full rounded-[24px] border-0 lg:h-[430px]"
          src="/motion/bingo-home-motion.html"
          title="빙고 네트워킹 모션그래픽"
        />
    </section>
  );
}

export default function LandingHomePage() {
  const [signedIn, setSignedIn] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const handleLogout = async () => {
    setLogoutPending(true);
    setLogoutError(false);
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) throw error;
      // The shared SIGNED_OUT event below updates this header and the other tabs.
      clearAuthSession();
      clearAdminSession();
    } catch {
      setLogoutError(true);
      // The top bar is sticky, so bring the message at the top of the page into view.
      window.scrollTo({ top: 0 });
    } finally {
      setLogoutPending(false);
    }
  };
  useEffect(() => {
    let currentSession: Session | null = null;
    const update = () => {
      setSignedIn(Boolean(currentSession));
      // A sign-out from another tab must not leave a stale failure message for the next login.
      if (!currentSession) setLogoutError(false);
    };
    const subscription = maybeGetSupabaseClient()?.auth.onAuthStateChange((_event, session) => {
      currentSession = session;
      update();
    }).data.subscription;
    window.addEventListener("storage", update);
    return () => {
      subscription?.unsubscribe();
      window.removeEventListener("storage", update);
    };
  }, []);
  return (
    <SiteAnalyticsScope
      route="/"
      pageEventName="homepage_viewed"
      pageProperties={{ entry_path: "/" }}
    >
      <div className="mobile-compare-home">
      <OrganizerShell
        variant="public"
        signedIn={signedIn}
        onLogout={() => void handleLogout()}
        logoutPending={logoutPending}
      >
        {signedIn && logoutError && (
          <div role="alert" className="renewal-alert error mb-4">
            로그아웃하지 못했습니다. 다시 시도해주세요.
          </div>
        )}
        <LandingHeroSection />

        <section
          id="how-it-works"
          className="scroll-mt-24 border-t border-[#10382a]/10 py-12 sm:py-16"
        >
          <div className="max-w-2xl">
            <p className="eyebrow">이용 흐름</p>
            <h2>서로를 알아가는 세 단계</h2>
            <p className="mt-2 text-sm leading-6 text-[#435b52] sm:text-base">
              별도 앱 설치 없이 행사 링크로 바로 입장해 대화를 시작할 수 있습니다.
            </p>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            <article className="renewal-card flex flex-col justify-between gap-5">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#dcf4e9] text-[#0f7a53]">
                  <GridIcon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[#10241d]">관심 키워드 선택</h3>
                <p className="mt-2 text-sm leading-6 text-[#435b52]">
                  참가자가 입장 후 나를 가장 잘 나타내는 키워드 3개를 고르면 개인 빙고판이 준비됩니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#f3f7f4] p-3">
                {["AI", "디자인", "커뮤니티"].map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-[#0f7a53] px-3 py-1 text-xs font-bold text-white"
                  >
                    {item}
                  </span>
                ))}
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#526a61] ring-1 ring-black/5">
                  러닝
                </span>
              </div>
            </article>

            <article className="renewal-card flex flex-col justify-between gap-5">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#dcf4e9] text-[#0f7a53]">
                  <UsersIcon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[#10241d]">만나며 키워드 교환</h3>
                <p className="mt-2 text-sm leading-6 text-[#435b52]">
                  현장에서 대화한 상대의 이름을 검색해 키워드를 보내면 상대방의 빙고판 칸이 즉시 채워집니다.
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#f3f7f4] px-3.5 py-2.5 text-xs">
                <span className="font-bold text-[#10241d]">김철수님에게 내 키워드 전송</span>
                <span className="rounded-full bg-white px-2.5 py-1 font-extrabold text-[#0f7a53] ring-1 ring-[#0f7a53]/20">
                  완료
                </span>
              </div>
            </article>

            <article className="renewal-card flex flex-col justify-between gap-5">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#dcf4e9] text-[#0f7a53]">
                  <CalendarIcon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[#10241d]">빙고 완성과 운영 리포트</h3>
                <p className="mt-2 text-sm leading-6 text-[#435b52]">
                  목표 줄 수를 달성하면 완료가 표시되며, 주최자는 행사별 참여 현황과 인기 키워드를 확인할 수 있습니다.
                </p>
              </div>
              <div className="space-y-1.5 rounded-2xl bg-[#f3f7f4] p-3 text-xs">
                <div className="flex items-center justify-between font-bold text-[#10241d]">
                  <span>목표 빙고 달성률</span>
                  <span className="tabular-nums text-[#0f7a53]">3줄 기준</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white">
                  <div className="h-full w-3/4 rounded-full bg-[#2eb886]" />
                </div>
              </div>
            </article>
          </div>
        </section>

        <section className="rounded-[28px] border border-[#10382a]/10 bg-white p-6 shadow-[0_2px_6px_rgba(15,58,43,0.03),0_16px_38px_rgba(15,58,43,0.05)] sm:p-8">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <p className="eyebrow">주최자 운영 도구</p>
              <h2>행사 준비부터 현장 공유까지 한곳에서 관리하세요</h2>
              <p className="mt-2 text-sm leading-6 text-[#435b52] sm:text-base">
                행사 일정과 키워드를 임시저장하며 다듬고, 개설한 행사의 참가 링크와 QR을 공유할 수 있습니다.
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#f4f8f5] p-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#10241d]">
                    <ShareIcon className="h-4 w-4 text-[#0f7a53]" />
                    <span>즉시 공유 가능한 참가 링크 · QR</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-[#435b52]">
                    개인전·팀전, 3×3부터 5×5 보드까지 행사 규모에 맞춰 설정합니다.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f8f5] p-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#10241d]">
                    <ShieldCheckIcon className="h-4 w-4 text-[#0f7a53]" />
                    <span>행사 시작 전 보호와 영문 지원</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-[#435b52]">
                    시작 전 입장 제한과 영문 지원을 행사별로 설정합니다.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-5 rounded-2xl border border-[#0f7a53]/15 bg-[#ebf5ef] p-6">
              <div>
                <h3 className="text-lg font-extrabold text-[#10241d]">
                  다음 네트워킹 행사를 준비하고 계신가요?
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#395248]">
                  Google 계정으로 로그인하면 초안을 작성하고 개설 전에 참가 화면을 미리 확인할 수 있습니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link className="renewal-link" to="/organizer">
                  행사 관리
                </Link>
              </div>
            </div>
          </div>
        </section>

        <EventCatalog />
      </OrganizerShell>
      </div>
    </SiteAnalyticsScope>
  );
}
