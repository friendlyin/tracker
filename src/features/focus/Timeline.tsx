import type { SessionKind } from "../../../shared/focus/schemas";
import type { FocusSettings } from "../../../shared/focus/settings";
import type { FocusEntryDto, FocusStateDto } from "../../../shared/focus/types";
import { fmtDuration, fmtTime } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { KIND_LABEL } from "./Summary";

// The `timeline` focus layout: today's energy as a curve over the sessions that moved it, each kind
// in its color (--k-*: drains warm, rest cool), and the day's minutes per kind that happened.

const MIN = 60_000;

export const kindColor = (k: SessionKind) => `var(--k-${k})`;

/** A small square in the kind's color. */
export function KindMark({ kind }: { kind: SessionKind }) {
  return (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-[2px]"
      style={{ background: kindColor(kind) }}
    />
  );
}

/** Timers only: minutes added afterwards have no time of day. */
const spans = (entries: readonly FocusEntryDto[], now: number) =>
  entries.flatMap((e) =>
    e.minutes === null ? [{ id: e.id, kind: e.kind, from: e.startedAt, to: e.endedAt ?? now }] : [],
  );

/** Energy since waking (a curve with the thresholds dashed) over a strip of the day's sessions. */
export function DayTimeline({
  st,
  entries,
  thresholds,
}: {
  st: FocusStateDto;
  entries: readonly FocusEntryDto[];
  thresholds: FocusSettings["thresholds"];
}) {
  const now = useNow(60_000);
  const from = st.dayStartedAt;
  const to = Math.max(now, from + 60 * MIN);
  const x = (t: number) => ((Math.min(to, Math.max(from, t)) - from) / (to - from)) * 100;
  const H = 56;
  const y = (level: number) => H - (level / 100) * H;
  const pts = st.points.filter((p) => p.t <= to);
  const curve = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t)} ${y(p.level)}`).join("");
  return (
    <div>
      <svg
        viewBox={`0 0 100 ${H}`}
        preserveAspectRatio="none"
        className="block w-full"
        style={{ height: H }}
        aria-hidden="true"
      >
        {[thresholds.suggest, thresholds.recommend, thresholds.urgent].map((v) => (
          <path
            key={v}
            d={`M0 ${y(v)}H100`}
            className="stroke-line"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {curve && (
          <path
            d={curve}
            fill="none"
            className="stroke-accent"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="relative mt-1 h-2.5 bg-line" aria-hidden>
        {spans(entries, now).map((s) => (
          <span
            key={s.id}
            className="absolute inset-y-0"
            style={{
              left: `${x(s.from)}%`,
              width: `${Math.max(0.8, x(s.to) - x(s.from))}%`,
              background: kindColor(s.kind),
            }}
          />
        ))}
      </div>
      <div className="num mt-1 flex justify-between text-[11px] text-ink-3">
        <span>{fmtTime(from)}</span>
        <span>{fmtTime(now)}</span>
      </div>
    </div>
  );
}

/** Today's minutes per kind, only the kinds that happened, each with its color. */
export function KindTotals({ st }: { st: FocusStateDto }) {
  const cols: { kind: SessionKind; min: number; extra?: number }[] = [
    { kind: "deep", min: st.deepMin, extra: st.deepSessions },
    { kind: "moderate", min: st.moderateMin },
    { kind: "call", min: st.callMin },
    { kind: "unfocus", min: st.unfocusMin },
    { kind: "relax", min: st.relaxMin },
    { kind: "nap", min: st.napMin },
  ];
  const shown = cols.filter((c) => c.min > 0);
  if (shown.length === 0) return null;
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-4">
      {shown.map((c) => (
        <div key={c.kind}>
          <div className="num text-[20px] leading-none font-semibold">
            {fmtDuration(c.min * MIN)}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ink-2">
            <KindMark kind={c.kind} />
            {KIND_LABEL[c.kind]}
            {c.extra ? ` · ${c.extra}` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
