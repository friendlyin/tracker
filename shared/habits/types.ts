import type { LocalDate } from "../time";
import type { HabitColor, HabitFields } from "./schemas";

export interface HabitDto extends HabitFields {
  id: string;
  position: number;
  /** Unix ms; days before it are not counted as missed. */
  createdAt: number;
}

/** Progress logged toward a habit: a habit entry, or a focus session of a time habit. */
export interface HabitEntryDto {
  id: string;
  habitId: string;
  /** Unix ms: when it was logged, or when a timer started. */
  at: number;
  /** Timers: when it stopped (null while running). Null for logged amounts. */
  endedAt: number | null;
  /** The amount (minutes for time habits); null for a timer, whose minutes come from its times. */
  amount: number | null;
  /** A focus session (a time habit's timer or added minutes). */
  session: boolean;
  /** A timer's countdown length in minutes (null: counts up, or not a timer). */
  targetMin: number | null;
  source: "app" | "mcp" | "whoop";
}

export interface HabitsDayDto {
  date: LocalDate;
  /** Active habits in their order. */
  habits: HabitDto[];
  /** The day's progress entries, and a running habit timer whatever day it started. */
  entries: HabitEntryDto[];
  /** Progress per habit on the earlier days of the week (Monday to the day before `date`). */
  week: Record<LocalDate, Record<string, number>>;
}

/** Habit attainment over a period: per habit, Σdone / Σdue of its units, and streaks. */
export interface HabitStatsDto {
  from: LocalDate;
  to: LocalDate;
  habits: {
    id: string;
    name: string;
    color: HabitColor;
    icon: HabitDto["icon"];
    period: HabitDto["period"];
    archived: boolean;
    /** Units in the period (due days, or weeks), and how much of them was done. */
    due: number;
    done: number;
    /** done / due (0–1); null with nothing due. */
    completion: number | null;
    /** Runs of fully done units (current: up to today; over the last year). */
    streak: { current: number; best: number };
    /** Each unit in the period: its day (a weekly habit's Sunday) and share done. */
    units: { date: LocalDate; done: number }[];
  }[];
}
