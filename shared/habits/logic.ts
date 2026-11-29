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
 * A weekly `days` habit becomes due today when the days left (today included) are just enough for
 * the days still needed and today is not done yet.
 */
export function pressing(
  h: Plan & { id: string },
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
): boolean {
  if (!isWeekly(h) || h.weekMeasure !== "days" || isDone(h, todayAmount)) return false;
  const before = weekDone(h, today, week, 0);
  const needed = (h.weekTarget ?? 0) - before;
  return needed > 0 && needed >= daysLeftInWeek(today);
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
    const wasPressing = isWeekly(h) && pressing(h, date, week, 0);
    if (!isDue(h, date) && !wasPressing) continue;
    due++;
    if (isDone(h, amount)) done++;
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

export type Dot = "done" | "missed" | "due" | "off";

/**
 * Monday to Sunday of the week containing `today`: done (also on a day it wasn't due), missed (a
 * past due day not done), due (today or later), off (not due, or before the habit existed: `since`).
 */
export function weekDots(
  h: HabitDto,
  today: LocalDate,
  week: WeekAmounts,
  todayAmount: number,
  since: LocalDate = "0000-01-01",
): Dot[] {
  const { start } = weekRange(today);
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const amount = d === today ? todayAmount : (week[d]?.[h.id] ?? 0);
    // A weekly goal: a day counts when it moved the goal (met the day's target, or any amount).
    if (isWeekly(h)) {
      const counts = h.weekMeasure === "days" ? isDone(h, amount) : amount > 0;
      return d <= today && counts ? "done" : "off";
    }
    if (d <= today && isDone(h, amount)) return "done";
    if (!isDue(h, d) || d < since) return "off";
    return d < today ? "missed" : "due";
  });
}
