import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { focusDayStats, focusState, sleepValue } from "../../shared/focus/model";
import {
  type FocusData,
  isRestore,
  type LogFocusInput,
  type SessionKind,
  type SetSleepInput,
  type SleepData,
  type StartFocusInput,
  type UpdateFocusInput,
} from "../../shared/focus/schemas";
import {
  applyFocusSettingsPatch,
  type FocusSettings,
  type FocusSettingsPatch,
  focusSettingsKey,
  focusSettingsSchema,
  parseFocusSettings,
} from "../../shared/focus/settings";
import type {
  FocusEntryDto,
  FocusInputsDto,
  FocusStateDto,
  SleepDto,
} from "../../shared/focus/types";
import { METRICS } from "../../shared/metrics/registry";
import { wakeInstant, withNights, zonedInstant } from "../../shared/schedule";
import { addDays, localDate, weekRange } from "../../shared/time";
import type { Db } from "../db";
import { type EntryRow, entry, metricDaily } from "../db/schema";
import {
  checkRange,
  deleteEntry,
  getEntry,
  listEntries,
  logEntry,
  parseTime,
  updateEntry,
} from "./entries";
import { InvalidError, NotFoundError } from "./errors";
import { refinalizeHabits } from "./habitStats";
import { type ClosedDayRollup, type DayUser, finalizeClosedDays, refinalize } from "./levels";
import { replaceMetrics } from "./metrics";
import { getSetting, putSetting } from "./users";

// Focus energy: sessions (deep, moderate, unfocus) are entries of the `focus` tracker, the day's sleep
// quality an entry of the `sleep` tracker. Energy is simulated by the level engine
// (shared/focus/model.ts) on every read; the client runs the same simulation live.

const MIN = 60_000;
/** A start this far in the future is a mistake (clock skew is allowed). */
const FUTURE_MS = 5 * MIN;

export function toDto(r: EntryRow): FocusEntryDto {
  const d = r.data as FocusData;
  return {
    id: r.id,
    kind: d.kind,
    tag: d.tag ?? null,
    startedAt: r.occurredAt,
    endedAt: r.endedAt,
    minutes: r.value,
    targetMin: d.targetMin ?? null,
    habitId: d.habitId ?? null,
    ...(d.whoop ? { whoop: d.whoop } : {}),
    localDate: r.localDate,
    source: r.source,
  };
}

export function sleepDto(r: EntryRow): SleepDto {
  const d = r.data as SleepData;
  return {
    id: r.id,
    date: r.localDate,
    quality: d.quality,
    setAt: r.occurredAt,
    ...(d.source ? { source: d.source } : {}),
    ...(d.wakeAt !== undefined ? { wakeAt: d.wakeAt } : {}),
    ...(d.bedAt !== undefined ? { bedAt: d.bedAt } : {}),
    ...(d.recovery !== undefined ? { recovery: d.recovery } : {}),
  };
}

// ---------- settings ----------

export async function getFocusSettings(db: Db, userId: string): Promise<FocusSettings> {
  return parseFocusSettings(await getSetting(db, userId, focusSettingsKey));
}

/** New settings apply to the whole open day; finalised days keep their rollups. */
export async function setFocusSettings(
  db: Db,
  userId: string,
  patch: FocusSettingsPatch,
): Promise<FocusSettings> {
  const next = applyFocusSettingsPatch(await getFocusSettings(db, userId), patch);
  const r = focusSettingsSchema.safeParse(next);
  if (!r.success) throw new InvalidError(r.error.issues.map((i) => i.message).join("; "));
  await putSetting(db, userId, focusSettingsKey, r.data);
  return r.data;
}

// ---------- inputs ----------

/** Timers still running, whatever day they started on (added minutes have a value instead). */
export const runningRows = (db: Db, userId: string) =>
  db
    .select()
    .from(entry)
    .where(
      and(
        eq(entry.userId, userId),
        eq(entry.tracker, "focus"),
        isNull(entry.endedAt),
        isNull(entry.value),
      ),
    );

async function loadInputs(
  db: Db,
  u: DayUser,
  range: { from: string; to: string },
): Promise<FocusInputsDto> {
  const [settings, rows, running, sleep] = await Promise.all([
    getFocusSettings(db, u.id),
    listEntries(db, u.id, "focus", range),
    runningRows(db, u.id),
    listEntries(db, u.id, "sleep", range),
  ]);
  const ids = new Set(rows.map((r) => r.id));
  const nights = sleep.map(sleepDto);
  return {
    tz: u.tz,
    schedule: withNights(u.schedule, nights),
    settings,
    entries: [...rows, ...running.filter((r) => !ids.has(r.id))].map(toDto),
    sleep: nights,
  };
}

