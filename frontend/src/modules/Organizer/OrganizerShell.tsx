import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import faviconUrl from "/favicon.svg";
import PublicFooter from "../../components/PublicFooter";
import "./organizer.css";

type OrganizerShellProps = {
  children: ReactNode;
  headerRight?: ReactNode;
  wide?: boolean;
  signedIn?: boolean;
  onLogout?: () => void;
  logoutPending?: boolean;
  variant?: "public" | "organizer" | "auth";
};

export default function OrganizerShell({
  children,
  headerRight,
  wide = false,
  signedIn = false,
  onLogout,
  logoutPending = false,
  variant = "public",
}: OrganizerShellProps) {
  const { pathname } = useLocation();
  return (
    <div className="renewal-shell">
      <header className="renewal-topbar">
        <div className="renewal-nav">
          <Link to="/" className="renewal-brand">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f7a53]/10 ring-1 ring-[#0f7a53]/15">
              <img src={faviconUrl} alt="" width={22} height={22} />
            </span>
            <span className="flex items-center gap-2">
              <span className="text-[1.0625rem] font-extrabold tracking-tight text-[#10241d]">
                Bingo Networking
              </span>
              {variant === "organizer" ? (
                <span className="hidden rounded-full bg-[#dcf4e9] px-2.5 py-0.5 text-[0.72rem] font-extrabold text-[#0b5c3f] sm:inline-flex">
                  행사 관리
                </span>
              ) : null}
            </span>
          </Link>

          <nav className="flex flex-wrap items-center gap-2 sm:gap-3" aria-label="주 메뉴">
            {headerRight ?? (
              <>
                {pathname === "/" && (
                  <>
                    <a href="#how-it-works" className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-3 text-sm font-bold text-[#395248] hover:bg-[#ebf5ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]">
                      이용 방법
                    </a>
                    <a href="#events" className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-3 text-sm font-bold text-[#395248] hover:bg-[#ebf5ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]">
                      행사 사례
                    </a>
                  </>
                )}
                {pathname === "/" && signedIn ? (
                  onLogout && (
                    <button
                      type="button"
                      className="home-logout-action inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-3.5 text-sm font-bold text-[#395248] transition-colors hover:bg-[#ebf5ef] hover:text-[#10241d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53] disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={onLogout}
                      disabled={logoutPending}
                    >
                      로그아웃
                    </button>
                  )
                ) : (
                  <Link
                    to="/login"
                    className={`inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-bold text-[#395248] transition-colors hover:bg-[#ebf5ef] hover:text-[#10241d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53] ${pathname === "/" ? "border border-[#b8cfc5] bg-white" : ""}`}
                  >
                    로그인
                  </Link>
                )}
                <Link className={pathname === "/" && !signedIn ? "renewal-link home-public-action" : "renewal-link"} to="/organizer">
                  행사 관리
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className={wide ? "renewal-main renewal-main--wide" : "renewal-main"}>
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
