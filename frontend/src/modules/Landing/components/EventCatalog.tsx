import EventPosterCard from "./EventPosterCard";
import { EVENT_CASES, POSTER_THEMES } from "../utils/landingHelpers";

const EventCatalog = () => {
  return (
    <section
      id="events"
      aria-labelledby="events-heading"
      className="py-12 scroll-mt-24 sm:py-16"
    >
      <div className="max-w-2xl">
        <p className="eyebrow">행사 사례</p>
        <h2
          id="events-heading"
          className="text-2xl font-extrabold tracking-tight text-[#10241d] sm:text-3xl"
        >
          다양한 규모의 행사에서 사용되었습니다
        </h2>
        <p className="mt-2.5 text-sm leading-6 text-[#435b52] sm:text-base">
          소규모 커뮤니티 밋업부터 컨퍼런스 네트워킹 세션까지, 행사 성격에 맞춘 빙고판으로 자연스러운 대화를 이끌었습니다.
        </p>
      </div>

      <div className="mt-7 grid gap-5 sm:grid-cols-2">
        {EVENT_CASES.map((eventCase, index) => (
          <EventPosterCard
            key={eventCase.id}
            eventCase={eventCase}
            theme={POSTER_THEMES[index % POSTER_THEMES.length]}
          />
        ))}
      </div>
    </section>
  );
};

export default EventCatalog;