// ---------- rollups ----------

const DAY_METRICS = [
  METRICS.focusMinEnergy.id,
  METRICS.focusLowSuggest.id,
  METRICS.focusLowRecommend.id,
  METRICS.focusLowUrgent.id,
];

/** Lowest energy and time at or below each threshold, for closed days with sessions or sleep. */
async function writeDayStats(db: Db, u: DayUser, from: string, to: string) {
  const inputs = await loadInputs(db, u, { from: addDays(from, -1), to: addDays(to, 1) });
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const tracked =
      inputs.entries.some((e) => e.localDate === d) || inputs.sleep.some((s) => s.date === d);
    const st = tracked ? focusDayStats(inputs, d) : null;
    await replaceMetrics(
      db,
      u.id,
      d,
      DAY_METRICS,
      st
        ? [
            { metric: METRICS.focusMinEnergy.id, value: st.minEnergy },
            { metric: METRICS.focusLowSuggest.id, value: st.lowMin.suggest },
            { metric: METRICS.focusLowRecommend.id, value: st.lowMin.recommend },
            { metric: METRICS.focusLowUrgent.id, value: st.lowMin.urgent },
          ]
        : [],
    );
  }
}

const rollup = (db: Db, u: DayUser): ClosedDayRollup => ({
  key: "focus.finalized",
  trackers: ["focus", "sleep"],
  write: (from, to) => writeDayStats(db, u, from, to),
});

/** Writes the closed-day rollups up to yesterday (stats read them). */
export const finalizeFocusDays = (db: Db, u: DayUser, now = Date.now()) =>
  finalizeClosedDays(db, u, rollup(db, u), now);

/**
 * A day's sessions and the next day's early start (sleep set before the wake) shape its stats; time
 * habits' sessions also count toward habit attainment.
 */
const afterWrite = async (db: Db, u: DayUser, ...dates: string[]) => {
  const ds = [...new Set(dates)];
  await Promise.all(ds.map((d) => refinalize(db, u, rollup(db, u), addDays(d, -1), d)));
  await refinalizeHabits(db, u, ...ds);
};

// ---------- reads ----------

/** Deep focus goal progress from Monday up to the day before `today` (from the daily rollups). */
async function weekBefore(db: Db, userId: string, today: string) {
  const from = weekRange(today).start;
  const rows =
    from < today
      ? await db
          .select({ metric: metricDaily.metric, value: sql<number>`sum(${metricDaily.value})` })
          .from(metricDaily)
          .where(
            and(
              eq(metricDaily.userId, userId),
              inArray(metricDaily.metric, [METRICS.focusGoalSessions.id, METRICS.focusGoalMin.id]),
              gte(metricDaily.localDate, from),
              lt(metricDaily.localDate, today),
            ),
          )
          .groupBy(metricDaily.metric)
      : [];
  const of = (id: string) => rows.find((r) => r.metric === id)?.value ?? 0;
  return {
    from,
    before: { sessions: of(METRICS.focusGoalSessions.id), minutes: of(METRICS.focusGoalMin.id) },
  };
}

export async function getFocusInputs(
  db: Db,
  u: DayUser,
  now = Date.now(),
): Promise<FocusInputsDto> {
  await finalizeClosedDays(db, u, rollup(db, u), now);
  const today = localDate(now, u.tz);
  const [inputs, week] = await Promise.all([
    loadInputs(db, u, { from: addDays(today, -1), to: today }),
    weekBefore(db, u.id, today),
  ]);
  return { ...inputs, week };
}

export async function getFocusState(db: Db, u: DayUser, now = Date.now()) {
  return focusState(await getFocusInputs(db, u, now), now);
}

/** The state without the timeline (for Claude). */
export const stateSummary = ({ points: _, ...rest }: FocusStateDto) => rest;

export async function listFocus(
  db: Db,
  userId: string,
  range: { from: string; to: string },
): Promise<{ entries: FocusEntryDto[]; sleep: SleepDto[] }> {
  checkRange(range.from, range.to);
  const [rows, sleep] = await Promise.all([
    listEntries(db, userId, "focus", range),
    listEntries(db, userId, "sleep", range),
  ]);
  return { entries: rows.map(toDto), sleep: sleep.map(sleepDto) };
}

// ---------- writes ----------

/**
 * Stops every running timer (or only timer `id`) at `at` (never before its start). A timer stopped
 * within a minute was a mis-tap and is removed. Returns what was stopped.
 */
