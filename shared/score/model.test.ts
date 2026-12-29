import { describe, expect, it } from "vitest";
import { blockPoints, higherDay, kcalDay, levelOf, type WeekInput, weekScore } from "./model";
import { parseScoreSettings } from "./settings";

const s = parseScoreSettings({});
const day = (date: string, p: Partial<WeekInput["days"][number]> = {}) => ({
  date,
  kcal: 2000,
  proteinG: 180,
  kcalTarget: 2200,
  proteinTarget: 180,
  waterMl: 3000,
  waterTarget: 3000,
  ...p,
});
const week = (p: Partial<WeekInput> = {}): WeekInput => ({
  days: [day("2026-11-16"), day("2026-11-17")],
  today: "2026-11-17",
  sets: { done: 40, target: 80 },
  focus: { goal: { unit: "sessions", target: 4 }, progress: { sessions: 2, minutes: 90 } },
  habits: 0.75,
  ...p,
});

describe("block curves", () => {
  it("calories: under or a little over is on target; far over scores 0", () => {
    expect(kcalDay(1800, 2200, s)).toBe(1);
    expect(kcalDay(2300, 2200, s)).toBe(1); // +4.5 %
    expect(kcalDay(2420, 2200, s)).toBeCloseTo(0.75); // +10 %
    expect(kcalDay(2750, 2200, s)).toBe(0); // +25 %
  });
  it("protein and water: 1 from 95 %, 0 at the floor", () => {
    expect(higherDay(200, 180, 0.5)).toBe(1);
    expect(higherDay(171, 180, 0.5)).toBe(1);
    expect(higherDay(90, 180, 0.5)).toBe(0);
    expect(higherDay(130.5, 180, 0.5)).toBeCloseTo(0.5);
  });
});

describe("week score", () => {
  it("scores each block and weighs them into points", () => {
    const r = weekScore(week(), s);
    const by = Object.fromEntries(r.blocks.map((b) => [b.key, b.score]));
    // Calories: only the finished Monday; today (under target) waits for the day to end.
    expect(by).toEqual({
      kcal: 1,
      protein: 1,
      water: 1,
      sets: higherDay(40, 80, 0),
      focus: 0.5,
      habits: 0.75,
    });
    const mean = (1 + 1 + 1 + higherDay(40, 80, 0) + 0.5 + 0.75) / 6;
    expect(r.points).toBe(Math.round(1000 * mean));
  });

  it("leaves out blocks without a goal and blocks weighted 0", () => {
    const r = weekScore(
      week({ focus: { goal: null, progress: { sessions: 0, minutes: 0 } }, habits: null }),
      parseScoreSettings({ weights: { sets: 0 } }),
    );
    expect(r.points).toBe(1000);
    const kcal = r.blocks.find((b) => b.key === "kcal");
    expect(kcal && blockPoints(kcal, r.blocks)).toBe(333);
  });

  it("counts a finished day with nothing logged as 0, unless that is off", () => {
    const w = week({ days: [day("2026-11-16", { kcal: null, proteinG: null })], today: null });
    const protein = (st = s) => weekScore(w, st).blocks.find((b) => b.key === "protein")?.score;
    expect(protein()).toBe(0);
    expect(protein(parseScoreSettings({ unloggedZero: false }))).toBeNull();
  });

  it("leaves out days whose target was switched off, and the block when all were", () => {
    const off = day("2026-11-16", { kcal: 4000, kcalTarget: null, proteinTarget: null });
    const block = (days: WeekInput["days"], key: string) =>
      weekScore(week({ days, today: null }), s).blocks.find((b) => b.key === key);
    expect(block([off, day("2026-11-17")], "kcal")).toMatchObject({ score: 1, target: 1 });
    expect(block([off], "kcal")?.score).toBeNull();
    expect(block([{ ...off, kcal: null, proteinG: null }], "protein")?.score).toBeNull();
  });

  it("never lowers the score with an unfinished today", () => {
    const w = week({ days: [day("2026-11-16"), day("2026-11-17", { proteinG: 50 })] });
    expect(weekScore(w, s).blocks.find((b) => b.key === "protein")?.score).toBe(1);
  });

  it("gives levels 1–5", () => {
    expect(levelOf(499, s)).toBe(1);
    expect(levelOf(500, s)).toBe(2);
    expect(levelOf(960, s)).toBe(5);
  });
});
