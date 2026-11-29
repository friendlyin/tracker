import { addDays, type LocalDate, weekRange } from "../time";
import { goal, isDone, isDue, isWeekly, type WeekAmounts } from "./logic";
import type { HabitDto } from "./types";

// Habit attainment, for stats and the weekly score. Each habit gets "units" to fill: a day habit one
// per due day, a weekly habit one per week (counted on its Sunday). A unit's `done` is 0–1: partial
// progress counts partly. Completion over any period is Σdone / Σdue, so it does not depend on how
// many habits there are.

export interface Unit {
  habitId: string;
  /** The day it is counted on: the due day, or a weekly habit's Sunday. */
  date: LocalDate;
  done: number;
}

type H = Pick<
  HabitDto,
  "id" | "kind" | "target" | "days" | "period" | "weekMeasure" | "weekTarget" | "createdAt"
>;

const share = (amount: number, target: number) => Math.min(1, Math.max(0, amount / target));

/** A day habit's unit on `date`, or null when it was not due (or did not exist yet: `since`). */
export function dayUnit(h: H, date: LocalDate, amount: number, since: LocalDate): Unit | null {
  if (isWeekly(h) || !isDue(h, date) || date < since) return null;
  return { habitId: h.id, date, done: share(amount, goal(h)) };
}

/**
 * A weekly habit's unit for the week of `date`, from that week's amounts up to `upTo` (the whole
 * week once it is over). Null for a day habit or a week before the habit existed.
 */
export function weekUnit(
  h: H,
  date: LocalDate,
  amounts: WeekAmounts,
  upTo: LocalDate,
  since: LocalDate,
): Unit | null {
  const { start, end } = weekRange(date);
  if (!isWeekly(h) || end < since) return null;
  let n = 0;
  for (let d = start; d <= end && d <= upTo; d = addDays(d, 1)) {
    const a = amounts[d]?.[h.id] ?? 0;
    n += h.weekMeasure === "days" ? (isDone(h, a) ? 1 : 0) : a;
  }
  return { habitId: h.id, date: end, done: share(n, h.weekTarget ?? 1) };
}

/** Every unit of [from, to]: due days of day habits, and weeks ending in the range. */
export function units(
  habits: readonly H[],
  amounts: WeekAmounts,
  from: LocalDate,
  to: LocalDate,
  sinceOf: (h: H) => LocalDate,
): Unit[] {
  const out: Unit[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const h of habits) {
      const since = sinceOf(h);
      const u = isWeekly(h)
        ? weekRange(d).end === d
          ? weekUnit(h, d, amounts, to, since)
          : null
        : dayUnit(h, d, amounts[d]?.[h.id] ?? 0, since);
      if (u) out.push(u);
    }
  }
  return out;
}

/**
 * This week's attainment per habit and overall, as the week stands on `today`. Day habits average
 * their due days so far (today counts only once done, so an unfinished day never lowers it); a
 * weekly habit is its progress so far against the whole week's target.
 */
export function weekAttainment(
  habits: readonly H[],
  amounts: WeekAmounts,
  today: LocalDate,
  sinceOf: (h: H) => LocalDate,
  /** `today` is over (a finished week up to its Sunday): it counts like any other day. */
  closed = false,
): { perHabit: Record<string, number>; overall: number | null } {
  const { start } = weekRange(today);
  const perHabit: Record<string, number> = {};
  for (const h of habits) {
    const since = sinceOf(h);
    if (isWeekly(h)) {
      const u = weekUnit(h, today, amounts, today, since);
      if (u) perHabit[h.id] = u.done;
      continue;
    }
    const us: Unit[] = [];
    for (let d = start; d <= today; d = addDays(d, 1)) {
      const u = dayUnit(h, d, amounts[d]?.[h.id] ?? 0, since);
      if (u && (d < today || closed || u.done >= 1)) us.push(u);
    }
    if (us.length > 0) perHabit[h.id] = us.reduce((n, u) => n + u.done, 0) / us.length;
  }
  const vs = Object.values(perHabit);
  return { perHabit, overall: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null };
}

/** Current and best run of fully done units, in date order (leave out a unit still open). */
export function streaks(us: readonly Unit[]): { current: number; best: number } {
  let run = 0;
  let best = 0;
  for (const u of us) {
    run = u.done >= 1 - 1e-9 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}
