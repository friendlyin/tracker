import {
  after,
  classify,
  durationWhere,
  firstFall,
  firstReach,
  heldSince,
  type LevelClock,
  type LevelModel,
  type LevelPoint,
  type LevelSpan,
  levelAt,
  minLevel,
  pointsFrom,
  type Simulation,
  simulate,
} from "../level/engine";
import { scheduleClock, sleepInstant, wakeDate, wakeInstant } from "../schedule";
import { addDays, type LocalDate, localDate } from "../time";
import { GOAL_PREP_MIN, type GoalProgress, goalProgress } from "./goal";
import { type FocusKind, isRestore, type RestoreKind, type SessionKind } from "./schemas";
import type { FocusSettings, SleepQuality } from "./settings";
import type { FocusEntryDto, FocusInputsDto, FocusStateDto, SleepDto } from "./types";

// Focus energy as the level engine's second configuration: 0–100, drained while awake (faster during
// focus sessions), restored by unfocus (faster when more energy is left), capped by the day's ceiling
// from sleep quality. Each day starts fresh at wake time.

const MIN = 60_000;
const HOUR = 60 * MIN;
const FORECAST_H = 12;

export const sleepValue: Record<SleepQuality, number> = { good: 3, ok: 2, bad: 1 };

/** Minutes added afterwards, without a time: applied at once when they are added. */
export interface FocusLump {
  at: number;
  kind: SessionKind;
  minutes: number;
}

/**
 * Rates per hour. Only the first that applies counts: a power nap, deep relaxation, unfocus (each
 * restores, the nap fastest), then a call, deep, moderate, the awake baseline.
 *
 * Added minutes are a lump: the extra drain of the tier beyond the baseline (which already ran for
 * that time), or for the restoring kinds the restore over that many minutes plus the baseline it
 * paused.
 */
export function focusModel(s: FocusSettings, ceiling: number): LevelModel<FocusLump, SessionKind> {
  const perMin = s.restorePerMin;
  const restore = (k: RestoreKind) => {
    const x = k === "unfocus" ? 1 : s.boost[k];
    return {
      base: 60 * perMin * x * s.restoreFloor,
      perLevel: (60 * perMin * x * (1 - s.restoreFloor)) / 100,
    };
  };
  const rates = { nap: restore("nap"), relax: restore("relax"), unfocus: restore("unfocus") };
  return {
    min: 0,
    max: ceiling,
    rate(phase, active) {
      if (active.has("nap")) return rates.nap;
      if (active.has("relax")) return rates.relax;
      if (active.has("unfocus")) return rates.unfocus;
      if (active.has("call")) return -s.drain.call;
      if (active.has("deep")) return -s.drain.deep;
      if (active.has("moderate")) return -s.drain.moderate;
      return phase === "awake" ? -s.drain.baseline : 0;
    },
    apply(level, e) {
      const h = e.minutes / 60;
      // Not focus: only the awake drain, which already ran for that time.
      if (e.kind === "other") return level;
      if (isRestore(e.kind))
        return after(level, rates[e.kind], e.minutes * MIN) + s.drain.baseline * h;
      return level - (s.drain[e.kind] - s.drain.baseline) * h;
    },
  };
}

const sleepOn = (inputs: FocusInputsDto, date: LocalDate): SleepDto | undefined =>
  inputs.sleep.find((s) => s.date === date);

/** When the day woken up on `date` starts: the wake time, or earlier if sleep was set before it. */
function startOf(inputs: FocusInputsDto, date: LocalDate): number {
  const wake = wakeInstant(date, inputs.schedule, inputs.tz);
  const s = sleepOn(inputs, date);
  return s ? Math.min(wake, s.setAt) : wake;
}

