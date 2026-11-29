import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { dayUnit, streaks, type Unit, units, weekUnit } from "../../shared/habits/attainment";
import { isWeekly, type WeekAmounts } from "../../shared/habits/logic";
import { colorOf } from "../../shared/habits/look";
import {
  type HabitColor,
  type HabitIcon,
  habitColors,
  habitIcons,
} from "../../shared/habits/schemas";
import type { HabitDto, HabitStatsDto } from "../../shared/habits/types";
import { METRICS } from "../../shared/metrics/registry";
import { addDays, type LocalDate, localDate, weekRange } from "../../shared/time";
import type { MetricRow } from "../../shared/tracking/trackers";
import type { Db } from "../db";
import { type HabitRow, habit, metricDaily } from "../db/schema";
import { type ClosedDayRollup, type DayUser, finalizeClosedDays, refinalize } from "./levels";
import { replaceMetrics } from "./metrics";

// Habit attainment rollups (`habit.due`, `habit.done`, `habits.attainment`), written once a day is
// over: what was due depends on the habits as they were, so finished days keep their numbers when a
// habit changes later. A weekly habit's unit is written on its Sunday, from the whole week.

export const habitDto = (r: HabitRow): HabitDto => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  target: r.target,
  unit: r.unit,
  focus: r.focus,
  days: r.days,
  period: r.period,
  weekMeasure: r.weekMeasure,
  weekTarget: r.weekTarget,
  color: habitColors.includes(r.color as HabitColor) ? (r.color as HabitColor) : null,
  icon: habitIcons.includes(r.icon as HabitIcon) ? (r.icon as HabitIcon) : null,
  position: r.position,
  createdAt: r.createdAt,
});

/** Progress per day and habit on [from, to] from the amount and minutes rollups. */
export async function amountsBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<WeekAmounts> {
  if (from > to) return {};
  const rows = await db
    .select({ date: metricDaily.localDate, id: metricDaily.dimension, value: metricDaily.value })
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.userId, userId),
        inArray(metricDaily.metric, [METRICS.habitAmount.id, METRICS.habitMinutes.id]),
        gte(metricDaily.localDate, from),
        lte(metricDaily.localDate, to),
      ),
    );
  const out: WeekAmounts = {};
  for (const r of rows) {
    const day = out[r.date] ?? {};
    day[r.id] = (day[r.id] ?? 0) + r.value;
    out[r.date] = day;
  }
  return out;
}

const UNIT_METRICS = [METRICS.habitDue.id, METRICS.habitDone.id, METRICS.habitsAttainment.id];

/** Writes the units of the closed days [from, to]. */
async function writeUnits(db: Db, u: DayUser, from: LocalDate, to: LocalDate) {
  const [rows, amounts] = await Promise.all([
    db.select().from(habit).where(eq(habit.userId, u.id)),
    amountsBetween(db, u.id, weekRange(from).start, to),
  ]);
  const since = new Map(rows.map((r) => [r.id, localDate(r.createdAt, u.tz)]));
  for (let d = from; d <= to; d = addDays(d, 1)) {
    // Habits that existed that day (an archived habit until the day it was archived).
    const live = rows
      .filter((r) => r.archivedAt === null || localDate(r.archivedAt, u.tz) > d)
      .map(habitDto);
    const us = units(live, amounts, d, d, (h) => since.get(h.id) ?? d);
    const metricRows: MetricRow[] = us.flatMap((x) => [
      { metric: METRICS.habitDue.id, dimension: x.habitId, value: 1 },
      { metric: METRICS.habitDone.id, dimension: x.habitId, value: x.done },
    ]);
    if (us.length > 0) {
      const mean = us.reduce((n, x) => n + x.done, 0) / us.length;
      metricRows.push({
        metric: METRICS.habitsAttainment.id,
        dimension: "",
        value: Math.round(mean * 100),
      });
    }
    await replaceMetrics(db, u.id, d, UNIT_METRICS, metricRows);
  }
}

const rollup = (db: Db, u: DayUser): ClosedDayRollup => ({
  key: "habits.finalized",
  trackers: ["habit", "focus"],
  write: (from, to) => writeUnits(db, u, from, to),
});

export const finalizeHabitDays = (db: Db, u: DayUser, now = Date.now()) =>
  finalizeClosedDays(db, u, rollup(db, u), now);

/** After a write dated `date`: rewrites that day and its week's Sunday if already finalised. */
export async function refinalizeHabits(db: Db, u: DayUser, ...dates: LocalDate[]) {
  for (const d of new Set(dates)) {
    await refinalize(db, u, rollup(db, u), d, d);
    const sunday = weekRange(d).end;
    if (sunday !== d) await refinalize(db, u, rollup(db, u), sunday, sunday);
  }
}

/**
 * Attainment per habit over [from, to]: finalised units, plus today's and this week's when already
 * fully done (an open day or week never counts against). Streaks look back a year.
 */
export async function getHabitStats(
  db: Db,
  u: DayUser,
  from: LocalDate,
  to: LocalDate,
  now = Date.now(),
): Promise<HabitStatsDto> {
  await finalizeHabitDays(db, u, now);
  const today = localDate(now, u.tz);
  const back = addDays(today, -365);
  const lookFrom = from < back ? from : back;
  const weekStart = weekRange(today).start;
  const [rows, metrics, amounts] = await Promise.all([
    db.select().from(habit).where(eq(habit.userId, u.id)),
    db
      .select({
        metric: metricDaily.metric,
        date: metricDaily.localDate,
        id: metricDaily.dimension,
        value: metricDaily.value,
      })
      .from(metricDaily)
      .where(
        and(
          eq(metricDaily.userId, u.id),
          inArray(metricDaily.metric, [METRICS.habitDone.id]),
          gte(metricDaily.localDate, lookFrom),
          lte(metricDaily.localDate, to),
        ),
      ),
    amountsBetween(db, u.id, weekStart, today),
  ]);
  const byHabit = new Map<string, Unit[]>();
  const add = (x: Unit) => byHabit.set(x.habitId, [...(byHabit.get(x.habitId) ?? []), x]);
  for (const m of metrics) add({ habitId: m.id, date: m.date, done: m.value });
  // Today and this week, once fully done.
  for (const r of rows.filter((r) => r.archivedAt === null)) {
    const h = habitDto(r);
    const since = localDate(r.createdAt, u.tz);
    const x = isWeekly(h)
      ? weekUnit(h, today, amounts, today, since)
      : dayUnit(h, today, amounts[today]?.[h.id] ?? 0, since);
    if (x && x.done >= 1 && !byHabit.get(h.id)?.some((y) => y.date === x.date)) add(x);
  }
  return {
    from,
    to,
    habits: rows
      .sort((a, b) => a.position - b.position)
      .flatMap((r) => {
        const all = (byHabit.get(r.id) ?? []).sort((a, b) => a.date.localeCompare(b.date));
        const inRange = all.filter((x) => x.date >= from && x.date <= to);
        if (r.archivedAt !== null && inRange.length === 0) return [];
        const done = inRange.reduce((n, x) => n + x.done, 0);
        return [
          {
            id: r.id,
            name: r.name,
            color: colorOf(habitDto(r)),
            icon: habitDto(r).icon,
            period: r.period,
            archived: r.archivedAt !== null,
            due: inRange.length,
            done: Math.round(done * 100) / 100,
            completion: inRange.length ? done / inRange.length : null,
            streak: streaks(all.filter((x) => x.date <= today)),
            units: inRange.map((x) => ({ date: x.date, done: Math.round(x.done * 100) / 100 })),
          },
        ];
      }),
  };
}
