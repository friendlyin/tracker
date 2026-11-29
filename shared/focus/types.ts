import type { LevelPoint, LevelState } from "../level/engine";
import type { DaySchedule } from "../schedule";
import type { GoalProgress } from "./goal";
import type { FocusData, SessionKind } from "./schemas";
import type { FocusGoal, FocusSettings, SleepQuality } from "./settings";

// Response shapes shared by the API, the PWA and the MCP tools.

export interface FocusEntryDto {
  id: string;
  kind: SessionKind;
  tag: string | null;
  /** Unix ms: when a timer started, or when minutes were added. */
  startedAt: number;
  /** When a timer stopped; null while it runs and for added minutes. */
  endedAt: number | null;
  /** Minutes added afterwards (applied when added, no time of day); null for timers. */
  minutes: number | null;
  /** Timers: the countdown length in minutes; null counts up. */
  targetMin: number | null;
  /** A time habit's session. */
  habitId: string | null;
  /** What WHOOP measured during it (heart rate of an activity, a nap's stages). */
  whoop?: FocusData["whoop"];
  localDate: string;
  source: "app" | "mcp" | "whoop";
}

export interface SleepDto {
  id: string;
  date: string;
  quality: SleepQuality;
  /** When it was set (Unix ms). */
  setAt: number;
  /** whoop: the quality follows WHOOP recovery; app: set by hand. */
  source?: "app" | "whoop";
  /** The real night that ended that morning (Unix ms), and WHOOP recovery (0–100). */
  wakeAt?: number;
  bedAt?: number;
  recovery?: number;
}

/**
 * Everything needed to simulate energy now: the PWA runs the same simulation every minute (every
 * second while a timer runs) without refetching. Entries and sleep cover yesterday and today.
 */
export interface FocusInputsDto {
  tz: string;
  schedule: DaySchedule;
  settings: FocusSettings;
  entries: FocusEntryDto[];
  sleep: SleepDto[];
  /** This week (from Monday) before today: deep focus goal progress from the daily rollups. */
  week?: { from: string; before: GoalProgress };
}

export interface FocusStateDto {
  /** The focus day: the local date of the last wake. */
  date: string;
  /** When the day started (wake time, or earlier when sleep was set before it). */
  dayStartedAt: number;
  energy: number;
  ceiling: number;
  /** Null until set for the day (the default sleep is assumed). */
  sleep: SleepQuality | null;
  /** WHOOP recovery (0–100) when it sets the day's start and ceiling. */
  recovery: number | null;
  state: LevelState;
  running: {
    id: string;
    kind: SessionKind;
    tag: string | null;
    startedAt: number;
    targetMin: number | null;
    habitId: string | null;
  } | null;
  /** The next state change if the current activity continues: the threshold crossed and when. */
  next: { state: LevelState; level: number; reachedAt: number } | null;
  deepMin: number;
  deepSessions: number;
  moderateMin: number;
  unfocusMin: number;
  callMin: number;
  relaxMin: number;
  napMin: number;
  /** The weekly deep focus goal (null when not set) and this week's progress, live. */
  week: { goal: FocusGoal | null } & GoalProgress;
  /** Today's timeline from the day start to now. */
  points: LevelPoint[];
}
