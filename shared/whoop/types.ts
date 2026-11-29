// WHOOP API v2 records (the fields the app uses). Times are ISO 8601; durations in milliseconds.
// https://developer.whoop.com/api/

export type ScoreState = "SCORED" | "PENDING_SCORE" | "UNSCORABLE";

export interface WhoopSleep {
  id: string;
  cycle_id?: number;
  start: string;
  end: string;
  /** e.g. "-05:00" */
  timezone_offset: string;
  nap: boolean;
  score_state: ScoreState;
  score?: {
    stage_summary: {
      total_in_bed_time_milli: number;
      total_awake_time_milli: number;
      total_light_sleep_time_milli: number;
      total_slow_wave_sleep_time_milli: number;
      total_rem_sleep_time_milli: number;
      disturbance_count?: number;
    };
    respiratory_rate?: number;
    sleep_performance_percentage?: number;
    sleep_consistency_percentage?: number;
    sleep_efficiency_percentage?: number;
  };
}

export interface WhoopRecovery {
  cycle_id: number;
  sleep_id?: string;
  score_state: ScoreState;
  score?: {
    user_calibrating?: boolean;
    recovery_score: number;
    resting_heart_rate: number;
    hrv_rmssd_milli: number;
    spo2_percentage?: number;
    skin_temp_celsius?: number;
  };
}

export interface WhoopCycle {
  id: number;
  start: string;
  end?: string | null;
  timezone_offset: string;
  score_state: ScoreState;
  score?: { strain: number; kilojoule: number; average_heart_rate: number; max_heart_rate: number };
}

export interface WhoopWorkout {
  id: string;
  start: string;
  end: string;
  timezone_offset: string;
  sport_name?: string;
  score_state: ScoreState;
  score?: {
    strain: number;
    average_heart_rate: number;
    max_heart_rate: number;
    kilojoule?: number;
  };
}

export interface WhoopPage<T> {
  records: T[];
  next_token?: string | null;
}

/** What the app shows about the connection. */
export interface WhoopStatusDto {
  /** The deployment has WHOOP credentials. */
  configured: boolean;
  connected: boolean;
  lastSyncAt: number | null;
}

export interface WhoopSyncDto {
  sleeps: number;
  recoveries: number;
  cycles: number;
  workouts: number;
  /** Days whose wake time, sleep quality or recovery changed. */
  days: string[];
  lastSyncAt: number;
}
