import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { goal, minutesLeft, type Place } from "../../../shared/habits/logic";
import type { HabitDto, HabitEntryDto, HabitsDayDto } from "../../../shared/habits/types";
import { localDate } from "../../../shared/time";
import { useVariant } from "../../dev/variants";
import {
  useDeleteHabitEntry,
  useLogHabit,
  useStartHabit,
  useStopTimer,
} from "../../features/habits/api";
import { DayPicker } from "../../features/habits/DayPicker";
import { HabitGlyph, hcStyle } from "../../features/habits/look";
import {
  type HabitRowState,
  needText,
  progressText,
  useHabitsToday,
  weekText,
} from "../../features/habits/today";
import { TimerClock } from "../../features/timer/Countdown";
import { primeAudio } from "../../features/timer/signal";
import { deviceTimeZone } from "../../lib/api";
import { fmtDuration, fmtTime } from "../../lib/format";
import { Button } from "../../ui/Button";
import { cx } from "../../ui/cx";
import {
  ChartIcon,
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  PlayIcon,
  PlusIcon,
  SlidersIcon,
  StopIcon,
} from "../../ui/icons";
import { IconLink, Screen } from "../../ui/Screen";
import { Sheet } from "../../ui/Sheet";
import { Stepper } from "../../ui/Stepper";

export const Route = createFileRoute("/habits/")({ component: HabitsScreen });

// The day's habits in three groups: what that day needs (planned on it, or a weekly goal that can't
// wait), weekly goals still open that the day can move, and what is done. Habits with nothing to do
// that day stay folded under "Not today". Each habit carries its color (--hc) and icon.
// Variants: `habits.list` (rows with icon, cards, color stripes) and `habits.week` (how a weekly
// goal shows: what it still needs, or a segmented bar).

const MIN = 60_000;

interface Ctx {
  d: HabitsDayDto;
  /** A past day (null: today). */
  date: string | null;
  running: HabitEntryDto | undefined;
  open: (habitId: string) => void;
}

/** Share of the target done: the week's for weekly goals, else the day's (0 for a check). */
function share(r: HabitRowState) {
  if (r.done) return 1;
  if (r.week) return r.week.target > 0 ? Math.min(1, r.week.done / r.week.target) : 0;
  if (r.habit.kind === "check") return 0;
  return Math.min(1, r.amount / goal(r.habit));
}

/** What a weekly total still needs, for the amount sheet's default. */
const weekLeft = (r: HabitRowState) =>
  r.week && r.habit.weekMeasure === "total" ? r.week.need : null;

/** A time habit's countdown: what is left of the day's target, or of a weekly total. */
function timerMin(r: HabitRowState) {
  const weekSoFar = r.week && r.habit.weekMeasure === "total" ? r.week.done - r.amount : 0;
  return minutesLeft(r.habit, r.amount, weekSoFar);
}

/** The one-tap action of a habit: check/undo, +1, start/stop its timer, or open the amount sheet. */
function usePrimary(r: HabitRowState, c: Ctx) {
  const log = useLogHabit();
  const del = useDeleteHabitEntry();
  const start = useStartHabit();
  const stop = useStopTimer();
  const h = r.habit;
  const mine = c.running?.habitId === h.id ? c.running : undefined;
  if (h.kind === "check") {
    const logged = c.d.entries.filter((e) => e.habitId === h.id);
    return {
      kind: "check" as const,
      on: logged.length > 0,
      label: logged.length > 0 ? `Undo ${h.name}` : `Done: ${h.name}`,
      run: () => {
        if (logged.length === 0) return log(h, 1, c.date);
        for (const e of logged) del(e.id, c.date);
      },
    };
  }
  if (h.kind === "count")
    return {
      kind: "count" as const,
      on: false,
      label: `+1 ${h.name}`,
      run: () => log(h, 1, c.date),
    };
  // A past day takes minutes, not a timer.
  if (h.kind === "time" && !c.date)
    return {
      kind: "timer" as const,
      on: !!mine,
      label: mine ? `Stop ${h.name}` : `Start ${h.name}`,
      run: () => {
        if (mine) return stop(mine.id);
        primeAudio();
        start(h, timerMin(r));
      },
    };
  return { kind: "add" as const, on: false, label: `Add: ${h.name}`, run: () => c.open(h.id) };
}

