import type { NutrientKey, OptionalKey } from "./nutrients";
import type { MealItem, SupplementNutrients } from "./schemas";
import type { DayTargets, DayType, NutritionSettings } from "./settings";
import type { DayStatus, DayTypeSource } from "./summary";

// Response shapes shared by the API, the PWA and the MCP tools.

/** Null amounts are unknown. */
export interface MealDto extends Record<OptionalKey, number | null> {
  id: string;
  name: string;
  /** Unix ms. */
  eatenAt: number;
  localDate: string;
  tz: string;
  kcal: number;
  proteinG: number;
  items: MealItem[];
  note: string | null;
  source: "app" | "mcp" | "whoop";
}

/** A supplement in the user's list, with what one dose contains. */
export interface SupplementDto {
  id: string;
  name: string;
  nutrients: SupplementNutrients;
}

/** A supplement taken. */
export interface SupplementEntryDto {
  id: string;
  /** Null when it is not from the user's list. */
  supplementId: string | null;
  name: string;
  /** Unix ms. */
  takenAt: number;
  localDate: string;
  /** Doses. */
  count: number;
  /** What one dose contained. */
  nutrients: SupplementNutrients;
  source: "app" | "mcp" | "whoop";
}

/** One day's budget without the meal list (home widget). */
export interface NutritionDayStatusDto extends DayStatus {
  date: string;
  dayType: DayType;
  dayTypeSource: DayTypeSource;
}

export interface NutritionDayDto extends NutritionDayStatusDto {
  meals: MealDto[];
  supplements: SupplementEntryDto[];
}

/** For Claude (MCP): the day with the averages around it. The app shows averages on the stats screen. */
export interface NutritionDaySummaryDto extends NutritionDayDto {
  /**
   * Daily average per nutrient over the 7 days ending on this day (today itself left out while it
   * runs), counting only days with a known amount; null without any.
   */
  average7: Record<NutrientKey, number | null>;
}

/**
 * Daily rollup row for longer periods (from `metric_daily`). Days with nothing logged are left out;
 * null: unknown that day (kcal: no meals, only supplements).
 */
export interface NutritionHistoryDayDto extends Record<NutrientKey, number | null> {
  date: string;
  targets: DayTargets;
}

export type { NutritionSettings };
