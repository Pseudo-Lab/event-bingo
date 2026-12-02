import {
  EVENT_CASE_ATTENDEE_SCALE_LABELS,
  formatEventCaseDate,
  type EventCase,
  type PosterTheme,
} from "../utils/landingHelpers";

type EventPosterCardProps = {
  eventCase: EventCase;
  theme: PosterTheme;
};

const EventPosterCard = ({ eventCase, theme }: EventPosterCardProps) => {
  return (
    <article
      className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-[22px] border border-[#10382a]/10 bg-gradient-to-br ${theme.bg} p-5 shadow-[0_2px_6px_rgba(15,58,43,0.03),0_12px_26px_rgba(15,58,43,0.05)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(15,58,43,0.09)] sm:p-6`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full ${theme.accent}`}
      />

      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ${theme.badge}`}
          >
            {EVENT_CASE_ATTENDEE_SCALE_LABELS[eventCase.attendeeScale]}
          </span>
          <time
            dateTime={eventCase.startAt}
            className={`text-xs font-bold tabular-nums ${theme.date}`}
          >
            {formatEventCaseDate(eventCase.startAt)}
          </time>
        </div>

        <h3 className={`mt-4 text-lg font-extrabold leading-snug tracking-tight ${theme.text} sm:text-xl`}>
          {eventCase.name}
        </h3>
        <p className={`mt-1.5 text-sm font-bold leading-5 ${theme.sub}`}>
          {eventCase.organizerMeta}
        </p>
        <p className={`mt-1 text-xs font-semibold leading-5 ${theme.date}`}>
          {eventCase.place}
        </p>
      </div>

      <div className="relative mt-5 flex flex-wrap gap-1.5 border-t border-black/5 pt-4">
        {eventCase.tags.slice(0, 4).map((tag) => (
          <span
            key={tag}
            className={`inline-flex items-center rounded-full bg-white/85 px-2.5 py-1 text-xs font-bold ${theme.text} ring-1 ring-black/5`}
          >
            #{tag}
          </span>
        ))}
      </div>
    </article>
  );
};

export default EventPosterCard;
