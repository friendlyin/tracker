import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { NUTRIENT_METRICS } from "../../shared/nutrition/metrics";
import {
  eachNutrient,
  NUTRIENT_KEYS,
  type NutrientKey,
  type OptionalKey,
  roundNutrient,
} from "../../shared/nutrition/nutrients";
import type {
  DayTypeChoice,
  LogMealInput,
  MealData,
  UpdateMealInput,
} from "../../shared/nutrition/schemas";
import {
  applyNutritionSettingsPatch,
  type DayType,
  type NutritionSettings,
  type NutritionSettingsPatch,
  nutritionSettingsKey,
  parseNutritionSettings,
  targetsFor,
} from "../../shared/nutrition/settings";
import { dayStatus, resolveDayType } from "../../shared/nutrition/summary";
import type {
  MealDto,
  NutritionDayDto,
  NutritionDayStatusDto,
  NutritionDaySummaryDto,
  NutritionHistoryDayDto,
} from "../../shared/nutrition/types";
import { addDays, localDate } from "../../shared/time";
import type { Db } from "../db";
import { dayType, type EntryRow, entry, metricDaily, workout } from "../db/schema";
import {
  checkRange,
  deleteEntry,
  getEntry,
  listEntries,
  logEntry,
  parseTime,
  updateEntry,
} from "./entries";
import { NotFoundError } from "./errors";
import { replaceMetrics } from "./metrics";
import { listSupplementEntries } from "./supplements";
import { getSetting, putSetting } from "./users";

// Nutrition domain: meals are entries of the `meal` tracker, supplements (./supplements.ts) of the
// `supplement` tracker, and both add up to the day's totals. Targets depend on the day type, which
// follows workouts unless overridden. API routes and MCP tools are thin wrappers over these functions.

const OPTIONAL_KEYS = NUTRIENT_KEYS.filter(
  (k): k is OptionalKey => k !== "kcal" && k !== "proteinG",
);
/** One value per nutrient a meal may not know. */
const eachOptional = <T>(f: (k: OptionalKey) => T) =>
  Object.fromEntries(OPTIONAL_KEYS.map((k) => [k, f(k)])) as Record<OptionalKey, T>;

function toMealDto(r: EntryRow): MealDto {
  const d = r.data as MealData;
  return {
    id: r.id,
    name: d.name,
    eatenAt: r.occurredAt,
    localDate: r.localDate,
    tz: r.tz,
    kcal: r.value ?? 0,
    proteinG: d.proteinG,
    ...eachOptional((k) => d[k] ?? null),
    items: d.items ?? [],
    note: r.note,
    source: r.source,
  };
}

// ---------- targets ----------

export async function getNutritionTargets(db: Db, userId: string): Promise<NutritionSettings> {
  return parseNutritionSettings(await getSetting(db, userId, nutritionSettingsKey));
}

/** Changing targets updates today's rollup only; past days keep the targets that applied then. */
export async function setNutritionTargets(
  db: Db,
  userId: string,
  tz: string,
  patch: NutritionSettingsPatch,
): Promise<NutritionSettings> {
  const next = applyNutritionSettingsPatch(await getNutritionTargets(db, userId), patch);
  await putSetting(db, userId, nutritionSettingsKey, next);
  await recomputeNutritionTargets(db, userId, localDate(Date.now(), tz));
  return next;
}

// ---------- day type ----------

async function dayTypeOf(db: Db, userId: string, date: string) {
  const [override, workouts] = await Promise.all([
    db.query.dayType.findFirst({
      where: and(eq(dayType.userId, userId), eq(dayType.localDate, date)),
    }),
    db
      .select({ n: sql<number>`count(*)` })
      .from(workout)
      .where(and(eq(workout.userId, userId), eq(workout.localDate, date))),
  ]);
  return resolveDayType(override?.type ?? null, (workouts[0]?.n ?? 0) > 0);
}

