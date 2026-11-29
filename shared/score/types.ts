import type { WeekScore } from "./model";

export interface WeekScoreDto extends WeekScore {
  weekStart: string;
  weekEnd: string;
  /** The week still running: its points can still grow. */
  running: boolean;
}

export interface WeekSummaryDto {
  weekStart: string;
  points: number;
  level: number;
  running: boolean;
}
