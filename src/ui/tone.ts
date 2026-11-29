import type { CSSProperties } from "react";
import { useVariant } from "../dev/variants";

// Feature colors. Variant `theme.color`: `mono` (ink everywhere, the original look) or `color` (each
// feature's screens, tiles and Overview rows set --accent to the feature's color, so its progress
// bars and charts take it).

export type Tone = "workouts" | "nutrition" | "water" | "focus" | "habits" | "week";

export const useColorTheme = () =>
  useVariant("theme.color", { mono: "mono", color: "color" } as const);

/** The style that gives an element and its children the feature's accent (none in mono). */
export function useTone(tone: Tone | undefined): CSSProperties | undefined {
  const theme = useColorTheme();
  if (!tone || theme === "mono") return undefined;
  return { "--accent": `var(--f-${tone})` } as CSSProperties;
}

/** The same for a list of rows of different features (one hook call). */
export function useToneOf(): (tone: Tone) => CSSProperties | undefined {
  const theme = useColorTheme();
  return (tone) =>
    theme === "mono" ? undefined : ({ "--accent": `var(--f-${tone})` } as CSSProperties);
}
