import { z } from "zod";
import { addDays, type LocalDate, localDate } from "./time";

// The user's day schedule (wake and sleep time, local "HH:MM"). Water and focus drift differently
// while awake and asleep. Times follow the user's current timezone. Approximation: on a night with a
// DST change the next boundary can be off by the shift (one hour, twice a year).

export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");

export interface DaySchedule {
  wakeTime: string;
  sleepTime: string;
  /**
   * The real night where it is known (from WHOOP, or a wake time set by hand), by local date:
   * `wake` = when the user woke up that day, `bed` = when they went to sleep the night before
   * (Unix ms). Other days follow `wakeTime` and `sleepTime`.
   */
  days?: Record<LocalDate, { wake?: number; bed?: number }>;
}

const hasDays = (s: DaySchedule) => s.days !== undefined && Object.keys(s.days).length > 0;

export type Phase = "awake" | "asleep";

const DAY_MIN = 24 * 60;
const MIN = 60_000;
const DAY_MS = DAY_MIN * MIN;

export const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Awake hours per day. Equal wake and sleep times mean awake all day. */
export function awakeHours(s: DaySchedule): number {
  const w = toMinutes(s.wakeTime);
  const sl = toMinutes(s.sleepTime);
  if (w === sl) return 24;
  return ((((sl - w) % DAY_MIN) + DAY_MIN) % DAY_MIN) / 60;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(instant: number, tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(instant))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
}

/** Milliseconds since local midnight (an integer, so boundary checks are exact). */
export function msOfDay(instant: number, tz: string): number {
  const p = parts(instant, tz);
  return ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 + (((instant % 1000) + 1000) % 1000);
}

/** The timezone's offset from UTC at `instant`, in ms. */
function offsetAt(instant: number, tz: string): number {
  const p = parts(instant, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant of local `date` at `time` ("HH:MM") in `tz`. */
export function zonedInstant(date: LocalDate, time: string, tz: string): number {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const first = guess - offsetAt(guess, tz);
  return guess - offsetAt(first, tz);
}

export function isAwake(instant: number, s: DaySchedule, tz: string): boolean {
  if (hasDays(s)) {
    const d = localDate(instant, tz);
    return [addDays(d, -1), d].some(
      (x) => wakeInstant(x, s, tz) <= instant && instant < sleepInstant(x, s, tz),
    );
  }
  return isAwakeByClock(instant, s, tz);
}

function isAwakeByClock(instant: number, s: DaySchedule, tz: string): boolean {
  const w = toMinutes(s.wakeTime) * MIN;
  const sl = toMinutes(s.sleepTime) * MIN;
  if (w === sl) return true;
  const m = msOfDay(instant, tz);
  return w < sl ? m >= w && m < sl : m >= w || m < sl;
}

export const phaseAt = (instant: number, s: DaySchedule, tz: string): Phase =>
  isAwake(instant, s, tz) ? "awake" : "asleep";

/** The next wake or sleep boundary strictly after `instant`. */
export function nextPhaseChange(instant: number, s: DaySchedule, tz: string): number {
  if (hasDays(s)) {
    const d = localDate(instant, tz);
    const ahead = [-1, 0, 1, 2]
      .map((n) => addDays(d, n))
      .flatMap((x) => [wakeInstant(x, s, tz), sleepInstant(x, s, tz)])
      .filter((t) => t > instant);
    return ahead.length > 0 ? Math.min(...ahead) : Number.POSITIVE_INFINITY;
  }
  return nextChangeByClock(instant, s, tz);
}

function nextChangeByClock(instant: number, s: DaySchedule, tz: string): number {
  const w = toMinutes(s.wakeTime) * MIN;
  const sl = toMinutes(s.sleepTime) * MIN;
  if (w === sl) return Number.POSITIVE_INFINITY;
  const m = msOfDay(instant, tz);
  let d = DAY_MS;
  for (const b of [w, sl]) {
    const ahead = (((b - m) % DAY_MS) + DAY_MS) % DAY_MS;
    if (ahead > 0 && ahead < d) d = ahead;
  }
  return instant + d;
}

/** When the day `date` starts: the real wake time where known, else the schedule's. */
export const wakeInstant = (date: LocalDate, s: DaySchedule, tz: string) =>
  s.days?.[date]?.wake ?? zonedInstant(date, s.wakeTime, tz);

/**
 * The sleep time that ends the day woken up on `date` (Infinity when awake all day): the real
 * bedtime where known (stored with the next day's wake), else the schedule's.
 */
export function sleepInstant(date: LocalDate, s: DaySchedule, tz: string): number {
  const wake = wakeInstant(date, s, tz);
  const bed = s.days?.[addDays(date, 1)]?.bed;
  if (bed !== undefined && bed > wake) return bed;
  const byClock = nextChangeByClock(zonedInstant(date, s.wakeTime, tz), s, tz);
  // A late real wake can pass the scheduled bedtime: then the day runs a scheduled awake span.
  return byClock > wake ? byClock : wake + awakeHours(s) * 60 * MIN;
}

/** The local date of the most recent wake time at or before `now`. */
export function wakeDate(now: number, s: DaySchedule, tz: string): LocalDate {
  const today = localDate(now, tz);
  return wakeInstant(today, s, tz) <= now ? today : addDays(today, -1);
}

/** The most recent wake time at or before `now`. */
export const lastWake = (now: number, s: DaySchedule, tz: string) =>
  wakeInstant(wakeDate(now, s, tz), s, tz);

/** The day schedule as a level-engine clock (`LevelClock`). */
export const scheduleClock = (s: DaySchedule, tz: string) => ({
  phaseAt: (t: number) => phaseAt(t, s, tz),
  nextChange: (t: number) => nextPhaseChange(t, s, tz),
});

/** The schedule with the real nights of these days (sleep entries with a wake or bed time). */
export function withNights(
  s: DaySchedule,
  nights: readonly { date: LocalDate; wakeAt?: number; bedAt?: number }[],
): DaySchedule {
  const days: NonNullable<DaySchedule["days"]> = {};
  for (const n of nights) {
    if (n.wakeAt === undefined && n.bedAt === undefined) continue;
    days[n.date] = {
      ...(n.wakeAt !== undefined ? { wake: n.wakeAt } : {}),
      ...(n.bedAt !== undefined ? { bed: n.bedAt } : {}),
    };
  }
  return Object.keys(days).length > 0 ? { ...s, days } : s;
}
