import { and, eq, gte, lte } from "drizzle-orm";
import { parseFocusSettings } from "../../shared/focus/settings";
import { METRICS } from "../../shared/metrics/registry";
import { addDays, localDate } from "../../shared/time";
import {
  activityDetail,
  asleepMin,
  matchSpan,
  napDetail,
  nights,
  qualityOf,
  spanOf,
} from "../../shared/whoop/map";
import type {
  WhoopCycle,
  WhoopRecovery,
  WhoopSleep,
  WhoopStatusDto,
  WhoopSyncDto,
  WhoopWorkout,
} from "../../shared/whoop/types";
import type { Db } from "../db";
import { whoopConnection, whoopCycle, whoopRecovery, whoopSleep, whoopWorkout } from "../db/schema";
import { WhoopClient, type WhoopConfig, WhoopError } from "../whoop/client";
import * as focus from "./focus";
import type { DayUser } from "./levels";
import { replaceMetrics } from "./metrics";
import { getSetting } from "./users";

// WHOOP sync, on demand (the home screen's sync button, or Claude). It stores the records, then:
// - each night's wake and bed time and recovery go on that day's sleep entry: water and focus follow
//   the real night, and recovery sets the day's start energy (shared/focus/model.ts);
// - a WHOOP nap becomes a nap session, unless it belongs to one logged in the app;
// - a WHOOP activity (e.g. meditation) during a relax or nap session adds its heart rate to it;
// - recovery, HRV, resting heart rate, sleep and strain become daily metrics.

const DAY = 24 * 60 * 60_000;
/**
 * The first sync looks back this far; later ones from the last sync, with overlap for rescoring.
 * Kept short: Workers Free allows 50 D1 queries per request, and each night is a few.
 */
const FIRST_DAYS = 3;
const OVERLAP_MS = 2 * DAY;

const WHOOP_METRICS = [
  METRICS.whoopRecovery.id,
  METRICS.whoopHrv.id,
  METRICS.whoopRestingHr.id,
  METRICS.whoopSleep.id,
  METRICS.whoopSleepPerformance.id,
  METRICS.whoopStrain.id,
];

export async function whoopStatus(
  db: Db,
  cfg: WhoopConfig | null,
  userId: string,
): Promise<WhoopStatusDto> {
  const c = await db.query.whoopConnection.findFirst({
    where: eq(whoopConnection.userId, userId),
  });
  return { configured: cfg !== null, connected: !!c, lastSyncAt: c?.lastSyncAt ?? null };
}

export async function disconnectWhoop(db: Db, cfg: WhoopConfig | null, userId: string) {
  if (cfg) await new WhoopClient(db, cfg, userId).revoke();
  await db.delete(whoopConnection).where(eq(whoopConnection.userId, userId));
}

const ms = (iso: string) => Date.parse(iso);

