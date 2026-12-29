import { z } from "zod";

// Every nutrient the app tracks, in display order. Meals and supplements carry amounts, each one has
// a daily target that can be switched off, and each has a pair of metrics (amount and target). A new
// nutrient is one entry here plus its two metrics in the registry.

export const NUTRIENT_KEYS = [
  "kcal",
  "proteinG",
  "fatG",
  "carbsG",
  "fiberG",
  "ironMg",
  "calciumMg",
  "vitaminDUg",
  "vitaminB12Ug",
  "folateUg",
  "zincMg",
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

/** Targets that differ between workout and rest days. */
export const DAY_TYPE_KEYS = ["kcal", "proteinG", "fatG", "carbsG"] as const;
export type DayTypeKey = (typeof DAY_TYPE_KEYS)[number];

/** Targets that are the same every day. */
export const DAILY_KEYS = [
  "fiberG",
  "ironMg",
  "calciumMg",
  "vitaminDUg",
  "vitaminB12Ug",
  "folateUg",
  "zincMg",
] as const;
export type DailyKey = (typeof DAILY_KEYS)[number];

/** Every meal has kcal and protein; the other amounts may be unknown. */
export type OptionalKey = Exclude<NutrientKey, "kcal" | "proteinG">;

export interface NutrientDef {
  label: string;
  unit: "kcal" | "g" | "mg" | "µg";
  /** Decimals kept in totals. */
  decimals: 0 | 1 | 2;
  /** Step of the target's − / + buttons. */
  step: number;
  /** Largest amount accepted, in meals, supplements and targets. */
  max: number;
}

const g = { unit: "g", decimals: 1, max: 2000 } as const;
const mg = { unit: "mg", decimals: 2, max: 10_000 } as const;
const ug = { unit: "µg", decimals: 2, max: 50_000 } as const;

export const NUTRIENTS: Record<NutrientKey, NutrientDef> = {
  kcal: { label: "Calories", unit: "kcal", decimals: 0, step: 50, max: 10_000 },
  proteinG: { label: "Protein", ...g, step: 5 },
  fatG: { label: "Fat", ...g, step: 5 },
  carbsG: { label: "Carbs", ...g, step: 5 },
  fiberG: { label: "Fiber", ...g, step: 1 },
  ironMg: { label: "Iron", ...mg, step: 1 },
  calciumMg: { label: "Calcium", ...mg, step: 50 },
  vitaminDUg: { label: "Vitamin D", ...ug, step: 1 },
  vitaminB12Ug: { label: "Vitamin B12", ...ug, step: 0.1 },
  folateUg: { label: "Folate", ...ug, step: 10 },
  zincMg: { label: "Zinc", ...mg, step: 1 },
};

/** Supplement labels often give vitamin D in IU: 1 µg = 40 IU. */
export const VITAMIN_D_IU_PER_UG = 40;

export const amountOf = (k: NutrientKey) => z.number().min(0).max(NUTRIENTS[k].max);

export const roundNutrient = (k: NutrientKey, n: number) => {
  const f = 10 ** NUTRIENTS[k].decimals;
  return Math.round(n * f) / f;
};

/** One value per nutrient. */
export const eachNutrient = <T>(f: (k: NutrientKey) => T) =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, f(k)])) as Record<NutrientKey, T>;

/** Known amounts only; a missing one is unknown (a meal) or not contained (a supplement). */
export type Amounts = Partial<Record<NutrientKey, number | null>>;