export async function setDayType(db: Db, userId: string, date: string, choice: DayTypeChoice) {
  const owned = and(eq(dayType.userId, userId), eq(dayType.localDate, date));
  if (choice === "auto") {
    await db.delete(dayType).where(owned);
  } else {
    const now = Date.now();
    await db
      .insert(dayType)
      .values({ userId, localDate: date, type: choice, updatedAt: now })
      .onConflictDoUpdate({
        target: [dayType.userId, dayType.localDate],
        set: { type: choice, updatedAt: now },
      });
  }
  await recomputeNutritionTargets(db, userId, date);
  return getDayStatus(db, userId, date);
}

/**
 * Writes the targets that apply to `date` into `metric_daily`, only for days with meals (an untracked
 * day has no target to miss) and targets that are on. Called after meal writes, day-type changes, target changes and workout
 * writes (a workout can change the automatic day type).
 */
export async function recomputeNutritionTargets(db: Db, userId: string, date: string) {
  const ids = NUTRIENT_KEYS.map((k) => NUTRIENT_METRICS[k].target.id);
  const [meals] = await db
    .select({ n: sql<number>`count(*)` })
    .from(entry)
    .where(and(eq(entry.userId, userId), eq(entry.tracker, "meal"), eq(entry.localDate, date)));
  if ((meals?.n ?? 0) === 0) return replaceMetrics(db, userId, date, ids, []);
  const [settings, type] = await Promise.all([
    getNutritionTargets(db, userId),
    dayTypeOf(db, userId, date),
  ]);
  const targets = targetsFor(settings, type.type);
  await replaceMetrics(
    db,
    userId,
    date,
    ids,
    NUTRIENT_KEYS.flatMap((k) => {
      const value = targets[k];
      return value === null ? [] : [{ metric: NUTRIENT_METRICS[k].target.id, value }];
    }),
  );
}

// ---------- day summary ----------

async function dayBase(db: Db, userId: string, date: string) {
  const [rows, supplements, settings, type] = await Promise.all([
    listEntries(db, userId, "meal", { from: date, to: date }),
    listSupplementEntries(db, userId, { from: date, to: date }),
    getNutritionTargets(db, userId),
    dayTypeOf(db, userId, date),
  ]);
  const meals = rows.map(toMealDto);
  const status: NutritionDayStatusDto = {
    date,
    dayType: type.type,
    dayTypeSource: type.source,
    ...dayStatus(meals, supplements, targetsFor(settings, type.type)),
  };
  return { status, meals, supplements };
}

/** The 7 days ending on `date`; today is left out while it runs. */
async function averages(db: Db, userId: string, date: string, today: string) {
  const to = date >= today ? addDays(today, -1) : date;
  const rows = await db
    .select({ metric: metricDaily.metric, avg: sql<number>`avg(${metricDaily.value})` })
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.userId, userId),
        inArray(
          metricDaily.metric,
          NUTRIENT_KEYS.map((k) => NUTRIENT_METRICS[k].amount.id),
        ),
        gte(metricDaily.localDate, addDays(to, -6)),
        lte(metricDaily.localDate, to),
      ),
    )
    .groupBy(metricDaily.metric);
  const avg = new Map(rows.map((r) => [r.metric, r.avg]));
  return eachNutrient((k) => {
    const v = avg.get(NUTRIENT_METRICS[k].amount.id);
    return v === undefined ? null : roundNutrient(k, v);
  });
}

export async function getDay(db: Db, userId: string, date: string): Promise<NutritionDayDto> {
  const { status, meals, supplements } = await dayBase(db, userId, date);
  return { ...status, meals, supplements };
}

/** The day with its 7-day averages. `today`: the user's local date. */
export async function getDaySummary(
  db: Db,
  userId: string,
  date: string,
  today: string,
): Promise<NutritionDaySummaryDto> {
  const [day, average7] = await Promise.all([
    getDay(db, userId, date),
    averages(db, userId, date, today),
  ]);
  return { ...day, average7 };
}