async function store(
  db: Db,
  userId: string,
  tz: string,
  r: {
    sleeps: WhoopSleep[];
    recoveries: WhoopRecovery[];
    cycles: WhoopCycle[];
    workouts: WhoopWorkout[];
  },
) {
  const now = Date.now();
  const sleepDate = new Map(r.sleeps.map((s) => [s.id, localDate(ms(s.end), tz)]));
  const statements = [
    ...r.sleeps.map((s) => {
      const row = {
        userId,
        cycleId: s.cycle_id ?? null,
        start: ms(s.start),
        end: ms(s.end),
        localDate: sleepDate.get(s.id) as string,
        nap: s.nap,
        scoreState: s.score_state,
        performance: s.score?.sleep_performance_percentage ?? null,
        efficiency: s.score?.sleep_efficiency_percentage ?? null,
        sleepMin: asleepMin(s),
        raw: s,
        updatedAt: now,
      };
      return db
        .insert(whoopSleep)
        .values({ id: s.id, ...row })
        .onConflictDoUpdate({ target: whoopSleep.id, set: row });
    }),
    ...r.recoveries.flatMap((x) => {
      const date = x.sleep_id ? sleepDate.get(x.sleep_id) : undefined;
      if (!date) return [];
      const row = {
        sleepId: x.sleep_id ?? null,
        localDate: date,
        scoreState: x.score_state,
        recovery: x.score?.recovery_score ?? null,
        restingHr: x.score?.resting_heart_rate ?? null,
        hrvMs: x.score?.hrv_rmssd_milli ?? null,
        raw: x,
        updatedAt: now,
      };
      return [
        db
          .insert(whoopRecovery)
          .values({ userId, cycleId: x.cycle_id, ...row })
          .onConflictDoUpdate({ target: [whoopRecovery.userId, whoopRecovery.cycleId], set: row }),
      ];
    }),
    ...r.cycles.map((c) => {
      const row = {
        start: ms(c.start),
        end: c.end ? ms(c.end) : null,
        localDate: localDate(ms(c.start), tz),
        strain: c.score?.strain ?? null,
        raw: c,
        updatedAt: now,
      };
      return db
        .insert(whoopCycle)
        .values({ userId, id: c.id, ...row })
        .onConflictDoUpdate({ target: [whoopCycle.userId, whoopCycle.id], set: row });
    }),
    ...r.workouts.map((w) => {
      const row = {
        userId,
        start: ms(w.start),
        end: ms(w.end),
        localDate: localDate(ms(w.start), tz),
        sport: w.sport_name ?? null,
        strain: w.score?.strain ?? null,
        avgHr: w.score?.average_heart_rate ?? null,
        maxHr: w.score?.max_heart_rate ?? null,
        raw: w,
        updatedAt: now,
      };
      return db
        .insert(whoopWorkout)
        .values({ id: w.id, ...row })
        .onConflictDoUpdate({ target: whoopWorkout.id, set: row });
    }),
  ];
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

/** Pulls WHOOP data since the last sync and applies it to the app. */
export async function syncWhoop(
  db: Db,
  cfg: WhoopConfig,
  u: DayUser,
  now = Date.now(),
): Promise<WhoopSyncDto> {
  const conn = await db.query.whoopConnection.findFirst({
    where: eq(whoopConnection.userId, u.id),
  });
  if (!conn) throw new WhoopError("WHOOP is not connected", 409);
  const client = new WhoopClient(db, cfg, u.id);
  const since = conn.lastSyncAt ? conn.lastSyncAt - OVERLAP_MS : now - FIRST_DAYS * DAY;
  const start = new Date(since).toISOString();
  const sleeps = await client.collect<WhoopSleep>("/v2/activity/sleep", start);
  const recoveries = await client.collect<WhoopRecovery>("/v2/recovery", start);
  const cycles = await client.collect<WhoopCycle>("/v2/cycle", start);
  const workouts = await client.collect<WhoopWorkout>("/v2/activity/workout", start);
  await store(db, u.id, u.tz, { sleeps, recoveries, cycles, workouts });

  const settings = parseFocusSettings(await getSetting(db, u.id, "focus"));
  const recOf = new Map(recoveries.flatMap((r) => (r.sleep_id ? [[r.sleep_id, r]] : [])));
  const changed = new Set<string>();
  const metricDays = new Map<string, { metric: string; value: number }[]>();
  /** One row per day and metric: two cycles can start on the same day (keep the higher value). */
  const put = (date: string, metric: string, value: number | null | undefined) => {
    if (value === null || value === undefined) return;
    const rows = metricDays.get(date) ?? [];
    const same = rows.find((r) => r.metric === metric);
    if (same) same.value = Math.max(same.value, value);
    else metricDays.set(date, [...rows, { metric, value }]);
  };

  // The nights: wake and bed times, recovery and the sleep quality band.
  const restingOn = new Map<string, number>();
  for (const [date, s] of nights(sleeps, (x) => localDate(ms(x.end), u.tz))) {
    const rec = recOf.get(s.id)?.score;
    const recovery = rec ? Math.round(rec.recovery_score) : null;
    if (rec) restingOn.set(date, rec.resting_heart_rate);
    const quality = qualityOf(recovery ?? settings.recovery.ok, settings.recovery);
    if (
      await focus.importNight(db, u, date, {
        wakeAt: ms(s.end),
        bedAt: ms(s.start),
        recovery,
        quality,
      })
    )
      changed.add(date);
    put(date, METRICS.whoopRecovery.id, rec?.recovery_score);
    put(date, METRICS.whoopHrv.id, rec?.hrv_rmssd_milli);
    put(date, METRICS.whoopRestingHr.id, rec?.resting_heart_rate);
    put(date, METRICS.whoopSleep.id, asleepMin(s));
    put(date, METRICS.whoopSleepPerformance.id, s.score?.sleep_performance_percentage);
  }
  for (const c of cycles)
    put(localDate(ms(c.start), u.tz), METRICS.whoopStrain.id, c.score?.strain);
  for (const [date, rows] of metricDays) await replaceMetrics(db, u.id, date, WHOOP_METRICS, rows);

  // Naps and activities against the app's rest sessions.
  const from = localDate(since, u.tz);
  const to = localDate(now, u.tz);
  const sessions = await focus.restSessions(db, u.id, addDays(from, -1), to);
  const spans = sessions.map((e) => ({ id: e.id, from: e.startedAt, to: e.endedAt as number }));
  for (const s of sleeps.filter((x) => x.nap)) {
    // Imported by an earlier sync.
    if (spans.some((x) => x.id === s.id)) continue;
    const match = matchSpan(
      spanOf(s),
      spans.filter((x) => x.id !== s.id),
    );
    if (match) await focus.attachWhoop(db, u, match.id, napDetail(s));
    else {
      const nap = await focus.importNap(db, u, {
        id: s.id,
        start: ms(s.start),
        end: ms(s.end),
        whoop: napDetail(s),
      });
      changed.add(nap.localDate);
    }
  }
  const deltas = new Map<string, number[]>();
  for (const w of workouts) {
    const match = matchSpan(spanOf(w), spans);
    if (!match) continue;
    const session = sessions.find((e) => e.id === match.id);
    if (!session) continue;
    const resting =
      restingOn.get(session.localDate) ?? (await restingHrOn(db, u.id, session.localDate));
    await focus.attachWhoop(db, u, match.id, activityDetail(w, resting));
    if (session.kind === "relax" && w.score && resting !== null)
      deltas.set(session.localDate, [
        ...(deltas.get(session.localDate) ?? []),
        w.score.average_heart_rate - resting,
      ]);
  }
  for (const [date, ds] of deltas) {
    const mean = ds.reduce((a, b) => a + b, 0) / ds.length;
    await replaceMetrics(
      db,
      u.id,
      date,
      [METRICS.focusRelaxHrDelta.id],
      [{ metric: METRICS.focusRelaxHrDelta.id, value: Math.round(mean * 10) / 10 }],
    );
  }

  await focus.refreshDays(db, u, [...changed]);
  await db
    .update(whoopConnection)
    .set({ lastSyncAt: now, updatedAt: now })
    .where(eq(whoopConnection.userId, u.id));
  return {
    sleeps: sleeps.length,
    recoveries: recoveries.length,
    cycles: cycles.length,
    workouts: workouts.length,
    days: [...changed].sort(),
    lastSyncAt: now,
  };
}

async function restingHrOn(db: Db, userId: string, date: string): Promise<number | null> {
  const [r] = await db
    .select({ hr: whoopRecovery.restingHr })
    .from(whoopRecovery)
    .where(and(eq(whoopRecovery.userId, userId), eq(whoopRecovery.localDate, date)));
  return r?.hr ?? null;
}

/** Stored WHOOP data for Claude: per day, the night, recovery, strain and activities. */
export async function listWhoop(db: Db, userId: string, from: string, to: string) {
  const [sleeps, recoveries, cycles, workouts] = await Promise.all([
    db
      .select()
      .from(whoopSleep)
      .where(
        and(
          eq(whoopSleep.userId, userId),
          gte(whoopSleep.localDate, from),
          lte(whoopSleep.localDate, to),
        ),
      ),
    db
      .select()
      .from(whoopRecovery)
      .where(
        and(
          eq(whoopRecovery.userId, userId),
          gte(whoopRecovery.localDate, from),
          lte(whoopRecovery.localDate, to),
        ),
      ),
    db
      .select()
      .from(whoopCycle)
      .where(
        and(
          eq(whoopCycle.userId, userId),
          gte(whoopCycle.localDate, from),
          lte(whoopCycle.localDate, to),
        ),
      ),
    db
      .select()
      .from(whoopWorkout)
      .where(
        and(
          eq(whoopWorkout.userId, userId),
          gte(whoopWorkout.localDate, from),
          lte(whoopWorkout.localDate, to),
        ),
      ),
  ]);
  return {
    sleeps: sleeps.map(({ raw: _r, userId: _u, ...s }) => s),
    recoveries: recoveries.map(({ raw: _r, userId: _u, ...r }) => r),
    cycles: cycles.map(({ raw: _r, userId: _u, ...c }) => c),
    workouts: workouts.map(({ raw: _r, userId: _u, ...w }) => w),
  };
}
