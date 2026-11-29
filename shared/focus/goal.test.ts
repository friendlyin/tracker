import { describe, expect, it } from "vitest";
import { goalCredit, goalProgress, goalShare } from "./goal";

describe("deep focus goal", () => {
  it("does not count sessions shorter than the preparation", () => {
    expect(goalCredit(14)).toEqual({ sessions: 0, minutes: 0 });
  });
  it("counts a session from minute 15", () => {
    expect(goalCredit(15)).toEqual({ sessions: 1, minutes: 0 });
    expect(goalCredit(60)).toEqual({ sessions: 1, minutes: 45 });
  });
  it("sums sessions", () => {
    expect(goalProgress([10, 40, 90])).toEqual({ sessions: 2, minutes: 100 });
  });
  it("measures in the goal's unit", () => {
    const p = { sessions: 2, minutes: 100 };
    expect(goalShare({ unit: "sessions", target: 4 }, p)).toEqual({ done: 2, share: 0.5 });
    expect(goalShare({ unit: "minutes", target: 50 }, p)).toEqual({ done: 100, share: 1 });
  });
});