export async function getDayStatus(
  db: Db,
  userId: string,
  date: string,
): Promise<NutritionDayStatusDto> {
  return (await dayBase(db, userId, date)).status;
}

/** Daily totals and targets for [from, to] from the rollups; days with nothing logged are left out. */
export async function listNutritionHistory(
  db: Db,
  userId: string,
  from: string,
  to: string,
): Promise<NutritionHistoryDayDto[]> {
  checkRange(from, to);
  const columns = new Map<string, { key: NutrientKey; target: boolean }>();
  for (const key of NUTRIENT_KEYS) {
    columns.set(NUTRIENT_METRICS[key].amount.id, { key, target: false });
    columns.set(NUTRIENT_METRICS[key].target.id, { key, target: true });
  }
  const rows = await db
    .select({ date: metricDaily.localDate, metric: metricDaily.metric, value: metricDaily.value })
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.userId, userId),
        inArray(metricDaily.metric, [...columns.keys()]),
        gte(metricDaily.localDate, from),
        lte(metricDaily.localDate, to),
      ),
    )
    .orderBy(asc(metricDaily.localDate));
  const days = new Map<string, NutritionHistoryDayDto>();
  for (const r of rows) {
    const c = columns.get(r.metric);
    if (!c) continue;
    let d = days.get(r.date);
    if (!d) {
      d = { date: r.date, ...eachNutrient(() => null), targets: eachNutrient(() => null) };
      days.set(r.date, d);
    }
    if (c.target) d.targets[c.key] = r.value;
    else d[c.key] = r.value;
  }
  return [...days.values()];
}

// ---------- meals ----------

export async function logMeal(
  db: Db,
  userId: string,
  tz: string,
  input: LogMealInput,
  source: "app" | "mcp",
): Promise<MealDto> {
  const row = await logEntry(db, userId, tz, "meal", {
    id: input.id,
    occurredAt: parseTime(input.time) ?? Date.now(),
    value: input.kcal,
    note: input.note ?? null,
    data: {
      name: input.name,
      proteinG: input.proteinG,
      ...eachOptional((k) => input[k]),
      items: input.items,
    },
    source,
  });
  await recomputeNutritionTargets(db, userId, row.localDate);
  return toMealDto(row);
}

export async function updateMeal(
  db: Db,
  userId: string,
  tz: string,
  id: string,
  patch: UpdateMealInput,
): Promise<MealDto> {
  const current = await getEntry(db, userId, "meal", id);
  if (!current) throw new NotFoundError("meal");
  const d = current.data as MealData;
  const pick = <T>(next: T | null | undefined, prev: T | undefined) =>
    next === null ? undefined : (next ?? prev);
  const data: MealData = {
    name: patch.name ?? d.name,
    proteinG: patch.proteinG ?? d.proteinG,
    ...eachOptional((k) => pick(patch[k], d[k])),
    items: pick(patch.items, d.items),
  };
  const row = await updateEntry(db, userId, tz, "meal", id, {
    occurredAt: parseTime(patch.time),
    value: patch.kcal,
    note: patch.note,
    data,
  });
  await recomputeNutritionTargets(db, userId, row.localDate);
  if (row.localDate !== current.localDate)
    await recomputeNutritionTargets(db, userId, current.localDate);
  return toMealDto(row);
}

/** Returns the meal's local date, or null when it didn't exist (idempotent). */
export async function deleteMeal(db: Db, userId: string, id: string): Promise<string | null> {
  const row = await deleteEntry(db, userId, "meal", id);
  if (!row) return null;
  await recomputeNutritionTargets(db, userId, row.localDate);
  return row.localDate;
}

export async function listMeals(
  db: Db,
  userId: string,
  range: { from: string; to: string },
): Promise<MealDto[]> {
  checkRange(range.from, range.to);
  return (await listEntries(db, userId, "meal", range)).map(toMealDto);
}

export type { DayType };
