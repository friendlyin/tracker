import { useMemo } from "react";
import {
  dayStatus,
  isDone,
  isDue,
  isWeekly,
  pressing,
  progress,
  weekDone,
  weekMet,
} from "../../../shared/habits/logic";
import type { HabitDto, HabitsDayDto } from "../../../shared/habits/types";
import { useNow } from "../../lib/useNow";
import { runningEntry, useHabitsDay } from "./api";

export interface HabitRowState {
  habit: HabitDto;
  /** The day's progress. */
  amount: number;
  /** Due that day: planned on its weekday, or a weekly goal that can't wait any longer. */
  due: boolean;
  /** The day's target met (a weekly total: the week's). */
  done: boolean;
  /** A weekly goal: progress in its measure so far, and the target. */
  week: { done: number; target: number; met: boolean } | null;
}

/** A day's habits (today, or the past day `date`) with live progress (a timer ticks every 15 s). */
export function useHabitsToday(date?: string | null) {
  const { data } = useHabitsDay(date);
  const running = runningEntry(data);
  const tick = useNow(running ? 15_000 : 60_000);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tick re-runs it
  return useMemo(() => (data ? today(data, Date.now()) : undefined), [data, tick]);
}

function today(d: HabitsDayDto, now: number) {
  const rows: HabitRowState[] = d.habits.map((habit) => {
    const amount = progress(habit.id, d.entries, now);
    if (!isWeekly(habit))
      return { habit, amount, due: isDue(habit, d.date), done: isDone(habit, amount), week: null };
    const done = weekDone(habit, d.date, d.week, amount);
    const met = weekMet(habit, done);
    return {
      habit,
      amount,
      due: pressing(habit, d.date, d.week, 0),
      done: habit.weekMeasure === "total" ? met : isDone(habit, amount),
      week: { done, target: habit.weekTarget ?? 0, met },
    };
  });
  return {
    d,
    rows,
    status: dayStatus(d.habits, d.date, d.entries, now, d.week),
    running: runningEntry(d),
  };
}

const num = (n: number) => String(Math.round(n * 10) / 10);

/** "4/10 min", "20/50", "12/20 pages"; empty for a check. */
export function progressText(h: HabitDto, amount: number) {
  if (h.kind === "check") return "";
  const target = h.target ?? 0;
  if (h.kind === "time") return `${Math.floor(amount + 1e-9)}/${target} min`;
  if (h.kind === "amount") return `${num(amount)}/${num(target)}${h.unit ? ` ${h.unit}` : ""}`;
  return `${num(amount)}/${num(target)}`;
}

/** A weekly goal: "2/3 days", "45/120 min", "3/5×", "12/20 km". */
export function weekText(h: HabitDto, week: NonNullable<HabitRowState["week"]>) {
  const { done, target } = week;
  if (h.weekMeasure === "days") return `${done}/${target} days`;
  if (h.kind === "time") return `${Math.floor(done + 1e-9)}/${target} min`;
  if (h.kind === "check") return `${done}/${target}×`;
  return `${num(done)}/${num(target)}${h.unit ? ` ${h.unit}` : ""}`;
}
