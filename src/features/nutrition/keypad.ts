export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/**
 * The amount's text after a key press. `fresh`: the row was just opened, so the first key replaces
 * what is there. Presses that make no valid amount (over `max`, a third decimal) change nothing.
 */
export function pressKey(text: string, key: KeypadKey, fresh: boolean, max: number): string {
  if (key === "back") return fresh ? "" : text.slice(0, -1);
  const from = fresh ? "" : text;
  if (key === ".") return from.includes(".") ? text : `${from || "0"}.`;
  const next = from === "0" ? key : from + key;
  return Number(next) > max || /\.\d{3}/.test(next) ? text : next;
}
