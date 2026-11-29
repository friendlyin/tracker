import type { SleepQuality } from "../focus/settings";
import type { LocalDate } from "../time";
import type { WhoopSleep, WhoopWorkout } from "./types";

// Pure mapping from WHOOP records to the app: which night a sleep belongs to, the sleep quality band
// from recovery, and which app sessions a nap or an activity belongs to.

const MIN = 60_000;

/** "+01:00" / "-05:30" → offset in ms. */
export function offsetMs(offset: string): number {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  if (!m) return 0;
  const ms = (Number(m[2]) * 60 + Number(m[3])) * MIN;
  return m[1] === "-" ? -ms : ms;
}

/** The local date of an instant at a WHOOP timezone offset. */
export const dateAt = (instant: number, offset: string): LocalDate =>
  new Date(instant + offsetMs(offset)).toISOString().slice(0, 10);

/** Minutes asleep: in bed minus awake. */
export const asleepMin = (s: WhoopSleep) =>
  s.score
    ? (s.score.stage_summary.total_in_bed_time_milli -
        s.score.stage_summary.total_awake_time_milli) /
      MIN
    : null;

/**
 * The night that ended on each morning: per local date of the end, the longest sleep that is not a
 * nap.
 */
export function nights(
  sleeps: readonly WhoopSleep[],
  dateOf: (s: WhoopSleep) => LocalDate = (s) => dateAt(Date.parse(s.end), s.timezone_offset),
): Map<LocalDate, WhoopSleep> {
  const out = new Map<LocalDate, WhoopSleep>();
  for (const s of sleeps) {
    if (s.nap) continue;
    const date = dateOf(s);
    const prev = out.get(date);
    const len = (x: WhoopSleep) => Date.parse(x.end) - Date.parse(x.start);
    if (!prev || len(s) > len(prev)) out.set(date, s);
  }
  return out;
}

/** The sleep quality band: below `ok` bad, from `good` good, in between ok (default 60 and 85). */
export function qualityOf(recovery: number, bands: { ok: number; good: number }): SleepQuality {
  if (recovery < bands.ok) return "bad";
  if (recovery >= bands.good) return "good";
  return "ok";
}

export interface Span {
  id: string;
  from: number;
  to: number;
}

const overlap = (a: Span, b: Span) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));

/**
 * The session a WHOOP span belongs to: the one it overlaps most, if that covers at least half of the
 * shorter of the two.
 */
export function matchSpan(target: Span, sessions: readonly Span[]): Span | null {
  let best: Span | null = null;
  let bestMs = 0;
  for (const s of sessions) {
    const ms = overlap(target, s);
    const shorter = Math.min(target.to - target.from, s.to - s.from);
    if (shorter > 0 && ms >= shorter / 2 && ms > bestMs) {
      best = s;
      bestMs = ms;
    }
  }
  return best;
}

/** A nap's stages for the session it becomes or matches. */
export function napDetail(s: WhoopSleep) {
  const st = s.score?.stage_summary;
  if (!st) return {};
  return {
    efficiency: s.score?.sleep_efficiency_percentage,
    lightMin: Math.round(st.total_light_sleep_time_milli / MIN),
    deepMin: Math.round(st.total_slow_wave_sleep_time_milli / MIN),
    remMin: Math.round(st.total_rem_sleep_time_milli / MIN),
  };
}

/** An activity's heart rate for the session it matches. */
export function activityDetail(w: WhoopWorkout, restingHr: number | null) {
  return {
    ...(w.score ? { avgHr: w.score.average_heart_rate, maxHr: w.score.max_heart_rate } : {}),
    ...(restingHr !== null ? { restingHr } : {}),
    ...(w.sport_name ? { sport: w.sport_name } : {}),
  };
}

export const spanOf = (r: { id: string; start: string; end: string }): Span => ({
  id: r.id,
  from: Date.parse(r.start),
  to: Date.parse(r.end),
});
