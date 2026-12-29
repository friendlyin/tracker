import { describe, expect, it } from "vitest";
import { type KeypadKey, pressKey } from "./keypad";

const type = (keys: string, start = "", max = 1000) =>
  [...keys].reduce(
    (s, k, i) => pressKey(s, k === "<" ? "back" : (k as KeypadKey), i === 0, max),
    start,
  );

describe("pressKey", () => {
  it("types decimals", () => {
    expect(type("2.5")).toBe("2.5");
    expect(type(".5")).toBe("0.5");
    expect(type("05")).toBe("5");
  });
  it("replaces the value of a row that was just opened", () => {
    expect(type("7", "25")).toBe("7");
    expect(type("<", "25")).toBe("");
  });
  it("deletes one character after that", () => {
    expect(type("25<")).toBe("2");
  });
  it("ignores a second point, a third decimal and values over the maximum", () => {
    expect(type("1.2.3")).toBe("1.23");
    expect(type("1.234")).toBe("1.23");
    expect(type("1001")).toBe("100");
  });
});
