import { describe, expect, it } from "vitest";
import { clampStep, parseStepper } from "./stepperText";

describe("parseStepper", () => {
  it("lets a value below min be typed on the way to a valid one", () => {
    expect(parseStepper("1", 10, 3000)).toBeUndefined();
    expect(parseStepper("12", 10, 3000)).toBe(12);
    expect(parseStepper("120", 10, 3000)).toBe(120);
  });
  it("treats empty as null and junk or out-of-range as not a value", () => {
    expect(parseStepper("", 0, 10)).toBeNull();
    expect(parseStepper("abc", 0, 10)).toBeUndefined();
    expect(parseStepper("11", 0, 10)).toBeUndefined();
    expect(parseStepper(".", 0, 10)).toBeUndefined();
  });
  it("reads a decimal comma and partial decimals", () => {
    expect(parseStepper("0,5", 0.1, 10)).toBe(0.5);
    expect(parseStepper("0", 0.1, 10)).toBeUndefined();
    expect(parseStepper("0.", 0.1, 10)).toBeUndefined();
  });
});

describe("clampStep", () => {
  it("clamps and rounds to two decimals", () => {
    expect(clampStep(1, 10, 3000)).toBe(10);
    expect(clampStep(5000, 10, 3000)).toBe(3000);
    expect(clampStep(1.005, 0, 10)).toBe(1);
  });
});
