import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Every user-owned table has `user_id`, and every query filters by it (see CLAUDE.md).
// Instants are Unix milliseconds (UTC). Entries also store `tz` and the derived `local_date`.

const timestamps = {
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
};

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  timezone: text("timezone").notNull().default("UTC"),
  wakeTime: text("wake_time").notNull().default("07:00"),
  sleepTime: text("sleep_time").notNull().default("23:00"),
  ...timestamps,
});

/** Per-feature settings as JSON, validated by the feature's zod schema in `shared/`. */
export const userSetting = sqliteTable(
  "user_setting",
  {
    userId: text("user_id").notNull(),
    key: text("key").notNull(),
    value: text("value", { mode: "json" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** Metrics engine daily rollup. `dimension` is "" when the metric has none. */
export const metricDaily = sqliteTable(
  "metric_daily",
  {
    userId: text("user_id").notNull(),
    metric: text("metric").notNull(),
    localDate: text("local_date").notNull(),
    dimension: text("dimension").notNull().default(""),
    value: real("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.metric, t.localDate, t.dimension] })],
);

export const exercise = sqliteTable(
  "exercise",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    equipment: text("equipment").notNull(),
    recSets: integer("rec_sets").notNull(),
    recRepsMin: integer("rec_reps_min").notNull(),
    recRepsMax: integer("rec_reps_max").notNull(),
    /** Key of the seed exercise this was copied from; null for custom exercises. */
    seedKey: text("seed_key"),
    /** Rest after each set in seconds; null = the default for this kind of exercise. */
    restSec: integer("rest_sec"),
    /** Done one side at a time (one logged set covers both sides). */
    unilateral: integer("unilateral", { mode: "boolean" }).notNull().default(false),
    archivedAt: integer("archived_at"),
    ...timestamps,
  },
  (t) => [
    index("exercise_user_idx").on(t.userId),
    // One copy of each library exercise per user (null keys, custom exercises, never collide).
    uniqueIndex("exercise_user_seed_idx").on(t.userId, t.seedKey),
  ],
);

export const exerciseMuscle = sqliteTable(
  "exercise_muscle",
  {
    exerciseId: text("exercise_id").notNull(),
    userId: text("user_id").notNull(),
    group: text("group_key").notNull(),
    contribution: real("contribution").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.exerciseId, t.group] }),
    index("exercise_muscle_user_idx").on(t.userId),
  ],
);

export const workout = sqliteTable(
  "workout",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at"),
    tz: text("tz").notNull(),
    localDate: text("local_date").notNull(),
    ...timestamps,
  },
  (t) => [index("workout_user_date_idx").on(t.userId, t.localDate)],
);

export const workoutSet = sqliteTable(
  "workout_set",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    workoutId: text("workout_id").notNull(),
    exerciseId: text("exercise_id").notNull(),
    position: integer("position").notNull(),
    kind: text("kind", { enum: ["warmup", "working"] }).notNull(),
    reps: integer("reps").notNull(),
    weightKg: real("weight_kg"),
    performedAt: integer("performed_at").notNull(),
    /** The rest timer after this set in seconds (0 or null: none, or skipped). */
    restSec: integer("rest_sec"),
    ...timestamps,
  },
  (t) => [
    index("workout_set_workout_idx").on(t.workoutId),
    index("workout_set_user_exercise_idx").on(t.userId, t.exerciseId, t.performedAt),
  ],
);

/**
 * Tracking engine: one logged event of a tracker (meal, later water, focus sessions, habits…).
 * `value` is in the tracker's unit (meal: kcal); `data` holds tracker-specific fields, validated by the
 * tracker's zod schema in `shared/tracking/trackers.ts`.
 */
export const entry = sqliteTable(
  "entry",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    tracker: text("tracker").notNull(),
    occurredAt: integer("occurred_at").notNull(),
    endedAt: integer("ended_at"),
    tz: text("tz").notNull(),
    localDate: text("local_date").notNull(),
    value: real("value"),
    note: text("note"),
    data: text("data", { mode: "json" }).notNull(),
    source: text("source", { enum: ["app", "mcp", "whoop"] }).notNull(),
    ...timestamps,
  },
  (t) => [index("entry_user_tracker_date_idx").on(t.userId, t.tracker, t.localDate)],
);

/**
 * User-defined habits. Progress is logged as entries: the `habit` tracker for check, count and
 * amount habits, focus sessions (with `data.habitId`) for time habits.
 */
