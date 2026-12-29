import { METRICS } from "../metrics/registry";
import type { NutrientKey } from "./nutrients";

const M = METRICS;

/** Each nutrient's metrics: the day's amount, and the target that applied. */
export const NUTRIENT_METRICS = {
  kcal: { amount: M.kcal, target: M.kcalTarget },
  proteinG: { amount: M.protein, target: M.proteinTarget },
  fatG: { amount: M.fat, target: M.fatTarget },
  carbsG: { amount: M.carbs, target: M.carbsTarget },
  fiberG: { amount: M.fiber, target: M.fiberTarget },
  ironMg: { amount: M.iron, target: M.ironTarget },
  calciumMg: { amount: M.calcium, target: M.calciumTarget },
  vitaminDUg: { amount: M.vitaminD, target: M.vitaminDTarget },
  vitaminB12Ug: { amount: M.vitaminB12, target: M.vitaminB12Target },
  folateUg: { amount: M.folate, target: M.folateTarget },
  zincMg: { amount: M.zinc, target: M.zincTarget },
} as const satisfies Record<NutrientKey, { amount: unknown; target: unknown }>;
