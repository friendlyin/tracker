import { addDays, daysLeftInWeek, isoWeekday, type LocalDate, weekRange } from "../time";
import type { HabitDto, HabitEntryDto } from "./types";

const MIN = 60_000;

type Plan = Pick<HabitDto, "kind" | "target" | "days" | "period" | "weekMeasure" | "weekTarget">;
/** Progress per day: date → habit id → amount. */
export type WeekAmounts = Record<LocalDate, Record<string, number>>;

export const dayBit = (d: LocalDate) => 1 << (isoWeekday(d) - 1);
/** Planned on that weekday (weekly habits are not planned on days). */
export const isDue = (h: Pick<HabitDto, "days" | "period">, d: LocalDate) =>
  h.period !== "week" && (h.days & dayBit(d)) !== 0;

/** What counts as done for a day: 1 for a check, else the day's target. */
export const goal = (h: Pick<HabitDto, "kind" | "target">) =>
  h.kind === "check" ? 1 : (h.target ?? 1);

export const isWeekly = (h: Pick<HabitDto, "period">) => h.period === "week";

/**
 * A weekly habit's progress in its measure up to `today` (`todayAmount` for today): days on which
 * the day's target was met, or the week's total.
 */
export function weekDone(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): number {
  const { start } = weekRange(today);
  let n = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const a = d === today ? todayAmount : (week[d]?.[h.id] ?? 0);
    n += h.weekMeasure === "days" ? (isDone(h, a) ? 1 : 0) : a;
  }
  return n;
}

export const weekMet = (h: Pick<HabitDto, "weekTarget">, done: number) =>
  done >= (h.weekTarget ?? 1) - 1e-9;

/**
 * A weekly goal that can't wait any longer (`todayAmount`: today's progress so far):
 * - `days`: the days left (today included) are just enough for the days still needed, and today is
 *   not done yet;
 * - `total`: the last day of the week, and the total isn't reached yet.
 */
export function pressing(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): boolean {
  if (!isWeekly(h)) return false;
  if (h.weekMeasure === "total")
    return daysLeftInWeek(today) === 1 && !weekMet(h, weekDone(h, today, week, todayAmount));
  if (isDone(h, todayAmount)) return false;
  const before = weekDone(h, today, week, 0);
  const needed = (h.weekTarget ?? 0) - before;
  return needed > 0 && needed >= daysLeftInWeek(today);
}

/** Done for the day: the day's target met; a weekly total: the week's total reached. */
export function doneOn(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): boolean {
  if (isWeekly(h) && h.weekMeasure === "total")
    return weekMet(h, weekDone(h, today, week, todayAmount));
  return isDone(h, todayAmount);
}

/** An entry's amount; a timer counts its minutes so far. */
export const entryAmount = (e: HabitEntryDto, now: number) =>
  e.amount ?? Math.max(0, (e.endedAt ?? now) - e.at) / MIN;

export function progress(habitId: string, entries: readonly HabitEntryDto[], now: number) {
  return entries.filter((e) => e.habitId === habitId).reduce((n, e) => n + entryAmount(e, now), 0);
}

export const isDone = (h: Pick<HabitDto, "kind" | "target">, amount: number) =>
  amount >= goal(h) - 1e-9;

export interface DayStatus {
  /** Habits due that day. */
  due: number;
  /** Due habits done. */
  done: number;
  left: number;
}

/**
 * Day habits due on `date`, and weekly `days` habits that can't wait any longer (`pressing`), with
 * how many are done. Weekly habits done that day count as done.
 */
export function dayStatus(
  habits: readonly HabitDto[],
  date: LocalDate,
  entries: readonly HabitEntryDto[],
  now: number,
  week: WeekAmounts = {},
): DayStatus {
  let due = 0;
  let done = 0;
  for (const h of habits) {
    const amount = progress(h.id, entries, now);
    if (!isDue(h, date) && !pressing(h, date, week, 0)) continue;
    due++;
    if (doneOn(h, date, week, amount)) done++;
  }
  return { due, done, left: due - done };
}

/**
 * Minutes still needed for a time habit (at least 1): the default countdown. A weekly total counts
 * down what is left of the week (`weekSoFar`: the week's minutes before this session).
 */
export function minutesLeft(h: Plan, amount: number, weekSoFar = 0): number {
  const left =
    isWeekly(h) && h.weekMeasure === "total"
      ? (h.weekTarget ?? 1) - weekSoFar - amount
      : goal(h) - amount;
  return Math.max(1, Math.ceil(left - 1e-9));
}

/**
 * Where a habit sits on a day's list:
 * - `today`: due that day (planned on its weekday, or a weekly goal that can't wait);
 * - `week`: a weekly goal still open that can be moved that day;
 * - `done`: done that day;
 * - `rest`: nothing to do (not planned that day, or the week's goal already met).
 */
export type Place = "today" | "week" | "done" | "rest";

export function placeOf(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): Place {
  if (!isWeekly(h)) return isDone(h, todayAmount) ? "done" : isDue(h, today) ? "today" : "rest";
  if (h.weekMeasure === "total") {
    if (weekMet(h, weekDone(h, today, week, todayAmount))) return todayAmount > 0 ? "done" : "rest";
  } else {
    if (isDone(h, todayAmount)) return "done";
    if (weekMet(h, weekDone(h, today, week, 0))) return "rest";
  }
  return pressing(h, today, week, todayAmount) ? "today" : "week";
}

/** A weekly goal on a day: progress in its measure, the target, what is still needed, days left. */
export interface WeekStatus {
  done: number;
  target: number;
  met: boolean;
  /** Days (or the total) still needed; 0 once met. */
  need: number;
  /** Days left in the week, that day included. */
  daysLeft: number;
}

export function weekStatus(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): WeekStatus | null {
  if (!isWeekly(h)) return null;
  const done = weekDone(h, today, week, todayAmount);
  const target = h.weekTarget ?? 0;
  return {
    done,
    target,
    met: weekMet(h, done),
    need: Math.max(0, target - done),
    daysLeft: daysLeftInWeek(today),
  };
}
