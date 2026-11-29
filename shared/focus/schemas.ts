import { z } from "zod";
import { isoTime, localDateSchema } from "../nutrition/schemas";
import { hhmm } from "../schedule";
import { sleepQualities } from "./settings";

export const focusKinds = ["deep", "moderate", "call", "unfocus", "relax", "nap"] as const;
export type FocusKind = (typeof focusKinds)[number];
/** Kinds that drain faster than the awake baseline. */
export const drainKinds = ["deep", "moderate", "call"] as const;
export type DrainKind = (typeof drainKinds)[number];
/** Kinds that restore energy (and pause the baseline): a break, deep relaxation, a power nap. */
export const restoreKinds = ["unfocus", "relax", "nap"] as const;
export type RestoreKind = (typeof restoreKinds)[number];
export const isRestore = (k: string): k is RestoreKind =>
  (restoreKinds as readonly string[]).includes(k);
/**
 * Kinds a session can have: the focus kinds, plus `other` for a time habit that does not count as
 * focus (energy keeps the normal awake drain). `other` sessions come only from habits.
 */
export const sessionKinds = [...focusKinds, "other"] as const;
export type SessionKind = (typeof sessionKinds)[number];

const tag = z.string().trim().min(1).max(30);

/**
 * `entry.data` of the focus tracker. Timers: start in `occurred_at`, end in `ended_at` (null while
 * running). Minutes added afterwards: `value` is the minutes, `occurred_at` when they were added.
 */
export const focusDataSchema = z.object({
  kind: z.enum(sessionKinds),
  /** Moderate sessions: podcast, film, reading, … */
  tag: tag.optional(),
  /** Timers: the countdown length in minutes. The timer keeps running past it until stopped. */
  targetMin: z.number().int().min(1).max(1440).optional(),
  /** What WHOOP measured during the session (a nap's sleep, or an activity such as meditation). */
  whoop: z
    .object({
      /** Average and highest heart rate (an activity), and the morning's resting heart rate. */
      avgHr: z.number().optional(),
      maxHr: z.number().optional(),
      restingHr: z.number().optional(),
      sport: z.string().max(60).optional(),
      /** A nap: share asleep, and minutes per stage. */
      efficiency: z.number().optional(),
      lightMin: z.number().optional(),
      deepMin: z.number().optional(),
      remMin: z.number().optional(),
    })
    .optional(),
  /** A time habit's session: its time counts toward that habit. */
  habitId: z.string().optional(),
});
export type FocusData = z.infer<typeof focusDataSchema>;

/**
 * `entry.data` of the sleep tracker (one entry per local date); `entry.value` is 3 / 2 / 1.
 * `source` whoop: the quality comes from WHOOP recovery (a tap in the app makes it app). `wakeAt` and
 * `bedAt` are the real night that ended that morning (Unix ms), `recovery` WHOOP's score (0–100).
 */
export const sleepDataSchema = z.object({
  quality: z.enum(sleepQualities),
  source: z.enum(["app", "whoop"]).optional(),
  wakeAt: z.number().int().positive().optional(),
  bedAt: z.number().int().positive().optional(),
  recovery: z.number().min(0).max(100).optional(),
});
export type SleepData = z.infer<typeof sleepDataSchema>;

const minutes = z
  .number()
  .int()
  .min(1)
  .max(24 * 60);

/** Minutes added afterwards: no time of day, they apply when added. */
export const logFocusInput = z.object({
  /** Client-generated UUID; logging the same id again is a no-op. */
  id: z.uuid().optional(),
  kind: z.enum(focusKinds),
  tag: tag.optional(),
  minutes,
  /** When they were added, ISO 8601 with offset; default now. */
  time: isoTime.optional(),
});
export type LogFocusInput = z.infer<typeof logFocusInput>;

/** Starts a timer, which stops the running one (one timer at a time). */
export const startFocusInput = z.object({
  id: z.uuid().optional(),
  kind: z.enum(focusKinds),
  tag: tag.optional(),
  /** Count down from this many minutes; signals at zero but keeps running until stopped. */
  minutes: minutes.optional(),
  /** Start, ISO 8601 with offset; default now. */
  time: isoTime.optional(),
});
export type StartFocusInput = z.infer<typeof startFocusInput>;

/**
 * `minutes` sets the length (and stops a running timer); `tag: null` removes the tag; `targetMin`
 * changes a timer's countdown (null: count up).
 */
export const updateFocusInput = z.object({
  minutes: minutes.optional(),
  tag: tag.nullable().optional(),
  targetMin: minutes.nullable().optional(),
});
export type UpdateFocusInput = z.infer<typeof updateFocusInput>;

export const stopFocusInput = z.object({
  /** When it stopped, ISO 8601 with offset; default now. */
  time: isoTime.optional(),
  /** Stop only this timer (no-op if it already stopped); default every running timer. */
  id: z.uuid().optional(),
});

export const setSleepInput = z.object({
  quality: z.enum(sleepQualities),
  /** The day it applies to; default today. */
  date: localDateSchema.optional(),
  /** When the user woke up that day ("HH:MM", local); the day starts then. */
  wakeTime: hhmm.optional(),
});
export type SetSleepInput = z.infer<typeof setSleepInput>;
