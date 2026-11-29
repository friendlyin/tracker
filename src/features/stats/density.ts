import { useVariant } from "../../dev/variants";

// Variant `stats.section`: `tall` (a 120px chart per metric, every list as rows) or `compact`
// (60px charts, no chart for fewer than 3 data points, short lists folded into one row).

export const useStatsDensity = () =>
  useVariant("stats.section", { tall: "tall", compact: "compact" } as const);

/** Enough data points for a chart to say something. */
export const chartable = (values: readonly (number | null)[]) =>
  values.filter((v) => v !== null && v > 0).length >= 3;
