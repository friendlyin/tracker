import type { CSSProperties, ReactNode } from "react";
import { colorOf, letterOf } from "../../../shared/habits/look";
import type { HabitIcon } from "../../../shared/habits/schemas";
import type { HabitDto } from "../../../shared/habits/types";
import { cx } from "../../ui/cx";

// A habit's identity on screen: its color as the CSS variable --hc (use `bg-(--hc)`, `text-(--hc)`,
// `bg-(--hc)/15`) and its mark: the chosen icon or the name's first letter.

export const hcStyle = (h: Pick<HabitDto, "id" | "color">): CSSProperties =>
  ({ "--hc": `var(--h-${colorOf(h)})` }) as CSSProperties;

/** Line icons on the 24px grid of src/ui/icons.tsx, round-capped for the softer shapes. */
const PATHS: Record<HabitIcon, ReactNode> = {
  moon: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </>
  ),
  snow: (
    <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5" />
  ),
  drop: <path d="M12 3.5c3 3.8 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.7 6-10.5z" />,
  breath: <path d="M3 9h11a3 3 0 1 0-3-3M3 15h14.5a3 3 0 1 1-3 3M3 12h7" />,
  leaf: <path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l7-7" />,
  book: (
    <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" />
  ),
  pen: <path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3" />,
  chat: <path d="M4 5h16v11H9.5L5 19.5V16H4z" />,
  meal: <path d="M7 3v5.5a2 2 0 0 0 4 0V3M9 10.5V21M17 21V3c-2 1.5-3 4-3 8.5h3" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  heart: (
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" />
  ),
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3z" />,
  weight: <path d="M6.5 12h11M6.5 7.5v9M17.5 7.5v9M3.5 10v4M20.5 10v4M3.5 12h3M17.5 12h3" />,
  music: (
    <>
      <path d="M9 18V5.5l11-2V16" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  pill: (
    <>
      <rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)" />
      <path d="M9.5 9.5l5 5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.5 3.5 5.5 3.5 8.5s-1.1 6-3.5 8.5C9.6 18 8.5 15 8.5 12s1.1-6 3.5-8.5z" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.75" fill="currentColor" />
    </>
  ),
};

export function IconGlyph({ icon, className }: { icon: HabitIcon; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cx("size-6", className)}
    >
      {PATHS[icon]}
    </svg>
  );
}

/** The habit's icon, or its first letter at the same visual size. */
export function HabitGlyph({
  h,
  className,
}: {
  h: Pick<HabitDto, "name" | "icon">;
  className?: string;
}) {
  if (h.icon) return <IconGlyph icon={h.icon} className={className} />;
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-6 place-items-center text-[19px] leading-none font-semibold",
        className,
      )}
    >
      {letterOf(h.name)}
    </span>
  );
}

/** Monday to Sunday, the order of the bits in a habit's `days`. */
export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
