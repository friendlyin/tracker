import { z } from "zod";

// How the weekly score is balanced. Each block (calories, protein, …) scores 0–1 for the week; the
// points are the weighted mean × 1000.

export const BLOCKS = ["kcal", "protein", "water", "sets", "focus", "habits"] as const;
export type BlockKey = (typeof BLOCKS)[number];

const weight = z.number().min(0).max(3);
const share = z.number().min(0).max(1);

export const scoreSettingsSchema = z.object({
  /** 0 turns a block off. */
  weights: z
    .object(
      Object.fromEntries(BLOCKS.map((b) => [b, weight.default(1)])) as {
        [B in BlockKey]: z.ZodDefault<typeof weight>;
      },
    )
    .default({ kcal: 1, protein: 1, water: 1, sets: 1, focus: 1, habits: 1 }),
  /** Calories may go this far over the target (share of it) and still count as on target… */
  kcalTolerance: share.default(0.05),
  /** …and score 0 from this far over. */
  kcalZeroAt: share.default(0.25),
  /** Protein and water score 0 at or below this share of the target (1 from 95 %). */
  floor: share.default(0.5),
  /** A finished day with no meals (or no water) logged counts as 0. Off: it is left out. */
  unloggedZero: z.boolean().default(true),
  /** Points from which levels 2, 3, 4 and 5 start. */
  levels: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([500, 700, 850, 950]),
});
export type ScoreSettings = z.infer<typeof scoreSettingsSchema>;

export const scoreSettingsPatchSchema = z.object({
  weights: z.partialRecord(z.enum(BLOCKS), weight).optional(),
  kcalTolerance: share.optional(),
  kcalZeroAt: share.optional(),
  floor: share.optional(),
  unloggedZero: z.boolean().optional(),
  levels: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
});
export type ScoreSettingsPatch = z.infer<typeof scoreSettingsPatchSchema>;

export const scoreSettingsKey = "score";

export function parseScoreSettings(raw: unknown): ScoreSettings {
  const r = scoreSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : scoreSettingsSchema.parse({});
}

export function applyScoreSettingsPatch(c: ScoreSettings, p: ScoreSettingsPatch): ScoreSettings {
  return {
    weights: { ...c.weights, ...p.weights },
    kcalTolerance: p.kcalTolerance ?? c.kcalTolerance,
    kcalZeroAt: p.kcalZeroAt ?? c.kcalZeroAt,
    floor: p.floor ?? c.floor,
    unloggedZero: p.unloggedZero ?? c.unloggedZero,
    levels: p.levels ?? c.levels,
  };
}
