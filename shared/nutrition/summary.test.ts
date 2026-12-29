import { describe, expect, it } from "vitest";
import { eachNutrient } from "./nutrients";
import { logMealInput, supplementNutrientsSchema } from "./schemas";
import {
  applyNutritionSettingsPatch,
  DEFAULT_TARGETS,
  nutritionSettingsPatchSchema,
  parseNutritionSettings,
  targetsFor,
} from "./settings";
import { dayStatus, dayTotals, resolveDayType } from "./summary";

const none = eachNutrient(() => null);

describe("day totals", () => {
  it("sums known amounts and keeps decimals", () => {
    const t = dayTotals([
      { kcal: 650.4, proteinG: 42.25, fatG: 20, ironMg: 2.1, vitaminB12Ug: 0.15 },
      { kcal: 300, proteinG: 10, carbsG: 45.5, ironMg: 1.2, vitaminB12Ug: 0.1 },
    ]);
    expect(t).toMatchObject({ kcal: 950, proteinG: 52.3, fatG: 20, carbsG: 45.5 });
    expect(t).toMatchObject({ ironMg: 3.3, vitaminB12Ug: 0.25 });
  });

  it("is unknown (null) when no meal has an amount, and 0 on an empty day", () => {
    expect(dayTotals([{ kcal: 300, proteinG: 10 }]).zincMg).toBeNull();
    expect(dayTotals([{ kcal: 300, proteinG: 10, zincMg: 0 }]).zincMg).toBe(0);
    expect(dayTotals([])).toEqual(eachNutrient(() => 0));
  });

  it("adds supplements by dose", () => {
    const meals = [{ kcal: 300, proteinG: 10, ironMg: 2 }];
    const t = dayTotals(meals, [
      { nutrients: { vitaminDUg: 12.5, ironMg: 7 }, count: 2 },
      { nutrients: { ironMg: 1 }, count: 0.5 },
    ]);
    expect(t).toMatchObject({ kcal: 300, vitaminDUg: 25, ironMg: 16.5, zincMg: null });
  });
});

describe("day status", () => {
  const targets = { ...none, kcal: 2200, proteinG: 180, ironMg: 18 };

  it("computes remaining and over", () => {
    const under = dayStatus([{ kcal: 1500, proteinG: 120, ironMg: 4.5 }], [], targets);
    expect(under.remaining).toEqual({ ...none, kcal: 700, proteinG: 60, ironMg: 13.5 });
    expect(under.overKcal).toBe(0);
    expect(under.proteinReached).toBe(false);

    const over = dayStatus([{ kcal: 2350, proteinG: 190 }], [], targets);
    expect(over.remaining).toMatchObject({ kcal: 0, proteinG: 0, ironMg: 18 });
    expect(over.overKcal).toBe(150);
    expect(over.proteinReached).toBe(true);
  });

  it("has nothing left, over or reached when targets are off", () => {
    const s = dayStatus([{ kcal: 5000, proteinG: 300 }], [], none);
    expect(s.remaining).toEqual(none);
    expect(s).toMatchObject({ overKcal: 0, proteinReached: false });
  });

  it("counts meals without an amount; supplements don't count as unknown", () => {
    const s = dayStatus(
      [
        { kcal: 1, proteinG: 1, ironMg: 2 },
        { kcal: 1, proteinG: 1, ironMg: null },
      ],
      [{ nutrients: { zincMg: 8 }, count: 1 }],
      targets,
    );
    expect(s.unknownMeals.ironMg).toBe(1);
    expect(s.unknownMeals.zincMg).toBe(2);
    expect(s.unknownMeals.kcal).toBeUndefined();
  });

  it("resolves the day type: override wins, else workouts decide", () => {
    expect(resolveDayType(null, false)).toEqual({ type: "rest", source: "auto" });
    expect(resolveDayType(null, true)).toEqual({ type: "workout", source: "auto" });
    expect(resolveDayType("rest", true)).toEqual({ type: "rest", source: "manual" });
    expect(resolveDayType("workout", false)).toEqual({ type: "workout", source: "manual" });
  });
});

describe("nutrition settings", () => {
  it("fills defaults into settings saved before the other targets existed", () => {
    expect(parseNutritionSettings(undefined)).toEqual(DEFAULT_TARGETS);
    expect(parseNutritionSettings({ workout: { kcal: "x" } })).toEqual(DEFAULT_TARGETS);
    const old = parseNutritionSettings({
      workout: { kcal: 2500, proteinG: 150 },
      rest: { kcal: 2000, proteinG: 150 },
    });
    expect(old.workout).toEqual({ ...DEFAULT_TARGETS.workout, kcal: 2500, proteinG: 150 });
    expect(old.daily).toEqual(DEFAULT_TARGETS.daily);
    expect(old.enabled.ironMg).toBe(true);
  });

  it("changes only what a patch names", () => {
    const patch = nutritionSettingsPatchSchema.parse({
      rest: { carbsG: 210.5 },
      daily: { vitaminB12Ug: 3.1 },
      enabled: { zincMg: false },
    });
    expect(patch).toEqual({
      rest: { carbsG: 210.5 },
      daily: { vitaminB12Ug: 3.1 },
      enabled: { zincMg: false },
    });
    const next = applyNutritionSettingsPatch(DEFAULT_TARGETS, patch);
    expect(next.rest).toEqual({ ...DEFAULT_TARGETS.rest, carbsG: 210.5 });
    expect(next.workout).toEqual(DEFAULT_TARGETS.workout);
    expect(next.enabled).toEqual({ ...DEFAULT_TARGETS.enabled, zincMg: false });
  });

  it("applies day-type and daily targets, and none for a target that is off", () => {
    const s = applyNutritionSettingsPatch(DEFAULT_TARGETS, {
      enabled: { kcal: false, ironMg: false },
    });
    expect(targetsFor(s, "workout")).toMatchObject({ kcal: null, carbsG: 280, ironMg: null });
    expect(targetsFor(s, "rest")).toMatchObject({ carbsG: 230, vitaminB12Ug: 2.4 });
  });
});

describe("amounts", () => {
  it("takes decimals and blanks, not negatives", () => {
    const meal = { name: "Oats", kcal: 380, proteinG: 13.5, ironMg: 4.25 };
    expect(logMealInput.parse(meal)).toEqual(meal);
    expect(logMealInput.safeParse({ ...meal, zincMg: -1 }).success).toBe(false);
    expect(supplementNutrientsSchema.parse({ vitaminDUg: 0.5 })).toEqual({ vitaminDUg: 0.5 });
    expect(supplementNutrientsSchema.parse({})).toEqual({});
  });
});
