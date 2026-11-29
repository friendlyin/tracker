import { type HabitColor, habitColors } from "./schemas";
import type { HabitDto } from "./types";

// How a habit is told apart on screen: its color and its icon (chosen, or the name's first letter).
// New habits get the next free color; one without a color (from before colors) shows one picked
// from its id.

/** The order new habits take colors in: neighbours differ in hue and lightness. */
export const COLOR_ORDER: readonly HabitColor[] = [
  "blue",
  "ochre",
  "rose",
  "teal",
  "brick",
  "olive",
  "slate",
  "brown",
];

/** A new habit's color: the first not used by the others (then round again). */
export function nextColor(used: readonly (HabitColor | null)[]): HabitColor {
  const free = COLOR_ORDER.find((c) => !used.includes(c));
  return free ?? (COLOR_ORDER[used.length % COLOR_ORDER.length] as HabitColor);
}

/** FNV-1a over the id: a stable spread over the palette. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const colorOf = (h: Pick<HabitDto, "id" | "color">): HabitColor =>
  h.color ?? (habitColors[hash(h.id) % habitColors.length] as HabitColor);

/** The first letter (or digit) of the name, upper-case; "·" when there is none. */
export function letterOf(name: string): string {
  const m = name.trim().match(/[\p{L}\p{N}]/u);
  return m ? m[0].toLocaleUpperCase() : "·";
}