export interface FocusDay {
  date: LocalDate;
  start: number;
  sleep: SleepQuality | null;
  /** WHOOP recovery when it sets the start and ceiling. */
  recovery: number | null;
  startLevel: number;
  ceiling: number;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * Math.min(1, Math.max(0, f));

/**
 * The day's start and ceiling from WHOOP recovery: as after bad sleep at or below `recovery.bad`,
 * ok at `recovery.ok`, good from `recovery.good`, and in between interpolated.
 */
export function recoveryStart(
  s: FocusSettings,
  recovery: number,
): { start: number; ceiling: number } {
  const { bad, ok, good } = s.recovery;
  const [from, to, f] =
    recovery <= ok
      ? [s.sleep.bad, s.sleep.ok, (recovery - bad) / (ok - bad)]
      : [s.sleep.ok, s.sleep.good, (recovery - ok) / (good - ok)];
  return {
    start: Math.round(lerp(from.start, to.start, f)),
    ceiling: Math.round(lerp(from.ceiling, to.ceiling, f)),
  };
}

/** The focus day at `now`: the day of the last wake, or today once sleep is set before the wake. */
export function focusDay(inputs: FocusInputsDto, now: number): FocusDay {
  const { schedule, tz, settings } = inputs;
  const today = localDate(now, tz);
  let date = wakeDate(now, schedule, tz);
  if (date !== today && startOf(inputs, today) <= now) date = today;
  return dayOn(inputs, date, settings);
}

function dayOn(inputs: FocusInputsDto, date: LocalDate, settings: FocusSettings): FocusDay {
  const sl = sleepOn(inputs, date);
  const sleep = sl?.quality ?? null;
  // WHOOP recovery sets the day unless the quality was tapped in the app.
  const recovery = sl?.source === "whoop" && sl.recovery !== undefined ? sl.recovery : null;
  const row =
    recovery !== null
      ? recoveryStart(settings, recovery)
      : settings.sleep[sleep ?? settings.defaultSleep];
  return {
    date,
    start: startOf(inputs, date),
    sleep,
    recovery,
    startLevel: row.start,
    ceiling: row.ceiling,
  };
}

/** The schedule's clock, awake from an early day start (sleep set before the wake time). */
function dayClock(inputs: FocusInputsDto, day: FocusDay): LevelClock {
  const base = scheduleClock(inputs.schedule, inputs.tz);
  const wake = wakeInstant(day.date, inputs.schedule, inputs.tz);
  if (day.start >= wake) return base;
  const early = (t: number) => t >= day.start && t < wake;
  return {
    phaseAt: (t) => (early(t) ? "awake" : base.phaseAt(t)),
    nextChange: (t) =>
      early(t)
        ? wake
        : t < day.start
          ? Math.min(day.start, base.nextChange(t))
          : base.nextChange(t),
  };
}

/** Timer sessions run over time; a running one until `openUntil`. */
const spansOf = (entries: readonly FocusEntryDto[], openUntil: number): LevelSpan<SessionKind>[] =>
  entries
    .filter((e) => e.minutes === null)
    .map((e) => ({ from: e.startedAt, to: e.endedAt ?? openUntil, kind: e.kind }));

const lumpsOf = (entries: readonly FocusEntryDto[]): FocusLump[] =>
  entries.flatMap((e) =>
    e.minutes === null ? [] : [{ at: e.startedAt, kind: e.kind, minutes: e.minutes }],
  );

export const isRunning = (e: FocusEntryDto) => e.minutes === null && e.endedAt === null;

function simulateDay(
  inputs: FocusInputsDto,
  day: FocusDay,
  to: number,
  openUntil = to,
): Simulation {
  return simulate(focusModel(inputs.settings, day.ceiling), {
    start: { at: day.start, level: day.startLevel },
    entries: lumpsOf(inputs.entries),
    spans: spansOf(inputs.entries, openUntil),
    to,
    clock: dayClock(inputs, day),
  });
}

function stateRules(s: FocusSettings) {
  const t = s.thresholds;
  return [
    { state: "urgent", atMost: t.urgent },
    { state: "recommend", atMost: t.recommend },
    { state: "suggest", atMost: t.suggest },
  ] as const;
}

/** The next state change if the current activity continues for up to 12 h. */
function forecast(
  inputs: FocusInputsDto,
  day: FocusDay,
  level: number,
  now: number,
  running: FocusEntryDto | undefined,
): FocusStateDto["next"] {
  const { settings: s } = inputs;
  const ahead = simulate(focusModel(s, day.ceiling), {
    start: { at: now, level },
    entries: [],
    spans: running ? [{ from: now, to: now + FORECAST_H * HOUR, kind: running.kind }] : [],
    to: now + FORECAST_H * HOUR,
    clock: dayClock(inputs, day),
  });
  const rules = stateRules(s);
  if (running && isRestore(running.kind)) {
    // Rising: past the lowest threshold still at or above the level, into the state above it.
    const k = rules.findIndex((r) => level <= r.atMost);
    const r = rules[k];
    if (!r) return null;
    const at = firstReach(ahead.points, r.atMost + 1e-6, now);
    return at === null
      ? null
      : { state: rules[k + 1]?.state ?? "ok", level: r.atMost, reachedAt: at };
  }
  // Falling: the highest threshold below the level.
  for (const r of [...rules].reverse()) {
    if (level > r.atMost) {
      const at = firstFall(ahead.points, r.atMost, now);
      return at === null ? null : { state: r.state, level: r.atMost, reachedAt: at };
    }
  }
  return null;
}

/**
 * When energy falls to `level` if the current activity continues (within 12 h): the time it got
 * there if it is at or below it now; null if it doesn't.
 */
export function fallTime(inputs: FocusInputsDto, now: number, level: number): number | null {
  const day = focusDay(inputs, now);
  const sim = simulateDay(inputs, day, now);
  if (sim.level <= level + 1e-6) return heldSince(sim.points, { atMost: level });
  const running = inputs.entries.find((e) => isRunning(e) && e.startedAt <= now);
  const ahead = simulate(focusModel(inputs.settings, day.ceiling), {
    start: { at: now, level: sim.level },
    entries: [],
    spans: running ? [{ from: now, to: now + FORECAST_H * HOUR, kind: running.kind }] : [],
    to: now + FORECAST_H * HOUR,
    clock: dayClock(inputs, day),
  });
  return firstFall(ahead.points, level, now);
}

const minutesIn = (e: FocusEntryDto, from: number, to: number) =>
  e.minutes ?? Math.max(0, Math.min(e.endedAt ?? to, to) - Math.max(e.startedAt, from)) / MIN;

export function focusState(inputs: FocusInputsDto, now: number): FocusStateDto {
  const day = focusDay(inputs, now);
  const sim = simulateDay(inputs, day, now);
  const running = inputs.entries
    .filter((e) => isRunning(e) && e.startedAt <= now)
    .sort((a, b) => b.startedAt - a.startedAt)[0];
  const mine = inputs.entries.filter((e) => e.startedAt >= day.start && e.startedAt <= now);
  const sum = (k: FocusKind) =>
    Math.round(
      mine.filter((e) => e.kind === k).reduce((n, e) => n + minutesIn(e, day.start, now), 0),
    );

  return {
    date: day.date,
    dayStartedAt: day.start,
    energy: Math.round(sim.level),
    ceiling: day.ceiling,
    sleep: day.sleep,
    recovery: day.recovery,
    state: classify(sim.points, stateRules(inputs.settings)),
    running: running
      ? {
          id: running.id,
          kind: running.kind,
          tag: running.tag,
          startedAt: running.startedAt,
          targetMin: running.targetMin,
          habitId: running.habitId,
        }
      : null,
    next: forecast(inputs, day, sim.level, now, running),
    deepMin: sum("deep"),
    deepSessions: mine.filter((e) => e.kind === "deep").length,
    moderateMin: sum("moderate"),
    unfocusMin: sum("unfocus"),
    callMin: sum("call"),
    relaxMin: sum("relax"),
    napMin: sum("nap"),
    week: weekGoal(inputs, now),
    points: pointsFrom(sim.points, day.start),
  };
}

/** A deep session's length so far (a running timer counts up to `now`). */
const lengthAt = (e: FocusEntryDto, now: number) =>
  e.minutes ?? Math.max(0, (e.endedAt ?? now) - e.startedAt) / MIN;

/**
 * This week's deep focus goal: the closed part (`inputs.week`, from the rollups up to yesterday)
 * plus today's deep sessions, a running one counted live.
 */
function weekGoal(inputs: FocusInputsDto, now: number): FocusStateDto["week"] {
  const goal = inputs.settings.goal;
  const today = localDate(now, inputs.tz);
  const lengths = inputs.entries
    .filter((e) => e.kind === "deep" && e.localDate === today && e.startedAt <= now)
    .map((e) => lengthAt(e, now));
  const t = goalProgress(lengths);
  const before: GoalProgress = inputs.week?.before ?? { sessions: 0, minutes: 0 };
  return {
    goal,
    sessions: before.sessions + t.sessions,
    minutes: before.minutes + t.minutes,
  };
}

/** Minutes left in a running deep session's preparation (0 once past it or for other kinds). */
export function prepLeft(running: FocusStateDto["running"], now: number): number {
  if (running?.kind !== "deep") return 0;
  return Math.max(0, GOAL_PREP_MIN - (now - running.startedAt) / MIN);
}

/** The level just before and just after the step at `t` (the same when there is none). */
function stepAt(points: readonly LevelPoint[], t: number): [number, number] {
  const at = points.filter((p) => p.t === t);
  const first = at[0];
  const last = at[at.length - 1];
  if (!first || !last) return [levelAt(points, t), levelAt(points, t)];
  return [first.level, last.level];
}

/**
 * How much each of the current day's entries moved energy: the total change while it ran, including
 * the normal awake drain, so it matches the bar. A timer: the level at its end (or `now`) minus the
 * level at its start. Added minutes apply at once as the drain beyond the baseline (or the restore
 * plus the paused baseline), so the baseline for that time is added back to give the same total.
 */
export function entryEffects(inputs: FocusInputsDto, now: number): Map<string, number> {
  const day = focusDay(inputs, now);
  const { points } = simulateDay(inputs, day, now);
  const baseline = inputs.settings.drain.baseline;
  const effects = new Map<string, number>();
  for (const e of inputs.entries) {
    if (e.startedAt < day.start || e.startedAt > now) continue;
    if (e.minutes === null) {
      const end = Math.min(e.endedAt ?? now, now);
      effects.set(e.id, levelAt(points, end) - levelAt(points, e.startedAt));
    } else {
      const [before, after] = stepAt(points, e.startedAt);
      const step = after - before;
      // Capped at the ceiling: the step is what the bar shows, as for a timer that reaches it.
      const capped = isRestore(e.kind) && after >= day.ceiling - 1e-9;
      effects.set(e.id, capped ? step : step - (baseline * e.minutes) / 60);
    }
  }
  return effects;
}

export interface FocusDayStats {
  minEnergy: number;
  /** Minutes at or below each threshold. */
  lowMin: { suggest: number; recommend: number; urgent: number };
}

/**
 * A closed day: from its start to the sleep time (or the end of a later session), and never past
 * the next day's start. Inputs must cover `date` and the day after.
 */
export function focusDayStats(inputs: FocusInputsDto, date: LocalDate): FocusDayStats {
  const { settings: s, schedule, tz } = inputs;
  const day = dayOn(inputs, date, s);
  const next = startOf(inputs, addDays(date, 1));
  const lastEnd = Math.max(
    0,
    ...inputs.entries
      .filter((e) => e.startedAt >= day.start && e.startedAt < next)
      .map((e) => e.endedAt ?? e.startedAt),
  );
  const end = Math.min(next, Math.max(sleepInstant(date, schedule, tz), lastEnd));
  const { points } = simulateDay(inputs, day, end);
  const low = (atMost: number) =>
    Math.round(durationWhere(points, day.start, end, { atMost }) / MIN);
  return {
    minEnergy: Math.round(minLevel(points, day.start, end)),
    lowMin: {
      suggest: low(s.thresholds.suggest),
      recommend: low(s.thresholds.recommend),
      urgent: low(s.thresholds.urgent),
    },
  };
}
