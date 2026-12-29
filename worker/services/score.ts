import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { weekAttainment } from "../../shared/habits/attainment";
import type { WeekAmounts } from "../../shared/habits/logic";
import { METRICS } from "../../shared/metrics/registry";
import { targetsFor } from "../../shared/nutrition/settings";
import { resolveDayType } from "../../shared/nutrition/summary";
import { type ScoreDay, type WeekInput, weekScore } from "../../shared/score/model";
import {
  applyScoreSettingsPatch,
  parseScoreSettings,
  type ScoreSettings,
  type ScoreSettingsPatch,
  scoreSettingsKey,
  scoreSettingsSchema,
} from "../../shared/score/settings";
import type { WeekScoreDto, WeekSummaryDto } from "../../shared/score/types";
import { addDays, type LocalDate, localDate, weekRange } from "../../shared/time";
import { MUSCLE_GROUPS } from "../../shared/workouts/groups";
import type { Db } from "../db";
import { dayType, entry, habit, metricDaily, userSetting as userSettingTable } from "../db/schema";
import { InvalidError } from "./errors";
import { getFocusSettings } from "./focus";
import { finalizeHabitDays, habitDto } from "./habitStats";
import type { DayUser } from "./levels";
import { replaceMetrics, SCORE_DIRTY_KEY } from "./metrics";
import { getNutritionTargets } from "./nutrition";
import { getSetting, putSetting } from "./users";
import { getWaterSettings } from "./water";
import { getWorkoutSettings } from "./workouts";

// The weekly score (shared/score/model.ts) from the week's rollups. The running week is computed on
// every read; finished weeks are written to `metric_daily` on their Monday (`score.points`,
// `score.block`), and written again when a rollup of that week changes (`score.dirty`).

const M = METRICS;
const IDS = [
  M.kcal,
  M.protein,
  M.kcalTarget,
  M.proteinTarget,
  M.waterIntake,
  M.waterTarget,
  M.workoutsCount,
  M.workingSets,
  M.focusGoalSessions,
  M.focusGoalMin,
  M.habitAmount,
  M.habitMinutes,
].map((m) => m.id);

const FINALIZED_KEY = "score.finalized";
/** Finished weeks are scored at most this far back at once (the app was not opened for a while). */
const MAX_WEEKS = 4;

export async function getScoreSettings(db: Db, userId: string): Promise<ScoreSettings> {
  return parseScoreSettings(await getSetting(db, userId, scoreSettingsKey));
}

/** New settings apply from the running week; finished weeks keep their points. */
export async function setScoreSettings(db: Db, userId: string, patch: ScoreSettingsPatch) {
  const next = applyScoreSettingsPatch(await getScoreSettings(db, userId), patch);
  const r = scoreSettingsSchema.safeParse(next);
  if (!r.success) throw new InvalidError(r.error.issues.map((i) => i.message).join("; "));
  if (!(r.data.kcalZeroAt > r.data.kcalTolerance))
    throw new InvalidError("kcalZeroAt must be above kcalTolerance");
  await putSetting(db, userId, scoreSettingsKey, r.data);
  return r.data;
}

/** Everything the weeks in [from, to] need, in a few queries. */
async function load(db: Db, u: DayUser, from: LocalDate, to: LocalDate) {
  const [rows, overrides, habits, nutrition, water, workouts, focus, score] = await Promise.all([
    db
      .select({
        metric: metricDaily.metric,
        date: metricDaily.localDate,
        dimension: metricDaily.dimension,
        value: metricDaily.value,
      })
      .from(metricDaily)
      .where(
        and(
          eq(metricDaily.userId, u.id),
          inArray(metricDaily.metric, IDS),
          gte(metricDaily.localDate, from),
          lte(metricDaily.localDate, to),
        ),
      ),
    db
      .select()
      .from(dayType)
      .where(
        and(eq(dayType.userId, u.id), gte(dayType.localDate, from), lte(dayType.localDate, to)),
      ),
    db.select().from(habit).where(eq(habit.userId, u.id)),
    getNutritionTargets(db, u.id),
    getWaterSettings(db, u.id),
    getWorkoutSettings(db, u.id),
    getFocusSettings(db, u.id),
    getScoreSettings(db, u.id),
  ]);
  const value = new Map<string, number>();
  const amounts: WeekAmounts = {};
  for (const r of rows) {
    if (r.metric === M.habitAmount.id || r.metric === M.habitMinutes.id) {
      const day = amounts[r.date] ?? {};
      day[r.dimension] = (day[r.dimension] ?? 0) + r.value;
      amounts[r.date] = day;
      continue;
    }
    const k = `${r.metric}|${r.date}|${r.dimension}`;
    value.set(k, (value.get(k) ?? 0) + r.value);
  }
  return {
    get: (metric: string, date: LocalDate, dimension = "") =>
      value.get(`${metric}|${date}|${dimension}`) ?? null,
    overrides: new Map(overrides.map((o) => [o.localDate, o.type])),
    habits,
    amounts,
    settings: { nutrition, water, workouts, focus, score },
  };
}

