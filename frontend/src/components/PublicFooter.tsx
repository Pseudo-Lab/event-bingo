import { Link } from "react-router-dom";
import { useSiteAnalytics, useSiteSectionExposure } from "../modules/Landing/siteAnalytics";

const linkClassName =
  "inline-flex min-h-[40px] items-center rounded-lg text-sm font-bold leading-5 text-[#d7ebe2] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7ce3b8]";

const PublicFooter = () => {
  const footerRef = useSiteSectionExposure<HTMLElement>("footer", 3);
  const { track } = useSiteAnalytics();

  return (
    <footer
      ref={footerRef}
      className="relative z-10 border-t border-[#10382a]/15 bg-[#0f2920] text-white"
    >
      <div className="mx-auto grid max-w-[1160px] gap-8 px-5 py-9 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10 md:py-11">
        <div className="max-w-sm">
          <div className="mb-2.5 flex items-center">
            <p className="text-lg font-extrabold tracking-tight text-white">
              Bingo <span className="text-[#7ce3b8]">Networking</span>
            </p>
          </div>
          <p className="text-sm leading-6 text-[#c3ddd1]">
            대화가 시작되는 행사 네트워킹 빙고 플랫폼
          </p>
          <p className="mt-3 text-xs font-bold leading-5 text-[#8eb2a3]">
            &copy; 2023 DevFactory.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-5 text-sm sm:grid-cols-2 md:min-w-[22rem]">
          <nav aria-label="정책" className="grid content-start gap-1">
            <p className="text-sm font-extrabold text-white">정책</p>
            <Link
              to="/terms"
              target="_blank"
              rel="noreferrer"
              className={linkClassName}
              onClick={() =>
                track("homepage_cta_clicked", {
                  cta_id: "footer_terms",
                  cta_destination: "/terms",
                  section_id: "footer",
                })
              }
            >
              이용약관
            </Link>
            <Link
              to="/privacy"
              target="_blank"
              rel="noreferrer"
              className={linkClassName}
              onClick={() =>
                track("homepage_cta_clicked", {
                  cta_id: "footer_privacy",
                  cta_destination: "/privacy",
                  section_id: "footer",
                })
              }
            >
              개인정보처리방침
            </Link>
          </nav>

          <div className="grid content-start gap-1">
            <p className="text-sm font-extrabold text-white">문의</p>
            <a href="mailto:devfactory.ops@gmail.com" className={`${linkClassName} break-all`}>
              devfactory.ops@gmail.com
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default PublicFooter;
