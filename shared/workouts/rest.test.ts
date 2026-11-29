import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS } from "./groups";
import { defaultRestSec, restAfter, restEndsAt, SEED_REST, SEED_UNILATERAL } from "./rest";
import { SEED_EXERCISES } from "./seed";

describe("rest", () => {
  it("has a rest for every library exercise", () => {
    for (const e of SEED_EXERCISES) expect(SEED_REST[e.key], e.key).toBeGreaterThan(0);
    for (const k of SEED_UNILATERAL) expect(SEED_REST[k]).toBeDefined();
    expect(MUSCLE_GROUPS.length).toBeGreaterThan(0);
  });

  it("defaults by kind of exercise", () => {
    const m = (...g: [string, number][]) =>
      g.map(([group, contribution]) => ({ group, contribution })) as never;
    expect(
      defaultRestSec({
        equipment: "barbell",
        muscles: m(["quads", 1], ["hams_glutes", 0.5]),
        unilateral: false,
      }),
    ).toBe(180);
    expect(
      defaultRestSec({
        equipment: "machine",
        muscles: m(["quads", 1], ["hams_glutes", 0.5]),
        unilateral: false,
      }),
    ).toBe(120);
    expect(
      defaultRestSec({
        equipment: "machine",
        muscles: m(["quads", 1], ["hams_glutes", 0.5]),
        unilateral: true,
      }),
    ).toBe(90);
    expect(
      defaultRestSec({ equipment: "cable", muscles: m(["biceps", 1]), unilateral: false }),
    ).toBe(90);
    expect(
      defaultRestSec({ equipment: "cable", muscles: m(["shoulders", 1]), unilateral: false }),
    ).toBe(60);
    expect(
      defaultRestSec({ equipment: "cable", muscles: m(["shoulders", 1]), unilateral: true }),
    ).toBe(45);
  });

  it("rests half after a warm-up, at least 30 s", () => {
    expect(restAfter("working", 120)).toBe(120);
    expect(restAfter("warmup", 120)).toBe(60);
    expect(restAfter("warmup", 45)).toBe(30);
  });

  it("ends after the set's rest; none when skipped", () => {
    expect(restEndsAt({ performedAt: 1000, restSec: 90 })).toBe(91_000);
    expect(restEndsAt({ performedAt: 1000, restSec: 0 })).toBeNull();
    expect(restEndsAt({ performedAt: 1000, restSec: null })).toBeNull();
  });
});
