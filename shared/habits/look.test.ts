import { describe, expect, it } from "vitest";
import { COLOR_ORDER, colorOf, letterOf, nextColor } from "./look";
import { habitColors } from "./schemas";

describe("habit look", () => {
  it("uses the chosen color, or a stable one from the id", () => {
    expect(colorOf({ id: "a", color: "teal" })).toBe("teal");
    const auto = colorOf({ id: "01a1f966-3fa7-7b08-8ff0-938d4a0f0b9e", color: null });
    expect(habitColors).toContain(auto);
    expect(colorOf({ id: "01a1f966-3fa7-7b08-8ff0-938d4a0f0b9e", color: null })).toBe(auto);
  });

  it("spreads ids over the palette", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `id-${i}`);
    expect(new Set(ids.map((id) => colorOf({ id, color: null }))).size).toBeGreaterThan(5);
  });

  it("gives a new habit the first free color", () => {
    expect(nextColor([])).toBe("blue");
    expect(nextColor(["blue", null, "rose"])).toBe("ochre");
    expect(nextColor([...COLOR_ORDER])).toBe("blue");
    expect(nextColor([...COLOR_ORDER, "teal"])).toBe("ochre");
    expect(new Set(COLOR_ORDER)).toEqual(new Set(habitColors));
  });

  it("takes the name's first letter", () => {
    expect(letterOf("cold shower")).toBe("C");
    expect(letterOf("  10k steps")).toBe("1");
    expect(letterOf("ёлка")).toBe("Ё");
    expect(letterOf("…")).toBe("·");
  });
});