type Loaded = Awaited<ReturnType<typeof load>>;

/** The week starting `monday`, up to `today` (null: the whole week, which is over). */
function weekInput(l: Loaded, u: DayUser, monday: LocalDate, today: LocalDate | null): WeekInput {
  const sunday = addDays(monday, 6);
  const last = today ?? sunday;
  const { nutrition, water, workouts, focus } = l.settings;
  const days: ScoreDay[] = [];
  let sessions = 0;
  let goalMin = 0;
  const sets = new Map<string, number>();
  for (let d = monday; d <= last; d = addDays(d, 1)) {
    const type = resolveDayType(
      l.overrides.get(d) ?? null,
      (l.get(M.workoutsCount.id, d) ?? 0) > 0,
    ).type;
    const kcal = l.get(M.kcal.id, d);
    // A day with meals has the targets that applied; one missing there was switched off that day.
    const now = kcal === null ? targetsFor(nutrition, type) : null;
    days.push({
      date: d,
      kcal,
      proteinG: kcal === null ? null : (l.get(M.protein.id, d) ?? 0),
      kcalTarget: l.get(M.kcalTarget.id, d) ?? now?.kcal ?? null,
      proteinTarget: l.get(M.proteinTarget.id, d) ?? now?.proteinG ?? null,
      waterMl: l.get(M.waterIntake.id, d),
      waterTarget: l.get(M.waterTarget.id, d) ?? water.targetMl,
    });
    sessions += l.get(M.focusGoalSessions.id, d) ?? 0;
    goalMin += l.get(M.focusGoalMin.id, d) ?? 0;
    for (const g of MUSCLE_GROUPS)
      sets.set(g, (sets.get(g) ?? 0) + (l.get(M.workingSets.id, d, g) ?? 0));
  }
  const setTarget = MUSCLE_GROUPS.reduce((n, g) => n + workouts.targets[g], 0);
  const setDone = MUSCLE_GROUPS.reduce(
    (n, g) => n + Math.min(sets.get(g) ?? 0, workouts.targets[g]),
    0,
  );
  // Habits that existed during the week (an archived one until it was archived).
  const live = l.habits
    .filter((h) => h.archivedAt === null || localDate(h.archivedAt, u.tz) > monday)
    .map(habitDto);
  const since = new Map(l.habits.map((h) => [h.id, localDate(h.createdAt, u.tz)]));
  const habits = weekAttainment(
    live,
    l.amounts,
    last,
    (h) => since.get(h.id) ?? last,
    today === null,
  );
  return {
    days,
    today,
    sets: { done: setDone, target: setTarget },
    focus: { goal: focus.goal, progress: { sessions, minutes: goalMin } },
    habits: habits.overall,
  };
}

/** Scores finished weeks into `metric_daily` (on their Monday). */
async function writeWeeks(db: Db, u: DayUser, mondays: LocalDate[]) {
  if (mondays.length === 0) return;
  const l = await load(db, u, mondays[0] as LocalDate, addDays(mondays.at(-1) as LocalDate, 6));
  for (const m of mondays) {
    const r = weekScore(weekInput(l, u, m, null), l.settings.score);
    await replaceMetrics(
      db,
      u.id,
      m,
      [M.scorePoints.id, M.scoreBlock.id],
      [
        { metric: M.scorePoints.id, value: r.points },
        ...r.blocks.flatMap((b) =>
          b.score === null || b.weight === 0
            ? []
            : [{ metric: M.scoreBlock.id, dimension: b.key, value: Math.round(b.score * 100) }],
        ),
      ],
    );
  }
}