export const habit = sqliteTable(
  "habit",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["check", "time", "count", "amount"] }).notNull(),
    target: real("target"),
    unit: text("unit"),
    focus: text("focus", { enum: ["deep", "moderate", "call", "unfocus", "relax", "nap"] }),
    /** Bitmask: Monday = 1 … Sunday = 64. Not used by weekly habits. */
    days: integer("days").notNull(),
    /** `day`: due on `days`; `week`: a goal for the week (`week_measure`, `week_target`). */
    period: text("period", { enum: ["day", "week"] })
      .notNull()
      .default("day"),
    weekMeasure: text("week_measure", { enum: ["days", "total"] }),
    weekTarget: real("week_target"),
    /** A palette key (`habitColors`); null: picked from the id. */
    color: text("color"),
    /** An icon key (`habitIcons`); null: the name's first letter. */
    icon: text("icon"),
    position: integer("position").notNull(),
    archivedAt: integer("archived_at"),
    ...timestamps,
  },
  (t) => [index("habit_user_idx").on(t.userId)],
);

/** Supplements the user takes, for one-tap logging. Taking one is an entry of the `supplement` tracker. */
export const supplement = sqliteTable(
  "supplement",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    /** What one dose contains, per nutrient (`supplementNutrientsSchema`). */
    nutrients: text("nutrients", { mode: "json" }).notNull(),
    archivedAt: integer("archived_at"),
    ...timestamps,
  },
  (t) => [index("supplement_user_idx").on(t.userId)],
);

/** Web Push subscriptions, one per device that enabled notifications. */
export const pushSubscription = sqliteTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("push_subscription_user_idx").on(t.userId)],
);

/** When each user's next notification is due; the one-minute cron reads the due rows. */
export const notifyDue = sqliteTable(
  "notify_due",
  {
    userId: text("user_id").primaryKey(),
    dueAt: integer("due_at").notNull(),
  },
  (t) => [index("notify_due_at_idx").on(t.dueAt)],
);

/** Manual day-type overrides for nutrition targets. Days without a row follow workouts. */
export const dayType = sqliteTable(
  "day_type",
  {
    userId: text("user_id").notNull(),
    localDate: text("local_date").notNull(),
    type: text("type", { enum: ["workout", "rest"] }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] })],
);

export type User = typeof user.$inferSelect;
export type EntryRow = typeof entry.$inferSelect;
export type HabitRow = typeof habit.$inferSelect;
export type SupplementRow = typeof supplement.$inferSelect;

/**
 * A user's WHOOP connection. Tokens are encrypted with WHOOP_TOKEN_KEY (AES-GCM). WHOOP refresh
 * tokens are single-use: a refresh replaces both.
 */
export const whoopConnection = sqliteTable("whoop_connection", {
  userId: text("user_id").primaryKey(),
  whoopUserId: text("whoop_user_id"),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  /** Unix ms. */
  expiresAt: integer("expires_at").notNull(),
  scope: text("scope").notNull(),
  lastSyncAt: integer("last_sync_at"),
  ...timestamps,
});

/** WHOOP records as synced (key fields as columns, the record in `raw`). Upserted by WHOOP id. */
export const whoopSleep = sqliteTable(
  "whoop_sleep",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    cycleId: integer("cycle_id"),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    /** The local date of the end (the morning it ended). */
    localDate: text("local_date").notNull(),
    nap: integer("nap", { mode: "boolean" }).notNull(),
    scoreState: text("score_state").notNull(),
    performance: real("performance"),
    efficiency: real("efficiency"),
    /** Asleep (in bed minus awake), minutes. */
    sleepMin: real("sleep_min"),
    raw: text("raw", { mode: "json" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("whoop_sleep_user_date_idx").on(t.userId, t.localDate)],
);

export const whoopRecovery = sqliteTable(
  "whoop_recovery",
  {
    userId: text("user_id").notNull(),
    cycleId: integer("cycle_id").notNull(),
    sleepId: text("sleep_id"),
    /** The local date of its sleep's end. */
    localDate: text("local_date").notNull(),
    scoreState: text("score_state").notNull(),
    recovery: real("recovery"),
    restingHr: real("resting_hr"),
    hrvMs: real("hrv_ms"),
    raw: text("raw", { mode: "json" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.cycleId] }),
    index("whoop_recovery_user_date_idx").on(t.userId, t.localDate),
  ],
);

export const whoopCycle = sqliteTable(
  "whoop_cycle",
  {
    userId: text("user_id").notNull(),
    id: integer("id").notNull(),
    start: integer("start").notNull(),
    end: integer("end"),
    /** The local date of the start. */
    localDate: text("local_date").notNull(),
    strain: real("strain"),
    raw: text("raw", { mode: "json" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("whoop_cycle_user_date_idx").on(t.userId, t.localDate),
  ],
);

export const whoopWorkout = sqliteTable(
  "whoop_workout",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    localDate: text("local_date").notNull(),
    sport: text("sport"),
    strain: real("strain"),
    avgHr: real("avg_hr"),
    maxHr: real("max_hr"),
    raw: text("raw", { mode: "json" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("whoop_workout_user_date_idx").on(t.userId, t.localDate)],
);
