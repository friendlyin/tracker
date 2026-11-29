import { describe, expect, it } from "vitest";
import { streaks, units, weekAttainment } from "./attainment";
import { dayStatus, minutesLeft, placeOf, pressing, weekDone, weekStatus } from "./logic";
import { EVERY_DAY } from "./schemas";
import type { HabitDto } from "./types";

const habit = (p: Partial<HabitDto> & Pick<HabitDto, "id" | "kind">): HabitDto => ({
  name: p.id,
  target: null,
  unit: null,
  focus: null,
  days: EVERY_DAY,
  period: "day",
  weekMeasure: null,
  weekTarget: null,
  color: null,
  icon: null,
  position: 0,
  createdAt: 0,
  ...p,
});
const since = () => "2026-01-01";

// Week of Monday 2026-11-16 … Sunday 2026-11-22.
const gym = habit({ id: "g", kind: "check", period: "week", weekMeasure: "days", weekTarget: 3 });
const read = habit({
  id: "r",
  kind: "time",
  period: "week",
  weekMeasure: "total",
  weekTarget: 120,
});
const floss = habit({ id: "f", kind: "check" });

describe("weekly habits", () => {
  const week = {
    "2026-11-16": { g: 1, r: 30, f: 1 },
    "2026-11-17": { r: 20 },
    "2026-11-18": { g: 1, f: 1 },
  };

  it("counts days met or the week's total", () => {
    expect(weekDone(gym, "2026-11-19", week, 0)).toBe(2);
    expect(weekDone(read, "2026-11-19", week, 15)).toBe(65);
  });

  it("is pressing only when the days left are just enough", () => {
    expect(pressing(gym, "2026-11-19", week, 0)).toBe(false); // needs 1, 4 days left
    expect(pressing(gym, "2026-11-22", week, 0)).toBe(true); // needs 1, 1 day left
    expect(pressing(gym, "2026-11-22", week, 1)).toBe(false); // done today
    expect(pressing(read, "2026-11-21", week, 0)).toBe(false);
  });

  it("presses a weekly total on the week's last day until it is reached", () => {
    expect(pressing(read, "2026-11-22", week, 0)).toBe(true); // 50 of 120
    expect(pressing(read, "2026-11-22", week, 70)).toBe(false);
  });

  it("counts a pressing weekly habit as due today", () => {
    expect(dayStatus([gym, floss], "2026-11-22", [], 0, week)).toEqual({
      due: 2,
      done: 0,
      left: 2,
    });
    expect(dayStatus([gym, floss], "2026-11-19", [], 0, week)).toEqual({
      due: 1,
      done: 0,
      left: 1,
    });
  });

  it("counts a weekly total's timer down from what is left of the week", () => {
    expect(minutesLeft(read, 0, 50)).toBe(70);
  });

  it("places weekly goals: needed today, open this week, done, or met", () => {
    expect(placeOf(gym, "2026-11-19", week, 0)).toBe("week"); // needs 1, 4 days left
    expect(placeOf(gym, "2026-11-19", week, 1)).toBe("done");
    expect(placeOf(gym, "2026-11-22", week, 0)).toBe("today");
    const met = { ...week, "2026-11-19": { g: 1 } };
    expect(placeOf(gym, "2026-11-20", met, 0)).toBe("rest");
    expect(placeOf(read, "2026-11-19", week, 15)).toBe("week");
    expect(placeOf(read, "2026-11-19", week, 70)).toBe("done");
    expect(placeOf(read, "2026-11-22", week, 0)).toBe("today");
  });

  it("says what a weekly goal still needs", () => {
    expect(weekStatus(gym, "2026-11-19", week, 0)).toEqual({
      done: 2,
      target: 3,
      met: false,
      need: 1,
      daysLeft: 4,
    });
    expect(weekStatus(read, "2026-11-19", week, 15)?.need).toBe(55);
    expect(weekStatus(floss, "2026-11-19", week, 0)).toBeNull();
  });

  it("counts a weekly total as done once the week's total is reached", () => {
    expect(dayStatus([read], "2026-11-22", [], 0, week)).toEqual({ due: 1, done: 0, left: 1 });
  });
});

describe("attainment", () => {
  const amounts = {
    "2026-11-16": { g: 1, r: 60, f: 1 },
    "2026-11-17": { f: 1 },
    "2026-11-18": { g: 1, r: 30 },
  };

  it("averages a day habit over its due days and scores weekly goals on their progress", () => {
    const a = weekAttainment([gym, read, floss], amounts, "2026-11-19", since);
    expect(a.perHabit).toEqual({ g: 2 / 3, r: 0.75, f: 2 / 3 });
    expect(a.overall).toBeCloseTo((2 / 3 + 0.75 + 2 / 3) / 3);
  });

  it("counts today only once it is done", () => {
    const a = weekAttainment([floss], { "2026-11-16": { f: 1 } }, "2026-11-17", since);
    expect(a.perHabit.f).toBe(1);
  });

  it("gives day habits a unit per due day and weekly habits one on Sunday", () => {
    const us = units([gym, floss], amounts, "2026-11-16", "2026-11-22", since);
    expect(us.filter((u) => u.habitId === "f")).toHaveLength(7);
    expect(us.filter((u) => u.habitId === "g")).toEqual([
      { habitId: "g", date: "2026-11-22", done: 2 / 3 },
    ]);
  });

  it("finds streaks", () => {
    const u = (done: number) => ({ habitId: "x", date: "", done });
    expect(streaks([u(1), u(1), u(0.5), u(1)])).toEqual({ current: 1, best: 2 });
  });
});