/** Under the name: the day's progress, and a weekly goal as text or a bar (`habits.week`). */
function Status({ r, onColor }: { r: HabitRowState; onColor?: boolean }) {
  const style = useVariant("habits.week", { need: "need", bar: "bar" } as const);
  const h = r.habit;
  const day = h.weekMeasure === "total" || r.done ? "" : progressText(h, r.amount);
  const text = cx("num truncate text-[13px]", onColor ? "opacity-80" : "text-ink-2");
  if (!r.week) return day ? <div className={text}>{day}</div> : null;
  if (style === "need") {
    const parts = [r.amount > 0 ? day : "", needText(h, r.week)].filter(Boolean);
    return <div className={text}>{parts.join(" · ")}</div>;
  }
  const w = r.week;
  const segments = h.weekMeasure === "days" ? w.target : 0;
  const on = onColor ? "bg-on-ink" : "bg-(--hc)";
  const off = onColor ? "bg-on-ink/30" : "bg-line";
  return (
    <div className="mt-1 flex items-center gap-2">
      {segments > 0 ? (
        <div className="flex w-20 shrink-0 gap-0.5" aria-hidden>
          {Array.from({ length: segments }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one segment per day of the goal
            <span key={i} className={cx("h-1.5 flex-1", i < w.done ? on : off)} />
          ))}
        </div>
      ) : (
        <div className={cx("h-1.5 w-20 shrink-0", off)} aria-hidden>
          <div className={cx("h-full", on)} style={{ width: `${share(r) * 100}%` }} />
        </div>
      )}
      <span className={text}>{weekText(h, w)}</span>
    </div>
  );
}

const actionClass =
  "grid size-11 shrink-0 place-items-center rounded-md text-[15px] font-semibold active:opacity-60";

/** The action button at the end of a row; a time habit today also gets + minutes. */
function Action({ r, c }: { r: HabitRowState; c: Ctx }) {
  const p = usePrimary(r, c);
  const h = r.habit;
  const main = (
    <button
      type="button"
      aria-label={p.label}
      aria-pressed={p.kind === "check" ? p.on : undefined}
      onClick={p.run}
      className={cx(actionClass, p.on ? "bg-(--hc) text-on-ink" : "bg-surface")}
    >
      {p.kind === "check" ? (
        <CheckIcon className="size-5" />
      ) : p.kind === "count" ? (
        "+1"
      ) : p.kind === "timer" ? (
        p.on ? (
          <StopIcon className="size-5" />
        ) : (
          <PlayIcon className="size-5" />
        )
      ) : (
        <PlusIcon className="size-5" />
      )}
    </button>
  );
  if (p.kind !== "timer") return main;
  return (
    <div className="flex gap-1.5">
      <button
        type="button"
        aria-label={`Add minutes: ${h.name}`}
        onClick={() => c.open(h.id)}
        className={cx(actionClass, "bg-surface")}
      >
        <PlusIcon className="size-5" />
      </button>
      {main}
    </div>
  );
}

const quiet = (r: HabitRowState) => r.place === "done" || r.place === "rest";

