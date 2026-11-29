import { useMemo } from "react";
import {
  dayStatus,
  isDone,
  type Place,
  placeOf,
  progress,
  type WeekStatus,
  weekStatus,
} from "../../../shared/habits/logic";
import type { HabitDto, HabitsDayDto } from "../../../shared/habits/types";
import { useNow } from "../../lib/useNow";
import { runningEntry, useHabitsDay } from "./api";

export interface HabitRowState {
  habit: HabitDto;
  /** The day's progress. */
  amount: number;
  /** Where it sits on the day's list (see `placeOf`). */
  place: Place;
  /** The day's target met (a weekly total: the week's). */
  done: boolean;
  /** A weekly goal's progress in its measure so far; null for day habits. */
  week: WeekStatus | null;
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
    const week = weekStatus(habit, d.date, d.week, amount);
    return {
      habit,
      amount,
      place: placeOf(habit, d.date, d.week, amount),
      done: week && habit.weekMeasure === "total" ? week.met : isDone(habit, amount),
      week,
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
export function weekText(h: HabitDto, week: WeekStatus) {
  const { done, target } = week;
  if (h.weekMeasure === "days") return `${done}/${target} days`;
  if (h.kind === "time") return `${Math.floor(done + 1e-9)}/${target} min`;
  if (h.kind === "check") return `${done}/${target}×`;
  return `${num(done)}/${num(target)}${h.unit ? ` ${h.unit}` : ""}`;
}

/** What a weekly total still needs: "45 min", "2×", "8 km". */
function needAmount(h: HabitDto, need: number) {
  if (h.kind === "time") return `${Math.ceil(need - 1e-9)} min`;
  if (h.kind === "check") return `${need}×`;
  return `${num(need)}${h.unit ? ` ${h.unit}` : ""}`;
}

/**
 * A weekly goal in words, from what it still needs: "1 more day · 4 days left", "45 min more ·
 * today"; "3/3 days" once met, "1/3 days" when it can no longer be.
 */
export function needText(h: HabitDto, w: WeekStatus) {
  // Met, or more days needed than are left: just the progress.
  if (w.met || (h.weekMeasure === "days" && w.need > w.daysLeft)) return weekText(h, w);
  const need =
    h.weekMeasure === "days"
      ? `${w.need} more day${w.need === 1 ? "" : "s"}`
      : `${needAmount(h, w.need)} more`;
  const left = w.daysLeft === 1 ? "today" : `${w.daysLeft} days left`;
  return `${need} · ${left}`;
}