const mondaysBetween = (from: LocalDate, to: LocalDate) => {
  const out: LocalDate[] = [];
  for (let m = from; m <= to; m = addDays(m, 7)) out.push(m);
  return out;
};

/**
 * On a read: scores the weeks finished since the last run (at most 4, never before the first
 * entry), and again any finished week whose rollups changed since (`score.dirty`).
 */
export async function finalizeWeeks(db: Db, u: DayUser, now = Date.now()) {
  await finalizeHabitDays(db, u, now);
  const current = weekRange(localDate(now, u.tz)).start;
  const lastClosed = addDays(current, -7);
  const [done, dirty] = await Promise.all([
    getSetting(db, u.id, FINALIZED_KEY) as Promise<string | undefined>,
    getSetting(db, u.id, SCORE_DIRTY_KEY) as Promise<string | undefined>,
  ]);
  const earliest = addDays(current, -7 * MAX_WEEKS);
  const weeks = new Set<LocalDate>();
  if (!done || done < lastClosed) {
    const [first] = await db
      .select({ d: sql<string | null>`min(${entry.localDate})` })
      .from(entry)
      .where(eq(entry.userId, u.id));
    const firstWeek = first?.d ? weekRange(first.d).start : current;
    const from = [done ? addDays(done, 7) : firstWeek, firstWeek, earliest].sort().at(-1) as string;
    for (const m of mondaysBetween(from, lastClosed)) weeks.add(m);
    await putSetting(db, u.id, FINALIZED_KEY, lastClosed);
  }
  if (dirty && done) {
    const from = [weekRange(dirty).start, earliest].sort().at(-1) as string;
    for (const m of mondaysBetween(from, [done, lastClosed].sort()[0] as string)) weeks.add(m);
  }
  if (dirty) await deleteSetting(db, u.id, SCORE_DIRTY_KEY);
  await writeWeeks(db, u, [...weeks].sort());
}

const deleteSetting = (db: Db, userId: string, key: string) =>
  db
    .delete(userSettingTable)
    .where(and(eq(userSettingTable.userId, userId), eq(userSettingTable.key, key)));

/** A week's score: the running one live (default), or a finished one. */
export async function getWeekScore(
  db: Db,
  u: DayUser,
  week?: LocalDate,
  now = Date.now(),
): Promise<WeekScoreDto> {
  await finalizeWeeks(db, u, now);
  const today = localDate(now, u.tz);
  const monday = weekRange(week ?? today).start;
  if (monday > today) throw new InvalidError("that week has not started");
  const running = monday === weekRange(today).start;
  const l = await load(db, u, monday, addDays(monday, 6));
  const r = weekScore(weekInput(l, u, monday, running ? today : null), l.settings.score);
  return { weekStart: monday, weekEnd: addDays(monday, 6), running, ...r };
}

/** Points per week in [from, to]: finished weeks from the rollups, the running one live. */
export async function listWeekScores(
  db: Db,
  u: DayUser,
  from: LocalDate,
  to: LocalDate,
  now = Date.now(),
): Promise<WeekSummaryDto[]> {
  const current = await getWeekScore(db, u, undefined, now);
  const settings = await getScoreSettings(db, u.id);
  const rows = await db
    .select({ date: metricDaily.localDate, value: metricDaily.value })
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.userId, u.id),
        eq(metricDaily.metric, M.scorePoints.id),
        gte(metricDaily.localDate, weekRange(from).start),
        lte(metricDaily.localDate, to),
      ),
    );
  const out: WeekSummaryDto[] = rows
    .filter((r) => r.date !== current.weekStart)
    .map((r) => ({
      weekStart: r.date,
      points: r.value,
      level: 1 + settings.levels.filter((t) => r.value >= t).length,
      running: false,
    }));
  if (current.weekStart <= to && addDays(current.weekStart, 6) >= from)
    out.push({
      weekStart: current.weekStart,
      points: current.points,
      level: current.level,
      running: true,
    });
  return out.sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}
