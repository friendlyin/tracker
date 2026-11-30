import type { CSSProperties } from "react";
import { useVariant } from "../dev/variants";

// Feature colors: `mono` (ink everywhere, the original look) or `color` (each feature's screens,
// tiles and Overview rows set --accent to the feature's color, so its progress bars and charts take
// it). Two variants: `theme.home` for the home screen's tiles, `theme.color` for every other screen.

export type Tone = "workouts" | "nutrition" | "water" | "focus" | "habits" | "week";

/** Which screens a theme choice covers: the home screen, or the rest of the app. */
export type ThemeScope = "app" | "home";

const THEMES = { mono: "mono", color: "color" } as const;

export const useColorTheme = (scope: ThemeScope = "app") =>
  useVariant(scope === "home" ? "theme.home" : "theme.color", THEMES);

const accentOf = (tone: Tone) => ({ "--accent": `var(--f-${tone})` }) as CSSProperties;

/** The style that gives an element and its children the feature's accent (none in mono). */
export function useTone(tone: Tone | undefined): CSSProperties | undefined {
  const theme = useColorTheme();
  if (!tone || theme === "mono") return undefined;
  return accentOf(tone);
}

/** The same for a list of rows of different features (one hook call). */
export function useToneOf(scope: ThemeScope = "app"): (tone: Tone) => CSSProperties | undefined {
  const theme = useColorTheme(scope);
  return (tone) => (theme === "mono" ? undefined : accentOf(tone));
}