export async function stopFocus(
  db: Db,
  u: DayUser,
  at = Date.now(),
  id?: string,
): Promise<FocusEntryDto[]> {
  const running = (await runningRows(db, u.id)).filter((r) => !id || r.id === id);
  const out: FocusEntryDto[] = [];
  for (const r of running) {
    if (at - r.occurredAt < MIN) {
      await deleteEntry(db, u.id, "focus", r.id);
      continue;
    }
    const row = await updateEntry(db, u.id, u.tz, "focus", r.id, { endedAt: at });
    out.push(toDto(row));
  }
  await afterWrite(db, u, ...running.map((r) => r.localDate));
  return out;
}

/** `entry.data` without empty fields. */
const focusData = (d: FocusData): FocusData => ({
  kind: d.kind,
  ...(d.tag ? { tag: d.tag } : {}),
  ...(d.targetMin ? { targetMin: d.targetMin } : {}),
  ...(d.habitId ? { habitId: d.habitId } : {}),
  ...(d.whoop ? { whoop: d.whoop } : {}),
});

/** A session from a time habit: any session kind, and the habit it counts toward. */
type FromHabit = { kind: SessionKind; habitId?: string };

async function existing(db: Db, userId: string, id: string | undefined) {
  const row = id ? await getEntry(db, userId, "focus", id) : null;
  return row ? toDto(row) : null;
}

/** Minutes added afterwards: no time of day, they apply when added (default now). Idempotent by id. */
export async function logFocus(
  db: Db,
  u: DayUser,
  input: Omit<LogFocusInput, "kind"> & FromHabit,
  source: "app" | "mcp" | "whoop",
): Promise<FocusEntryDto> {
  const done = await existing(db, u.id, input.id);
  if (done) return done;
  const now = Date.now();
  const at = parseTime(input.time) ?? now;
  if (at > now + FUTURE_MS) throw new InvalidError("time is in the future");
  const row = await logEntry(db, u.id, u.tz, "focus", {
    id: input.id,
    occurredAt: at,
    value: input.minutes,
    data: focusData({ kind: input.kind, tag: input.tag, habitId: input.habitId }),
    source,
  });
  await afterWrite(db, u, row.localDate);
  return toDto(row);
}

/** Starts a timer; the running one stops first (one timer at a time). Idempotent by id. */
export async function startFocus(
  db: Db,
  u: DayUser,
  input: Omit<StartFocusInput, "kind"> & FromHabit,
  source: "app" | "mcp" | "whoop",
): Promise<FocusEntryDto> {
  const done = await existing(db, u.id, input.id);
  if (done) return done;
  const now = Date.now();
  const start = parseTime(input.time) ?? now;
  if (start > now + FUTURE_MS) throw new InvalidError("start is in the future");
  await stopFocus(db, u, start);
  const row = await logEntry(db, u.id, u.tz, "focus", {
    id: input.id,
    occurredAt: start,
    endedAt: null,
    value: null,
    data: focusData({
      kind: input.kind,
      tag: input.tag,
      targetMin: input.minutes,
      habitId: input.habitId,
    }),
    source,
  });
  await afterWrite(db, u, row.localDate);
  return toDto(row);
}

/**
 * `minutes` changes added minutes, or sets a timer's length (stopping it if it runs). `tag: null`
 * removes the tag; `targetMin` changes the countdown (null: count up).
 */
export async function updateFocus(
  db: Db,
  u: DayUser,
  id: string,
  patch: UpdateFocusInput,
): Promise<FocusEntryDto> {
  const current = await getEntry(db, u.id, "focus", id);
  if (!current) throw new NotFoundError("focus entry");
  const d = current.data as FocusData;
  const tag = patch.tag === undefined ? d.tag : (patch.tag ?? undefined);
  const targetMin = patch.targetMin === undefined ? d.targetMin : (patch.targetMin ?? undefined);
  const added = current.value !== null;
  const row = await updateEntry(db, u.id, u.tz, "focus", id, {
    ...(patch.minutes === undefined
      ? {}
      : added
        ? { value: patch.minutes }
        : { endedAt: current.occurredAt + patch.minutes * MIN }),
    data: focusData({ ...d, tag, targetMin }),
  });
  await afterWrite(db, u, row.localDate);
  return toDto(row);
}

/** Returns the entry's local date, or null when it didn't exist (idempotent). */
export async function deleteFocus(db: Db, u: DayUser, id: string): Promise<string | null> {
  const row = await deleteEntry(db, u.id, "focus", id);
  if (!row) return null;
  await afterWrite(db, u, row.localDate);
  return row.localDate;
}

