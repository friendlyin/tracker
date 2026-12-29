import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FocusInputsDto } from "../../../shared/focus/types";
import type { CreateHabitInput, UpdateHabitInput } from "../../../shared/habits/schemas";
import type { HabitDto, HabitEntryDto, HabitsDayDto } from "../../../shared/habits/types";
import { uuidv7 } from "../../../shared/id";
import { zonedInstant } from "../../../shared/schedule";
import { isoInZone } from "../../../shared/time";
import { api, deviceTimeZone, queueWrite } from "../../lib/api";
import { fkeys, newEntry, stopAll } from "../focus/api";

// Habits and today's progress. Writes are optimistic and queued in the outbox. A time habit's progress
// is a focus session, so those writes also update the cached focus day (energy, the running timer).

const MIN = 60_000;
const iso = (t: number) => isoInZone(t, deviceTimeZone());

export const hkeys = {
  all: ["habits"] as const,
  /** Today, or a past day (`date`). */
  day: (date?: string | null) =>
    date ? (["habits", "day", date] as const) : (["habits", "day"] as const),
};

export const habitsDayQuery = (date?: string | null) =>
  queryOptions({
    queryKey: hkeys.day(date),
    queryFn: () => api<HabitsDayDto>(date ? `/habits/day?date=${date}` : "/habits/day"),
    staleTime: 0,
  });
export const useHabitsDay = (date?: string | null) => useQuery(habitsDayQuery(date));

/** Noon on a past day: when a habit logged for that day counts. */
export const noonOf = (date: string) => zonedInstant(date, "12:00", deviceTimeZone());

/** Habit names by id, for labelling focus sessions. */
export function useHabitNames(): Map<string, string> {
  const { data } = useHabitsDay();
  return new Map((data?.habits ?? []).map((h) => [h.id, h.name]));
}

type Patch = {
  habits?: (d: HabitsDayDto) => HabitsDayDto;
  focus?: (d: FocusInputsDto) => FocusInputsDto;
};

/**
 * Optimistic write on the cached habits day (today, or the past day `v.date`) and, for today, the
 * focus day; queued in the outbox.
 */
function useHabitsWrite<V extends object>(
  request: (v: V) => Promise<void>,
  patch: (v: V) => Patch,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: request,
    onMutate: async (v) => {
      const date = (v as { date?: string | null }).date;
      const key = hkeys.day(date);
      await Promise.all([
        qc.cancelQueries({ queryKey: key, exact: true }),
        qc.cancelQueries({ queryKey: fkeys.day }),
      ]);
      const prev = {
        key,
        habits: qc.getQueryData<HabitsDayDto>(key),
        focus: qc.getQueryData<FocusInputsDto>(fkeys.day),
      };
      const p = patch(v);
      if (prev.habits && p.habits) qc.setQueryData(key, p.habits(prev.habits));
      // A past day's minutes have no place in today's focus timeline; the refetch brings them.
      if (prev.focus && p.focus && !date) qc.setQueryData(fkeys.day, p.focus(prev.focus));
      return prev;
    },
    onError: (_e, _v, prev) => {
      if (prev?.habits) qc.setQueryData(prev.key, prev.habits);
      if (prev?.focus) qc.setQueryData(fkeys.day, prev.focus);
    },
  });
}

/** Stops running timers in the habit entries, like the server (under a minute is dropped). */
const stopEntries = (entries: HabitEntryDto[], at: number) =>
  entries
    .filter((e) => !(e.session && e.amount === null && e.endedAt === null && at - e.at < MIN))
    .map((e) => (e.session && e.amount === null && e.endedAt === null ? { ...e, endedAt: at } : e));

export const runningEntry = (d: HabitsDayDto | undefined) =>
  d?.entries.find((e) => e.session && e.amount === null && e.endedAt === null);

export function useLogHabit() {
  const m = useHabitsWrite(
    (v: { id: string; habit: HabitDto; amount: number; at: number; date?: string | null }) =>
      queueWrite("/habits/entries", {
        body: { id: v.id, habitId: v.habit.id, amount: v.amount, time: iso(v.at) },
      }),
    (v) => {
      const time = v.habit.kind === "time";
      const e: HabitEntryDto = {
        id: v.id,
        habitId: v.habit.id,
        at: v.at,
        endedAt: null,
        amount: v.amount,
        session: time,
        targetMin: null,
        source: "app",
      };
      return {
        habits: (d) => ({ ...d, entries: [...d.entries, e] }),
        focus: time
          ? (d) => ({
              ...d,
              entries: [
                ...d.entries,
                newEntry(d, {
                  id: v.id,
                  kind: v.habit.focus ?? "other",
                  at: v.at,
                  minutes: v.amount,
                  habitId: v.habit.id,
                }),
              ],
            })
          : undefined,
      };
    },
  );
  /**
   * A check logs 1; count and amount habits `amount`; time habits `amount` minutes. `date` logs for
   * a past day (at noon).
   */
  return (habit: HabitDto, amount = 1, date?: string | null) => {
    const id = uuidv7();
    const at = date ? noonOf(date) : Date.now();
    m.mutate({ id, habit, amount: habit.kind === "check" ? 1 : amount, at, date });
    return id;
  };
}