/** `rows`: the habit's icon in its color (solid once done), name and status, action at the end. */
function IconRow({ r, c }: { r: HabitRowState; c: Ctx }) {
  const h = r.habit;
  return (
    <div style={hcStyle(h)} className="flex min-h-16 items-center gap-3 py-1.5">
      <button
        type="button"
        onClick={() => c.open(h.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-60"
      >
        <span
          className={cx(
            "grid size-11 shrink-0 place-items-center rounded-md",
            r.done ? "bg-(--hc) text-on-ink" : "bg-(--hc)/15 text-(--hc)",
          )}
        >
          {r.done ? <CheckIcon className="size-6" /> : <HabitGlyph h={h} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate text-[17px]", quiet(r) && "text-ink-2")}>
            {h.name}
          </span>
          <Status r={r} />
        </span>
      </button>
      <Action r={r} c={c} />
    </div>
  );
}

/** `cards`: two columns of tiles in the habit's color; a tap checks a check habit, else opens it. */
function Card({ r, c }: { r: HabitRowState; c: Ctx }) {
  const p = usePrimary(r, c);
  const h = r.habit;
  const check = p.kind === "check";
  const running = p.kind === "timer" && p.on;
  return (
    <button
      type="button"
      style={hcStyle(h)}
      aria-label={check ? p.label : h.name}
      aria-pressed={check ? p.on : undefined}
      onClick={check ? p.run : () => c.open(h.id)}
      className={cx(
        "relative flex h-28 flex-col justify-between overflow-hidden rounded-md p-3 text-left active:opacity-70",
        r.done ? "bg-(--hc) text-on-ink" : "bg-(--hc)/12",
        running && "ring-2 ring-(--hc) ring-inset",
      )}
    >
      <span className={cx("flex items-start justify-between", !r.done && "text-(--hc)")}>
        {r.done ? <CheckIcon className="size-6" /> : <HabitGlyph h={h} />}
        {running && <StopIcon className="size-4" />}
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 text-[15px] leading-tight font-medium">{h.name}</span>
        <Status r={r} onColor={r.done} />
      </span>
      {!r.done && share(r) > 0 && (
        <span
          className="absolute bottom-0 left-0 h-1 bg-(--hc)"
          style={{ width: `${share(r) * 100}%` }}
        />
      )}
    </button>
  );
}

/** `stripe`: a color stripe and a fill behind the row as far as it got; action at the end. */
function StripeRow({ r, c }: { r: HabitRowState; c: Ctx }) {
  const h = r.habit;
  return (
    <div
      style={hcStyle(h)}
      className="relative -mx-4 flex min-h-16 items-center gap-3 overflow-hidden border-b border-line py-2 pr-4 pl-5"
    >
      <span
        className="absolute inset-y-0 left-0 bg-(--hc)/12"
        style={{ width: `${share(r) * 100}%` }}
        aria-hidden
      />
      <span className="absolute inset-y-0 left-0 w-1 bg-(--hc)" aria-hidden />
      <button
        type="button"
        onClick={() => c.open(h.id)}
        className="relative min-w-0 flex-1 text-left active:opacity-60"
      >
        <span className={cx("block truncate text-[17px]", quiet(r) && "text-ink-2")}>{h.name}</span>
        <Status r={r} />
      </button>
      <div className="relative">
        <Action r={r} c={c} />
      </div>
    </div>
  );
}

function Rows({ rows, c }: { rows: HabitRowState[]; c: Ctx }) {
  return rows.map((r) => <IconRow key={r.habit.id} r={r} c={c} />);
}

function Cards({ rows, c }: { rows: HabitRowState[]; c: Ctx }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {rows.map((r) => (
        <Card key={r.habit.id} r={r} c={c} />
      ))}
    </div>
  );
}

function Stripes({ rows, c }: { rows: HabitRowState[]; c: Ctx }) {
  return rows.map((r) => <StripeRow key={r.habit.id} r={r} c={c} />);
}

const entryLabel = (e: HabitEntryDto) => {
  if (e.session && e.amount === null)
    return `${fmtTime(e.at)}–${e.endedAt === null ? "" : fmtTime(e.endedAt)}`;
  return fmtTime(e.at);
};

const entryAmount = (e: HabitEntryDto, h: HabitDto) => {
  if (h.kind === "check") return "";
  if (h.kind === "time")
    return fmtDuration(e.amount !== null ? e.amount * MIN : (e.endedAt ?? Date.now()) - e.at);
  return `+${e.amount ?? 0}${h.unit ? ` ${h.unit}` : ""}`;
};

/** Add an amount or minutes, start a time habit's timer, and see or delete the day's entries. */
function HabitSheet({ r, c, onClose }: { r: HabitRowState; c: Ctx; onClose: () => void }) {
  const h = r.habit;
  const p = usePrimary(r, c);
  const log = useLogHabit();
  const del = useDeleteHabitEntry();
  const left = weekLeft(r) ?? Math.max(0, goal(h) - r.amount);
  const [amount, setAmount] = useState<number | null>(
    h.kind === "time" ? Math.max(1, Math.ceil(left)) : left > 0 ? Math.ceil(left) : 1,
  );
  const entries = c.d.entries.filter((e) => e.habitId === h.id).sort((a, b) => b.at - a.at);
  return (
    <div style={hcStyle(h)}>
      <div className="flex items-center gap-3">
        <span className="text-(--hc)">
          <HabitGlyph h={h} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{h.name}</span>
        <span className="num text-[15px] text-ink-2">
          {r.week ? weekText(h, r.week) : progressText(h, r.amount)}
        </span>
      </div>
      {p.kind === "timer" && (
        <button
          type="button"
          onClick={() => {
            p.run();
            onClose();
          }}
          className={cx(
            "mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-md text-[17px] font-semibold active:opacity-70",
            p.on ? "bg-surface" : "bg-ink text-on-ink",
          )}
        >
          {p.on ? <StopIcon className="size-5" /> : <PlayIcon className="size-5" />}
          {p.on ? "Stop" : `${timerMin(r)} min`}
        </button>
      )}
      {p.kind === "check" && !p.on && (
        <Button
          className="mt-4"
          onClick={() => {
            p.run();
            onClose();
          }}
        >
          Done
        </Button>
      )}
      {h.kind !== "check" && (
        <>
          <div className="mt-4">
            <Stepper
              label={h.kind === "time" ? "Minutes" : "Amount"}
              value={amount}
              onChange={setAmount}
              step={h.kind === "time" ? 5 : 1}
              min={h.kind === "time" ? 1 : 0}
              max={h.kind === "time" ? 1440 : 100_000}
              decimal={h.kind === "amount"}
              unit={h.kind === "time" ? "min" : (h.unit ?? undefined)}
            />
          </div>
          <Button
            className="mt-3"
            variant={p.kind === "timer" ? "quiet" : "primary"}
            disabled={!amount}
            onClick={() => {
              if (amount) log(h, amount, c.date);
              onClose();
            }}
          >
            Add
          </Button>
        </>
      )}
      {entries.length > 0 && (
        <div className="mt-4 mb-2">
          {entries.map((e) => (
            <div key={e.id} className="flex min-h-12 items-center gap-3 border-b border-line">
              <span className="num flex-1 text-[15px] text-ink-2">{entryLabel(e)}</span>
              <span className="num text-[15px]">{entryAmount(e, h)}</span>
              <button
                type="button"
                aria-label="Delete"
                onClick={() => del(e.id, c.date)}
                className="-mr-2 grid size-11 place-items-center text-ink-3 active:opacity-60"
              >
                <CloseIcon className="size-5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RunningTimer({ running, habit }: { running: HabitEntryDto; habit: HabitDto | undefined }) {
  const stop = useStopTimer();
  return (
    <div className="flex items-center gap-3 pb-3">
      <div className="flex-1">
        <div className="text-[13px] text-ink-2">{habit?.name}</div>
        <TimerClock
          id={running.id}
          startedAt={running.at}
          targetMin={running.targetMin}
          className="text-[28px] leading-none font-semibold"
        />
      </div>
      <button
        type="button"
        onClick={() => stop(running.id)}
        className="flex h-14 items-center gap-2 rounded-md bg-ink px-6 text-[17px] font-semibold text-on-ink active:opacity-70"
      >
        <StopIcon className="size-5" />
        Stop
      </button>
    </div>
  );
}

const GROUPS: { place: Exclude<Place, "rest">; label: string | null }[] = [
  { place: "today", label: null },
  { place: "week", label: "This week" },
  { place: "done", label: "Done" },
];

const groupLabel = "mt-6 mb-1 text-[13px] font-medium text-ink-3";

function HabitsScreen() {
  const [date, setDate] = useState<string | null>(null);
  const today = useHabitsToday(date);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const List = useVariant("habits.list", { rows: Rows, cards: Cards, stripe: Stripes });
  const tz = deviceTimeZone();
  const since = today?.d.habits
    .map((h) => localDate(h.createdAt, tz))
    .sort()
    .at(0);
  const rows = today?.rows ?? [];
  const rest = rows.filter((r) => r.place === "rest");
  const openRow = rows.find((r) => r.habit.id === open);
  const running = today?.running;
  const c: Ctx | null = today ? { d: today.d, date, running, open: setOpen } : null;

  return (
    <Screen
      tone="habits"
      back="/"
      title="Habits"
      right={
        <div className="-mr-1 flex">
          <IconLink to="/habits/stats" label="Habit stats">
            <ChartIcon />
          </IconLink>
          <IconLink to="/habits/settings" label="Habit settings">
            <SlidersIcon />
          </IconLink>
        </div>
      }
      footer={
        running &&
        !date && (
          <RunningTimer
            running={running}
            habit={today?.d.habits.find((h) => h.id === running.habitId)}
          />
        )
      }
    >
      {today && c && (
        <>
          <div className="mt-1">
            <DayPicker
              date={date}
              onChange={(d) => {
                setDate(d);
                setMore(false);
              }}
              min={since ?? today.d.date}
            />
          </div>
          {GROUPS.map(({ place, label }) => {
            const group = rows.filter((r) => r.place === place);
            if (group.length === 0) return null;
            return (
              <section key={place}>
                <div className={label ? groupLabel : "mt-3"}>{label}</div>
                <List rows={group} c={c} />
              </section>
            );
          })}
          {rest.length > 0 && (
            <section>
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((v) => !v)}
                className={cx(groupLabel, "flex h-11 items-center gap-1 active:opacity-60")}
              >
                Not today · {rest.length}
                <ChevronIcon className={cx("size-4", more ? "-rotate-90" : "rotate-90")} />
              </button>
              {more && <List rows={rest} c={c} />}
            </section>
          )}
        </>
      )}
      <Sheet open={openRow !== undefined} onClose={() => setOpen(null)}>
        {openRow && c && (
          <HabitSheet key={openRow.habit.id} r={openRow} c={c} onClose={() => setOpen(null)} />
        )}
      </Sheet>
    </Screen>
  );
}
