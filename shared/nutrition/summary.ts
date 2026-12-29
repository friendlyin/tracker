import {
  type Amounts,
  eachNutrient,
  NUTRIENT_KEYS,
  type NutrientKey,
  type OptionalKey,
  roundNutrient,
} from "./nutrients";
import type { DayTargets, DayType } from "./settings";

export interface MealAmounts extends Amounts {
  kcal: number;
  proteinG: number;
}

/** A supplement taken: what one dose contains, and how many doses. */
export interface DoseAmounts {
  nutrients: Amounts;
  count: number;
}

/** Null: there are meals, but no amount is known for that nutrient. */
export type Totals = { kcal: number; proteinG: number } & Record<OptionalKey, number | null>;

/**
 * Day totals over meals and supplements. A meal without an amount is unknown and adds nothing; a
 * supplement without one does not contain it.
 */
export function dayTotals(
  meals: readonly MealAmounts[],
  supplements: readonly DoseAmounts[] = [],
): Totals {
  return eachNutrient((k) => {
    const known = [
      ...meals.map((m) => m[k]),
      ...supplements.map((s) => {
        const v = s.nutrients[k];
        return v == null ? null : v * s.count;
      }),
    ].filter((v) => v != null);
    if (known.length === 0 && meals.length > 0) return null;
    return roundNutrient(
      k,
      known.reduce((a, b) => a + b, 0),
    );
  }) as Totals;
}

/** How many meals have no amount for a nutrient; nutrients known for every meal are left out. */
export function unknownMeals(meals: readonly MealAmounts[]): Partial<Record<NutrientKey, number>> {
  const out: Partial<Record<NutrientKey, number>> = {};
  for (const k of NUTRIENT_KEYS) {
    const n = meals.filter((m) => m[k] == null).length;
    if (n > 0) out[k] = n;
  }
  return out;
}

export interface DayStatus {
  totals: Totals;
  /** Null: the target is switched off. */
  targets: DayTargets;
  /** What is left to reach each target, never negative; null when the target is off. */
  remaining: Record<NutrientKey, number | null>;
  /** Meals without an amount per nutrient: those totals are at least this much. */
  unknownMeals: Partial<Record<NutrientKey, number>>;
  /** kcal above the target (0 when under, or without a target). Shown as a warning. */
  overKcal: number;
  /** Protein at or above target. Going over is fine. */
  proteinReached: boolean;
}

export function dayStatus(
  meals: readonly MealAmounts[],
  supplements: readonly DoseAmounts[],
  targets: DayTargets,
): DayStatus {
  const totals = dayTotals(meals, supplements);
  return {
    totals,
    targets,
    remaining: eachNutrient((k) => {
      const t = targets[k];
      return t === null ? null : roundNutrient(k, Math.max(0, t - (totals[k] ?? 0)));
    }),
    unknownMeals: unknownMeals(meals),
    overKcal: targets.kcal === null ? 0 : Math.max(0, totals.kcal - targets.kcal),
    proteinReached: targets.proteinG !== null && totals.proteinG >= targets.proteinG,
  };
}

export type DayTypeSource = "auto" | "manual";

/** A manual override wins; otherwise a day with a workout is a workout day. */
export function resolveDayType(
  override: DayType | null,
  hasWorkout: boolean,
): { type: DayType; source: DayTypeSource } {
  if (override) return { type: override, source: "manual" };
  return { type: hasWorkout ? "workout" : "rest", source: "auto" };
}
