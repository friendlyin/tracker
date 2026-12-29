import type { GoalProgress } from "../focus/goal";
import type { FocusGoal } from "../focus/settings";
import type { LocalDate } from "../time";
import { BLOCKS, type BlockKey, type ScoreSettings } from "./settings";

// The weekly score: each block turns the week's data into an attainment from 0 to 1, and the points
// are 1000 × the weighted mean of the blocks that apply. A new feature adds a block here.
//
// Day blocks (calories, protein, water) average the week's finished days; today counts only once it
// already scores 1 (calories only once it ends), so an unfinished day never lowers the score. Week blocks (sets, deep focus,
// habits) score progress so far against the whole week's target, so they climb during the week.

export interface ScoreDay {
  date: LocalDate;
  /** Null: nothing logged that day. */
  kcal: number | null;
  proteinG: number | null;
  /** Null: the target was switched off, so the day has nothing to score. */
  kcalTarget: number | null;
  proteinTarget: number | null;
  waterMl: number | null;
  waterTarget: number;
}

export interface WeekInput {
  /** Monday … the last day so far (today, or Sunday for a finished week). */
  days: ScoreDay[];
  /** The day still running (null for a finished week). */
  today: LocalDate | null;
  /** Σ min(done, target) and Σ target of working sets over the muscle groups. */
  sets: { done: number; target: number };
  focus: { goal: FocusGoal | null; progress: GoalProgress };
  /** Mean habit attainment (0–1); null without habits. */
  habits: number | null;
}

export interface BlockResult {
  key: BlockKey;
  /** 0–1; null when the block does not apply (no goal, no habits, nothing to score yet). */
  score: number | null;
  weight: number;
  /** What it measured, for "34/50" lines: done and target in `unit`. */
  done: number;
  target: number;
  unit: "days" | "sets" | "sessions" | "min" | "%";
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Calories: on target or under is 1; over the tolerance it falls linearly to 0 at `kcalZeroAt`. */
export function kcalDay(kcal: number, target: number, s: ScoreSettings): number {
  if (target <= 0) return 1;
  const over = kcal / target - 1;
  if (over <= s.kcalTolerance) return 1;
  if (over >= s.kcalZeroAt) return 0;
  return 1 - (over - s.kcalTolerance) / (s.kcalZeroAt - s.kcalTolerance);
}

/** Protein, water and sets: 1 from 95 % of the target, falling linearly to 0 at `floor`. */
export function higherDay(value: number, target: number, floor: number): number {
  if (target <= 0) return 1;
  const r = value / target;
  if (r >= 0.95) return 1;
  if (r <= floor) return 0;
  return (r - floor) / (0.95 - floor);
}

/**
 * Averages finished days; today joins only once it already scores 1 (never for a budget such as
 * calories, which can still be broken later that day).
 */
function dayBlock(
  w: WeekInput,
  score: (d: ScoreDay) => number | null,
  todayCounts = true,
): { score: number | null; done: number; target: number } {
  const vs: number[] = [];
  for (const d of w.days) {
    const v = score(d);
    if (v === null) continue;
    if (d.date === w.today && (v < 1 || !todayCounts)) continue;
    vs.push(v);
  }
  if (vs.length === 0) return { score: null, done: 0, target: 0 };
  return {
    score: vs.reduce((a, b) => a + b, 0) / vs.length,
    done: vs.filter((v) => v >= 1).length,
    target: vs.length,
  };
}

/** A day with nothing logged: 0, or left out (`unloggedZero` off; and always while it runs). */
const missing = (w: WeekInput, d: ScoreDay, s: ScoreSettings) =>
  s.unloggedZero && d.date !== w.today ? 0 : null;

export function weekBlocks(w: WeekInput, s: ScoreSettings): BlockResult[] {
  const out: Record<BlockKey, Omit<BlockResult, "key" | "weight">> = {
    kcal: {
      ...dayBlock(
        w,
        (d) =>
          d.kcalTarget === null
            ? null
            : d.kcal === null
              ? missing(w, d, s)
              : kcalDay(d.kcal, d.kcalTarget, s),
        false,
      ),
      unit: "days",
    },
    protein: {
      ...dayBlock(w, (d) =>
        d.proteinTarget === null
          ? null
          : d.proteinG === null
            ? missing(w, d, s)
            : higherDay(d.proteinG, d.proteinTarget, s.floor),
      ),
      unit: "days",
    },
    water: {
      ...dayBlock(w, (d) =>
        d.waterMl === null ? missing(w, d, s) : higherDay(d.waterMl, d.waterTarget, s.floor),
      ),
      unit: "days",
    },
    sets: {
      score: w.sets.target > 0 ? higherDay(w.sets.done, w.sets.target, 0) : null,
      done: Math.round(w.sets.done * 2) / 2,
      target: w.sets.target,
      unit: "sets",
    },
    focus: w.focus.goal
      ? {
          score: clamp(
            (w.focus.goal.unit === "sessions"
              ? w.focus.progress.sessions
              : w.focus.progress.minutes) / w.focus.goal.target,
          ),
          done:
            w.focus.goal.unit === "sessions" ? w.focus.progress.sessions : w.focus.progress.minutes,
          target: w.focus.goal.target,
          unit: w.focus.goal.unit === "sessions" ? "sessions" : "min",
        }
      : { score: null, done: 0, target: 0, unit: "sessions" },
    habits: {
      score: w.habits === null ? null : clamp(w.habits),
      done: w.habits === null ? 0 : Math.round(w.habits * 100),
      target: 100,
      unit: "%",
    },
  };
  return BLOCKS.map((key) => ({ key, weight: s.weights[key], ...out[key] }));
}

export interface WeekScore {
  points: number;
  /** 1–5. */
  level: number;
  blocks: BlockResult[];
}

/** Level 1 below the first threshold, up to 5. */
export const levelOf = (points: number, s: ScoreSettings) =>
  1 + s.levels.filter((t) => points >= t).length;

export function weekScore(w: WeekInput, s: ScoreSettings): WeekScore {
  const blocks = weekBlocks(w, s);
  const on = blocks.filter((b) => b.score !== null && b.weight > 0);
  const total = on.reduce((n, b) => n + b.weight, 0);
  const points =
    total > 0
      ? Math.round((1000 * on.reduce((n, b) => n + b.weight * (b.score ?? 0), 0)) / total)
      : 0;
  return { points, level: levelOf(points, s), blocks };
}

/** A block's share of the points (for "kcal 150" lines): its weight × score over the total weight. */
export function blockPoints(b: BlockResult, blocks: readonly BlockResult[]): number | null {
  if (b.score === null || b.weight === 0) return null;
  const total = blocks
    .filter((x) => x.score !== null && x.weight > 0)
    .reduce((n, x) => n + x.weight, 0);
  return Math.round((1000 * b.weight * b.score) / total);
}