export function useDeleteHabitEntry() {
  const m = useHabitsWrite(
    (v: { id: string; date?: string | null }) =>
      queueWrite(`/habits/entries/${v.id}`, { method: "DELETE" }),
    ({ id }) => ({
      habits: (d) => ({ ...d, entries: d.entries.filter((e) => e.id !== id) }),
      focus: (d) => ({ ...d, entries: d.entries.filter((e) => e.id !== id) }),
    }),
  );
  return (id: string, date?: string | null) => m.mutate({ id, date });
}

/** Starts a time habit's countdown; it is the one running timer (a focus timer stops). */
export function useStartHabit() {
  const m = useHabitsWrite(
    (v: { id: string; habit: HabitDto; minutes: number; at: number }) =>
      queueWrite("/habits/start", {
        body: { id: v.id, habitId: v.habit.id, minutes: v.minutes, time: iso(v.at) },
      }),
    (v) => ({
      habits: (d) => ({
        ...d,
        entries: [
          ...stopEntries(d.entries, v.at),
          {
            id: v.id,
            habitId: v.habit.id,
            at: v.at,
            endedAt: null,
            amount: null,
            session: true,
            targetMin: v.minutes,
            source: "app",
          },
        ],
      }),
      focus: (d) => ({
        ...d,
        entries: [
          ...stopAll(d.entries, v.at),
          newEntry(d, {
            id: v.id,
            kind: v.habit.focus ?? "other",
            at: v.at,
            minutes: null,
            targetMin: v.minutes,
            habitId: v.habit.id,
          }),
        ],
      }),
    }),
  );
  return (habit: HabitDto, minutes: number) => {
    const id = uuidv7();
    m.mutate({ id, habit, minutes, at: Date.now() });
    return id;
  };
}

/** Stops the running timer by id (a habit's or a focus one). */
export function useStopTimer() {
  const m = useHabitsWrite(
    (v: { id: string; at: number }) =>
      queueWrite("/focus/stop", { body: { time: iso(v.at), id: v.id } }),
    (v) => ({
      habits: (d) => ({ ...d, entries: stopEntries(d.entries, v.at) }),
      // One timer runs at a time.
      focus: (d) => ({ ...d, entries: stopAll(d.entries, v.at) }),
    }),
  );
  return (id: string) => m.mutate({ id, at: Date.now() });
}

const sortHabits = (hs: HabitDto[]) => [...hs].sort((a, b) => a.position - b.position);

export function useCreateHabit() {
  const m = useHabitsWrite(
    (v: CreateHabitInput) => queueWrite("/habits", { body: v }),
    (v) => ({
      habits: (d) => ({
        ...d,
        habits: [
          ...d.habits,
          {
            ...v,
            position: Math.max(-1, ...d.habits.map((h) => h.position)) + 1,
            createdAt: Date.now(),
          },
        ],
      }),
    }),
  );
  return (v: Omit<CreateHabitInput, "id">, id: string) => m.mutate({ ...v, id });
}

export function useUpdateHabit() {
  const m = useHabitsWrite(
    (v: { id: string; patch: UpdateHabitInput }) =>
      queueWrite(`/habits/${v.id}`, { method: "PATCH", body: v.patch }),
    (v) => ({
      habits: (d) => ({
        ...d,
        habits: sortHabits(d.habits.map((h) => (h.id === v.id ? { ...h, ...v.patch } : h))),
      }),
    }),
  );
  return (id: string, patch: UpdateHabitInput) => m.mutate({ id, patch });
}

export function useArchiveHabit() {
  const m = useHabitsWrite(
    (v: { id: string }) => queueWrite(`/habits/${v.id}`, { method: "DELETE" }),
    ({ id }) => ({ habits: (d) => ({ ...d, habits: d.habits.filter((h) => h.id !== id) }) }),
  );
  return (id: string) => m.mutate({ id });
}
