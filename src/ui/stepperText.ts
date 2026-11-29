/** Rounds to two decimals and keeps the value within [min, max]. */
export function clampStep(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

/**
 * What typed text means while the field has focus: `null` for an empty field, a number when the text
 * is a valid value within [min, max], or `undefined` while it is not (yet) one. A partial value such
 * as "1" on the way to "120" with `min` 10 is `undefined`, so it is neither clamped nor sent.
 */
export function parseStepper(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return Math.round(n * 100) / 100;
}
