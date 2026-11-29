import type { MuscleGroup } from "./groups";
import type { Equipment } from "./seed";

// Rest between sets. One logged set covers both sides of a one-sided exercise, so its timer starts
// when the set is logged; the rest is shorter because each side already rested while the other
// worked.

export const REST_MIN_SEC = 15;
export const REST_MAX_SEC = 600;

/** Rest after each library exercise (seconds), by seed key. */
export const SEED_REST: Record<string, number> = {
  bench_press: 180,
  back_squat: 180,
  front_squat: 180,
  deadlift: 180,
  overhead_press: 180,
  barbell_row: 180,
  romanian_deadlift: 180,
  close_grip_bench: 180,
  incline_db_press: 120,
  db_bench_press: 120,
  chest_press_machine: 120,
  dip: 120,
  pull_up: 120,
  lat_pulldown: 120,
  cable_row: 120,
  db_shoulder_press: 120,
  leg_press: 120,
  hip_thrust: 120,
  bulgarian_split_squat: 90,
  db_row: 90,
  cable_fly: 90,
  leg_extension: 90,
  leg_curl: 90,
  barbell_curl: 90,
  db_curl: 90,
  hammer_curl: 90,
  cable_curl: 90,
  triceps_pushdown: 90,
  overhead_triceps_ext: 90,
  skull_crusher: 90,
  push_up: 90,
  lateral_raise: 60,
  rear_delt_fly: 60,
  face_pull: 60,
  hanging_leg_raise: 60,
  cable_crunch: 60,
  ab_wheel: 60,
  calf_press_leg_press: 60,
  standing_calf_raise: 60,
  seated_calf_raise: 60,
};

/** Library exercises done one side at a time. */
export const SEED_UNILATERAL: ReadonlySet<string> = new Set(["bulgarian_split_squat", "db_row"]);

interface RestInput {
  equipment: Equipment;
  muscles: readonly { group: MuscleGroup; contribution: number }[];
  unilateral: boolean;
}

const SMALL: ReadonlySet<MuscleGroup> = new Set(["shoulders", "core", "calves"]);

/**
 * A default for exercises without a set rest: heavy barbell compounds 180 s, other compounds 120 s,
 * isolation 90 s (60 s for shoulders, core and calves); one-sided exercises rest less.
 */
export function defaultRestSec(e: RestInput): number {
  const primary = e.muscles.find((m) => m.contribution === 1)?.group;
  const isolation = e.muscles.length === 1;
  if (isolation) {
    const base = primary && SMALL.has(primary) ? 60 : 90;
    return e.unilateral ? 45 : base;
  }
  if (e.unilateral) return 90;
  return e.equipment === "barbell" ? 180 : 120;
}

/** The rest after a set: the exercise's, or half of it (at least 30 s) after a warm-up. */
export function restAfter(kind: "warmup" | "working", exerciseRest: number): number {
  return kind === "warmup" ? Math.max(30, Math.round(exerciseRest / 2)) : exerciseRest;
}

/** When the rest after a set ends (Unix ms); null when no timer runs after it. */
export function restEndsAt(set: { performedAt: number; restSec: number | null }): number | null {
  return set.restSec ? set.performedAt + set.restSec * 1000 : null;
}
