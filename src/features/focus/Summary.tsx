import { isRestore, type SessionKind } from "../../../shared/focus/schemas";
import type { FocusInputsDto, FocusStateDto } from "../../../shared/focus/types";
import type { LevelState } from "../../../shared/level/engine";
import { daysLeftInWeek } from "../../../shared/time";
import { useVariant } from "../../dev/variants";
import { fmtDuration, fmtElapsed } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { cx } from "../../ui/cx";
import { ProgressBar } from "../../ui/ProgressBar";

// Focus energy now and where it is heading. Suggest colours the number; recommend also outlines the
// home tile; urgent fills it.

const MIN = 60_000;

export const KIND_LABEL: Record<SessionKind, string> = {
  deep: "Deep",
  moderate: "Moderate",
  call: "Call",
  unfocus: "Unfocus",
  relax: "Relax",
  nap: "Nap",
  other: "Other",
};

/** "Deep", "Moderate · podcast", or a time habit's name. */
export const sessionLabel = (
  e: { kind: SessionKind; tag: string | null; habitId: string | null },
  habitNames: Map<string, string>,
) => {
  const habit = e.habitId ? habitNames.get(e.habitId) : undefined;
  if (habit) return habit;
  return e.tag ? `${KIND_LABEL[e.kind]} · ${e.tag}` : KIND_LABEL[e.kind];
};

export const energyTone = (state: LevelState) => (state === "ok" ? undefined : "text-warn");

/** "↓ 40 in 1 h 20" (or "↑ 60 in 12 min" while resting). */
function nextLine(st: FocusStateDto, now = Date.now()): string | null {
  if (!st.next) return null;
  const rising = !!st.running && isRestore(st.running.kind);
  return `${rising ? "↑" : "↓"} ${st.next.level} in ${fmtDuration(st.next.reachedAt - now)}`;
}

/** Elapsed time of the running timer, ticking every second. */
export function Elapsed({ since, className }: { since: number; className?: string }) {
  const now = useNow(1000);
  return <span className={cx("num", className)}>{fmtElapsed(now - since)}</span>;
}

function Energy({ st, size = 52 }: { st: FocusStateDto; size?: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <span
        className={cx("num leading-none font-semibold", energyTone(st.state))}
        style={{ fontSize: size }}
      >
        {st.energy}
      </span>
      <span className="text-[13px] text-ink-2">of {st.ceiling}</span>
    </div>
  );
}

function Next({ st }: { st: FocusStateDto }) {
  const line = nextLine(st);
  return <div className="num mt-1 h-5 text-[13px] text-ink-2">{line}</div>;
}

type P = { d: FocusInputsDto; st: FocusStateDto };

/** Energy, the forecast, and a 0–100 bar with ticks at the thresholds (`bar`: off when a curve shows it). */
export function Summary({ d, st, bar = true }: P & { bar?: boolean }) {
  const t = d.settings.thresholds;
  return (
    <div>
      <Energy st={st} />
      <Next st={st} />
      {bar && (
        <div className="relative mt-4">
          <ProgressBar value={st.energy} max={100} tone={st.state === "ok" ? "accent" : "warn"} />
          {[t.suggest, t.recommend, t.urgent].map((v) => (
            <span
              key={v}
              className="absolute -top-1 h-3.5 w-px bg-ink-3"
              style={{ left: `${v}%` }}
              aria-hidden="true"
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Today's minutes per tier; calls, relaxation and naps only once there are some. */
export function Totals({ st }: { st: FocusStateDto }) {
  const cols = [
    { label: KIND_LABEL.deep, min: st.deepMin, extra: st.deepSessions || null },
    { label: KIND_LABEL.moderate, min: st.moderateMin, extra: null },
    { label: KIND_LABEL.unfocus, min: st.unfocusMin, extra: null },
    { label: KIND_LABEL.call, min: st.callMin, extra: null, optional: true },
    { label: KIND_LABEL.relax, min: st.relaxMin, extra: null, optional: true },
    { label: KIND_LABEL.nap, min: st.napMin, extra: null, optional: true },
  ].filter((c) => !c.optional || c.min > 0);
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-4">
      {cols.map((c) => (
        <div key={c.label}>
          <div className="num text-[20px] leading-none font-semibold">
            {fmtDuration(c.min * MIN)}
          </div>
          <div className="mt-1 text-[12px] text-ink-2">
            {c.label}
            {c.extra !== null && ` · ${c.extra}`}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * This week's deep focus goal, the top of the focus screen. Variant `focus.goal`: `hero` (a large
 * count over a thick bar) or `strip` (one line over an edge-to-edge bar). Sessions show as segments.
 */
export function WeekGoal({ st }: { st: FocusStateDto }) {
  const goal = st.week.goal;
  const View = useVariant("focus.goal", { hero: GoalHero, strip: GoalStrip });
  if (!goal) return null;
  const done = goal.unit === "sessions" ? st.week.sessions : st.week.minutes;
  return (
    <View done={done} target={goal.target} unit={goal.unit} daysLeft={daysLeftInWeek(st.date)} />
  );
}

type GoalProps = {
  done: number;
  target: number;
  unit: "sessions" | "minutes";
  /** Days left in the week, today included. */
  daysLeft: number;
};

const met = (p: GoalProps) => p.done >= p.target;

const amount = (n: number, unit: GoalProps["unit"]) =>
  unit === "sessions" ? String(n) : fmtDuration(n * MIN);

/** "2 to go · 4 days left", "1 to go · today", "done". */
function leftText(p: GoalProps) {
  if (met(p)) return "done";
  const days = p.daysLeft === 1 ? "today" : `${p.daysLeft} days left`;
  return `${amount(p.target - p.done, p.unit)} to go · ${days}`;
}

/** Thick bar; one segment per session when there are few enough. */
function GoalTrack({ p, className }: { p: GoalProps; className?: string }) {
  const fill = met(p) ? "bg-ok" : "bg-accent";
  if (p.unit === "sessions" && p.target <= 14)
    return (
      <div className={cx("flex gap-1", className)} aria-hidden>
        {Array.from({ length: p.target }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one segment per session of the goal
          <span key={i} className={cx("h-full flex-1", i < p.done ? fill : "bg-line")} />
        ))}
      </div>
    );
  return (
    <div className={cx("bg-line", className)} aria-hidden>
      <div
        className={cx("h-full", fill)}
        style={{ width: `${Math.min(1, p.done / p.target) * 100}%` }}
      />
    </div>
  );
}

function GoalHero(p: GoalProps) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="num text-[40px] leading-none font-semibold">{amount(p.done, p.unit)}</span>
        <span className="num text-[17px] text-ink-2">/ {amount(p.target, p.unit)}</span>
        <span className="ml-auto text-[13px] text-ink-2">Deep this week</span>
      </div>
      <GoalTrack p={p} className="mt-3 h-3" />
      <div className={cx("num mt-2 text-[13px]", met(p) ? "text-ok" : "text-ink-2")}>
        {leftText(p)}
      </div>
    </div>
  );
}

function GoalStrip(p: GoalProps) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[17px] font-semibold">
          Deep{" "}
          <span className="num">
            {amount(p.done, p.unit)}/{amount(p.target, p.unit)}
          </span>
        </span>
        <span className={cx("num text-[13px]", met(p) ? "text-ok" : "text-ink-2")}>
          {leftText(p)}
        </span>
      </div>
      <GoalTrack p={p} className="-mx-4 mt-2 h-2" />
    </div>
  );
}
