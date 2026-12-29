import { z } from "zod";
import { amountOf } from "./nutrients";
import { DAY_TYPES } from "./settings";

const name = z.string().trim().min(1).max(80);
const kcal = amountOf("kcal");
const grams = amountOf("proteinG");
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
/** ISO 8601 with an offset or Z, e.g. 2026-11-19T12:30:00+01:00. */
const isoTime = z.iso.datetime({ offset: true });

/** What a meal may not know. Omitted: unknown (0 means none). */
const optionalAmounts = {
  fatG: amountOf("fatG").optional(),
  carbsG: amountOf("carbsG").optional(),
  fiberG: amountOf("fiberG").optional(),
  ironMg: amountOf("ironMg").optional(),
  calciumMg: amountOf("calciumMg").optional(),
  vitaminDUg: amountOf("vitaminDUg").optional().describe("µg; 1 µg = 40 IU"),
  vitaminB12Ug: amountOf("vitaminB12Ug").optional().describe("µg"),
  folateUg: amountOf("folateUg").optional().describe("µg"),
  zincMg: amountOf("zincMg").optional(),
};

/** The same in a patch: null clears a value back to unknown. */
const nullableAmounts = {
  fatG: optionalAmounts.fatG.nullable(),
  carbsG: optionalAmounts.carbsG.nullable(),
  fiberG: optionalAmounts.fiberG.nullable(),
  ironMg: optionalAmounts.ironMg.nullable(),
  calciumMg: optionalAmounts.calciumMg.nullable(),
  vitaminDUg: optionalAmounts.vitaminDUg.nullable().describe("µg; 1 µg = 40 IU"),
  vitaminB12Ug: optionalAmounts.vitaminB12Ug.nullable().describe("µg"),
  folateUg: optionalAmounts.folateUg.nullable().describe("µg"),
  zincMg: optionalAmounts.zincMg.nullable(),
};

export const mealItemSchema = z.object({
  name,
  /** Free text such as "150 g" or "1 cup". */
  amount: z.string().trim().max(40).optional(),
  kcal,
  proteinG: grams,
  fatG: grams.optional(),
  carbsG: grams.optional(),
});

export type MealItem = z.infer<typeof mealItemSchema>;

/** What the meal tracker stores in `entry.data`. The meal's kcal live in `entry.value`. */
export const mealDataSchema = z.object({
  name,
  proteinG: grams,
  ...optionalAmounts,
  items: z.array(mealItemSchema).max(30).optional(),
});

export type MealData = z.infer<typeof mealDataSchema>;

export const logMealInput = z.object({
  /** Optional client id (UUID) so a retried call doesn't log the meal twice. */
  id: z.uuid().optional(),
  name,
  /** When the meal was eaten. Defaults to now. */
  time: isoTime.optional(),
  kcal,
  proteinG: grams,
  ...optionalAmounts,
  items: z.array(mealItemSchema).max(30).optional(),
  note: z.string().trim().max(500).optional(),
});

export type LogMealInput = z.infer<typeof logMealInput>;

export const updateMealInput = z.object({
  name: name.optional(),
  time: isoTime.optional(),
  kcal: kcal.optional(),
  proteinG: grams.optional(),
  ...nullableAmounts,
  items: z.array(mealItemSchema).max(30).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export type UpdateMealInput = z.infer<typeof updateMealInput>;

// ---------- supplements ----------

const allAmounts = { kcal: kcal.optional(), proteinG: grams.optional(), ...optionalAmounts };

/** What one dose contains. Omitted: not in it, or not known. */
export const supplementNutrientsSchema = z.object(allAmounts);
export type SupplementNutrients = z.infer<typeof supplementNutrientsSchema>;

export const createSupplementInput = z.object({
  id: z.uuid(),
  name,
  nutrients: supplementNutrientsSchema.default({}).describe("What one dose contains"),
});
export type CreateSupplementInput = z.infer<typeof createSupplementInput>;

export const updateSupplementInput = z.object({
  name: name.optional(),
  nutrients: supplementNutrientsSchema
    .optional()
    .describe("What one dose contains; replaces the whole list"),
});
export type UpdateSupplementInput = z.infer<typeof updateSupplementInput>;

const doses = z.number().min(0.25).max(20);

/**
 * What the supplement tracker stores: the contents as they were when it was taken, so editing the
 * supplement later leaves past days alone. The number of doses is in `entry.value`.
 */
export const supplementDataSchema = z.object({
  /** Null: taken once, not in the user's list. */
  supplementId: z.uuid().nullable(),
  name,
  nutrients: supplementNutrientsSchema,
});
export type SupplementData = z.infer<typeof supplementDataSchema>;

export const logSupplementInput = z.object({
  /** Client id (UUID) so a retried call doesn't log it twice. */
  id: z.uuid().optional(),
  supplementId: z.uuid().optional().describe("From the user's list"),
  name: name.optional().describe("For one not in the list (without supplementId)"),
  nutrients: supplementNutrientsSchema
    .optional()
    .describe("What one dose contains, for one not in the list"),
  count: doses.optional().describe("Doses taken, default 1"),
  time: isoTime.optional(),
});
export type LogSupplementInput = z.infer<typeof logSupplementInput>;

/** "auto" removes a manual override, so the day type follows workouts again. */
export const dayTypeChoice = z.enum([...DAY_TYPES, "auto"]);
export type DayTypeChoice = z.infer<typeof dayTypeChoice>;

export { isoTime, localDate as localDateSchema };