/**
 * One sleep entry per day. Set today, it is stamped with the time of the tap (before the wake time
 * that starts the day early); set for a past day, with that day's wake time.
 */
export async function setSleep(
  db: Db,
  u: DayUser,
  input: SetSleepInput,
  source: "app" | "mcp" | "whoop",
): Promise<SleepDto> {
  const now = Date.now();
  const today = localDate(now, u.tz);
  const date = input.date ?? today;
  if (date > today) throw new InvalidError("date is in the future");
  const [existing] = await listEntries(db, u.id, "sleep", { from: date, to: date });
  const before = (existing?.data ?? {}) as Partial<SleepData>;
  const wakeAt = input.wakeTime ? zonedInstant(date, input.wakeTime, u.tz) : before.wakeAt;
  // Set in the app (or by Claude), the quality wins over WHOOP; the night's times stay.
  const data: SleepData = {
    ...before,
    quality: input.quality,
    source: "app",
    ...(wakeAt !== undefined ? { wakeAt } : {}),
  };
  const value = sleepValue[input.quality];
  const row = existing
    ? await updateEntry(db, u.id, u.tz, "sleep", existing.id, { value, data })
    : await logEntry(db, u.id, u.tz, "sleep", {
        occurredAt: date === today ? now : (wakeAt ?? wakeInstant(date, u.schedule, u.tz)),
        value,
        data,
        source,
      });
  await afterWrite(db, u, date);
  return sleepDto(row);
}

// ---------- WHOOP ----------

type WhoopDetail = NonNullable<FocusData["whoop"]>;

/**
 * The night that ended on `date` from WHOOP: the real wake and bed times, and recovery. The quality
 * follows recovery unless it was set in the app (or by Claude). Returns whether anything changed.
 * Call `refreshDays` with the changed days afterwards.
 */
export async function importNight(
  db: Db,
  u: DayUser,
  date: string,
  night: { wakeAt: number; bedAt: number; recovery: number | null; quality: SleepData["quality"] },
): Promise<boolean> {
  const [existing] = await listEntries(db, u.id, "sleep", { from: date, to: date });
  const before = existing?.data as SleepData | undefined;
  // Entries without a source were tapped in the app before WHOOP existed.
  const manual = before !== undefined && before.source !== "whoop";
  const data: SleepData = {
    ...before,
    quality: manual ? before.quality : night.quality,
    source: manual ? (before.source ?? "app") : "whoop",
    wakeAt: night.wakeAt,
    bedAt: night.bedAt,
    ...(night.recovery !== null ? { recovery: night.recovery } : {}),
  };
  if (
    before &&
    before.quality === data.quality &&
    before.wakeAt === data.wakeAt &&
    before.bedAt === data.bedAt &&
    before.recovery === data.recovery
  )
    return false;
  const value = sleepValue[data.quality];
  if (existing) await updateEntry(db, u.id, u.tz, "sleep", existing.id, { value, data });
  else
    await logEntry(db, u.id, u.tz, "sleep", {
      occurredAt: night.wakeAt,
      value,
      data,
      source: "whoop",
    });
  return true;
}

/** After imports: the closed-day rollups of these days (once, not per import). */
export const refreshDays = (db: Db, u: DayUser, dates: string[]) => afterWrite(db, u, ...dates);

/** A WHOOP nap as a nap session, idempotent by its WHOOP id. */
export async function importNap(
  db: Db,
  u: DayUser,
  nap: { id: string; start: number; end: number; whoop: WhoopDetail },
) {
  const row = await logEntry(db, u.id, u.tz, "focus", {
    id: nap.id,
    occurredAt: nap.start,
    endedAt: nap.end,
    value: null,
    data: { kind: "nap", whoop: nap.whoop },
    source: "whoop",
  });
  return toDto(row);
}

/** What WHOOP measured during an app session (heart rate, or a nap's stages). */
export async function attachWhoop(db: Db, u: DayUser, id: string, whoop: WhoopDetail) {
  const current = await getEntry(db, u.id, "focus", id);
  if (!current) return;
  const d = current.data as FocusData;
  await updateEntry(db, u.id, u.tz, "focus", id, {
    data: { ...d, whoop: { ...d.whoop, ...whoop } },
  });
}

/** Sessions that can carry WHOOP data (timers of the rest kinds) between two dates. */
export async function restSessions(db: Db, userId: string, from: string, to: string) {
  const rows = await listEntries(db, userId, "focus", { from, to });
  return rows.map(toDto).filter((e) => e.endedAt !== null && isRestore(e.kind));
}
