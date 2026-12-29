import { z } from "zod";
import {
  amountOf,
  DAILY_KEYS,
  type DailyKey,
  type DayTypeKey,
  eachNutrient,
  NUTRIENT_KEYS,
  type NutrientKey,
} from "./nutrients";

export const DAY_TYPES = ["workout", "rest"] as const;
export type DayType = (typeof DAY_TYPES)[number];

/** kcal, protein, fat and carbs targets of one day type. */
export type DayTypeTargets = Record<DayTypeKey, number>;

export interface NutritionSettings {
  workout: DayTypeTargets;
  rest: DayTypeTargets;
  /** Fiber, vitamins and minerals: the same every day. */
  daily: Record<DailyKey, number>;
  /** A target that is off keeps its value but applies nowhere; the amounts are still tracked. */
  enabled: Record<NutrientKey, boolean>;
}

/** Product defaults; the vitamins, minerals and fiber are common adult reference intakes. */
export const DEFAULT_TARGETS: NutritionSettings = {
  workout: { kcal: 2600, proteinG: 180, fatG: 65, carbsG: 280 },
  rest: { kcal: 2200, proteinG: 180, fatG: 65, carbsG: 230 },
  daily: {
    fiberG: 25,
    ironMg: 18,
    calciumMg: 1000,
    vitaminDUg: 15,
    vitaminB12Ug: 2.4,
    folateUg: 400,
    zincMg: 8,
  },
  enabled: eachNutrient(() => true),
};

const dayTypeShape = {
  kcal: amountOf("kcal").int(),
  proteinG: amountOf("proteinG"),
  fatG: amountOf("fatG"),
  carbsG: amountOf("carbsG"),
};

const dailyShape = {
  fiberG: amountOf("fiberG"),
  ironMg: amountOf("ironMg"),
  calciumMg: amountOf("calciumMg"),
  vitaminDUg: amountOf("vitaminDUg").describe("µg; 1 µg = 40 IU"),
  vitaminB12Ug: amountOf("vitaminB12Ug"),
  folateUg: amountOf("folateUg"),
  zincMg: amountOf("zincMg"),
};

export const nutritionSettingsPatchSchema = z.object({
  workout: z.object(dayTypeShape).partial().optional().describe("Workout-day targets"),
  rest: z.object(dayTypeShape).partial().optional().describe("Rest-day targets"),
  daily: z.object(dailyShape).partial().optional().describe("Targets for every day"),
  enabled: z
    .partialRecord(z.enum(NUTRIENT_KEYS), z.boolean())
    .optional()
    .describe("Switch single targets on or off; a target that is off keeps its value"),
});

export type NutritionSettingsPatch = z.infer<typeof nutritionSettingsPatchSchema>;

export const nutritionSettingsKey = "nutrition";

export function applyNutritionSettingsPatch(
  current: NutritionSettings,
  patch: NutritionSettingsPatch,
): NutritionSettings {
  return {
    workout: { ...current.workout, ...patch.workout },
    rest: { ...current.rest, ...patch.rest },
    daily: { ...current.daily, ...patch.daily },
    enabled: { ...current.enabled, ...patch.enabled },
  };
}

/** Parse stored JSON (maybe saved before a target existed), filling defaults for what is missing. */
export function parseNutritionSettings(raw: unknown): NutritionSettings {
  const r = nutritionSettingsPatchSchema.safeParse(raw ?? {});
  return applyNutritionSettingsPatch(DEFAULT_TARGETS, r.success ? r.data : {});
}

/** The targets that apply on a day; null: switched off. */
export type DayTargets = Record<NutrientKey, number | null>;

const isDaily = (k: NutrientKey): k is DailyKey => (DAILY_KEYS as readonly string[]).includes(k);

export const targetsFor = (s: NutritionSettings, type: DayType): DayTargets =>
  eachNutrient((k) => (!s.enabled[k] ? null : isDaily(k) ? s.daily[k] : s[type][k]));
