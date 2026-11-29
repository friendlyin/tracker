import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { GOAL_PREP_MIN } from "../../../shared/focus/goal";
import { entryEffects, prepLeft } from "../../../shared/focus/model";
import { type FocusKind, focusKinds, type RestoreKind } from "../../../shared/focus/schemas";
import { SLEEP_LABEL, type SleepQuality, sleepQualities } from "../../../shared/focus/settings";
import type { FocusEntryDto, FocusStateDto, SleepDto } from "../../../shared/focus/types";
import { useVariant } from "../../dev/variants";
import {
  useDeleteFocus,
  useFocusDay,
  useFocusLog,
  useFocusState,
  useSetSleep,
  useStopFocus,
  useUpdateFocus,
} from "../../features/focus/api";
import {
  Elapsed,
  KIND_LABEL,
  Summary,
  sessionLabel,
  Totals,
  WeekGoal,
} from "../../features/focus/Summary";
import { DayTimeline, KindMark, KindTotals } from "../../features/focus/Timeline";
import { useHabitNames } from "../../features/habits/api";
import { TimerClock } from "../../features/timer/Countdown";
import { LengthPicker, useTimerLength } from "../../features/timer/LengthPicker";
import { primeAudio } from "../../features/timer/signal";
import { fmtDuration, fmtTime } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { Button } from "../../ui/Button";
import { Choices } from "../../ui/Choices";
import { cx } from "../../ui/cx";
import { ChartIcon, ChevronIcon, PlayIcon, PlusIcon, SlidersIcon, StopIcon } from "../../ui/icons";
import { ProgressBar } from "../../ui/ProgressBar";
import { IconLink, Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Sheet } from "../../ui/Sheet";
import { Stepper } from "../../ui/Stepper";

export const Route = createFileRoute("/focus/")({ component: FocusScreen });

// Timers run live; minutes done earlier are added without a time of day and apply when added.

const MIN = 60_000;
/** Timers that drain: one tap each, with the length picked at the top of the start sheet. */
const drainKinds: FocusKind[] = ["deep", "moderate", "call"];
/** Rest: each kind remembers its own length (a nap is usually short). */
const restKinds: RestoreKind[] = ["unfocus", "relax", "nap"];
const REST_LENGTHS = [10, 15, 20, 25, 30, null] as const;
const REST_DEFAULT: Record<RestoreKind, number | null> = { unfocus: null, relax: 20, nap: 20 };

/** The real night: WHOOP recovery and the wake time; without WHOOP, the wake time can be set here. */
function Night({ st, sleep }: { st: FocusStateDto; sleep: SleepDto | undefined }) {
  const set = useSetSleep();
  const wake = sleep?.wakeAt;
  const whoop = sleep?.source === "whoop" || st.recovery !== null;
  return (
    <div className="mt-2 flex min-h-11 items-center gap-3 text-[13px] text-ink-2">
      <span className="w-11">Woke</span>
      {whoop || !st.sleep ? (
        <span className="num text-ink">{wake ? fmtTime(wake) : "–"}</span>
      ) : (
        <input
          type="time"
          aria-label="Woke at"
          className="num h-11 rounded-md bg-surface px-3 text-[15px] text-ink"
          value={wake ? clock(wake) : ""}
          onChange={(e) =>
            e.target.value &&
            st.sleep &&
            set.mutate({ quality: st.sleep, date: st.date, wakeTime: e.target.value })
          }
        />
      )}
      {st.recovery !== null && (
        <span className="num ml-auto">
          Recovery <span className="text-ink">{st.recovery}</span>
        </span>
      )}
    </div>
  );
}

/** "HH:MM" of an instant on this device. */
const clock = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** What WHOOP measured during a session. */
function WhoopDetail({ w }: { w: NonNullable<FocusEntryDto["whoop"]> }) {
  const parts = [
    w.avgHr !== undefined &&
      `${Math.round(w.avgHr)} bpm${w.restingHr !== undefined ? ` (resting ${Math.round(w.restingHr)})` : ""}`,
    w.efficiency !== undefined && `${Math.round(w.efficiency)}% asleep`,
    w.deepMin !== undefined && `deep ${w.deepMin} · REM ${w.remMin ?? 0} min`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <div className="num mt-1 text-[13px] text-ink-2">{parts.join(" · ")}</div>;
}

function SleepPicker({ st }: { st: FocusStateDto }) {
  const set = useSetSleep();
  return (
    <div className="flex items-center gap-3">
      <span className={cx("w-11 text-[13px]", st.sleep ? "text-ink-2" : "font-medium text-warn")}>
        Sleep
      </span>
      <Segmented
        className="flex-1"
        value={st.sleep ?? ("" as SleepQuality)}
        options={sleepQualities.map((q) => ({ value: q, label: SLEEP_LABEL[q] }))}
        onChange={(q) => set.mutate({ quality: q, date: st.date })}
      />
    </div>
  );
}

/** One line for the night (quality, wake, recovery) that opens its controls; the picker until set. */
function NightLine({ st, sleep }: { st: FocusStateDto; sleep: SleepDto | undefined }) {
  const [open, setOpen] = useState(false);
  if (!st.sleep) return <SleepPicker st={st} />;
  const parts = [
    sleep?.wakeAt !== undefined && `woke ${fmtTime(sleep.wakeAt)}`,
    st.recovery !== null && `recovery ${st.recovery}`,
  ].filter(Boolean);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 w-full items-center gap-2 text-left text-[15px] text-ink-2 active:opacity-60"
      >
        <span className="text-ink">Sleep {SLEEP_LABEL[st.sleep].toLowerCase()}</span>
        {parts.length > 0 && <span className="num truncate">· {parts.join(" · ")}</span>}
        <ChevronIcon className="ml-auto size-4 shrink-0 rotate-90" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="pb-2">
          <SleepPicker st={st} />
          <Night st={st} sleep={sleep} />
        </div>
      </Sheet>
    </>
  );
}

function TagPicker({
  tags,
  value,
  onChange,
}: {
  tags: string[];
  /** Undefined: nothing selected yet. */
  value?: string | null;
  onChange: (t: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {[null, ...tags].map((t) => (
        <button
          key={t ?? ""}
          type="button"
          aria-pressed={t === value}
          onClick={() => onChange(t)}
          className={cx(
            "h-11 rounded-md px-4 text-[15px] font-medium active:opacity-60",
            t === value ? "bg-ink text-on-ink" : "bg-surface",
          )}
        >
          {t ?? "–"}
        </button>
      ))}
    </div>
  );
}

/** Signed energy change, e.g. −18 or +12. */
function Effect({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  const n = Math.round(value);
  return (
    <span className={cx("num w-10 text-right text-[15px]", n > 0 ? "text-ok" : "text-ink-3")}>
      {n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0"}
    </span>
  );
}

function Entries({
  entries,
  effects,
  onEdit,
  marks = false,
}: {
  entries: FocusEntryDto[];
  effects: Map<string, number>;
  onEdit: (e: FocusEntryDto) => void;
  /** Each session's kind color before its name (timeline layout). */
  marks?: boolean;
}) {
  const names = useHabitNames();
  if (entries.length === 0) return null;
  return (
    <div className="mt-8">
      {entries.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => onEdit(e)}
          className="flex min-h-13 w-full items-center gap-3 border-b border-line text-left active:opacity-60"
        >
          <span className="num w-24 shrink-0 text-[13px] text-ink-3">
            {e.minutes !== null
              ? "+"
              : `${fmtTime(e.startedAt)}–${e.endedAt === null ? "" : fmtTime(e.endedAt)}`}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-2 text-[17px]">
            {marks && <KindMark kind={e.kind} />}
            <span className="truncate">{sessionLabel(e, names)}</span>
          </span>
          <Effect value={effects.get(e.id)} />
          {e.minutes === null && e.endedAt === null ? (
            <Elapsed since={e.startedAt} className="text-[15px] text-ink-2" />
          ) : (
            <span className="num text-[15px] text-ink-2">
              {fmtDuration(e.minutes !== null ? e.minutes * MIN : (e.endedAt ?? 0) - e.startedAt)}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function MinutesStepper({
  value,
  onChange,
  placeholder,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
}) {
  return (
    <Stepper
      label="Minutes"
      unit="min"
      step={5}
      min={1}
      max={24 * 60}
      size="lg"
      placeholder={placeholder}
      value={value}
      onChange={onChange}
    />
  );
}

/** Minutes done earlier: kind, tag and length, no time of day. */
function AddSheet({ open, onClose, tags }: { open: boolean; onClose: () => void; tags: string[] }) {
  return (
    <Sheet open={open} onClose={onClose}>
      <AddForm onClose={onClose} tags={tags} />
    </Sheet>
  );
}

function AddForm({ onClose, tags }: { onClose: () => void; tags: string[] }) {
  const log = useFocusLog();
  const [kind, setKind] = useState<FocusKind>("deep");
  const [tag, setTag] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(30);
  return (
    <>
      <Choices
        cols={3}
        value={kind}
        options={focusKinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        onChange={setKind}
      />
      {kind === "moderate" && tags.length > 0 && (
        <div className="mt-4">
          <TagPicker tags={tags} value={tag} onChange={setTag} />
        </div>
      )}
      <div className="mt-4">
        <MinutesStepper value={minutes} onChange={setMinutes} />
      </div>
      <Button
        className="mt-4 mb-2"
        disabled={!minutes}
        onClick={() => {
          if (!minutes) return;
          log.add(kind, minutes, kind === "moderate" ? (tag ?? undefined) : undefined);
          onClose();
        }}
      >
        Add
      </Button>
    </>
  );
}

/** Fix a session: its length (empty keeps a timer running) and tag; or delete it. */
function EditSheet({
  entry,
  onClose,
  tags,
}: {
  entry: FocusEntryDto | null;
  onClose: () => void;
  tags: string[];
}) {
  return (
    <Sheet open={entry !== null} onClose={onClose}>
      {entry && <EditForm key={entry.id} entry={entry} onClose={onClose} tags={tags} />}
    </Sheet>
  );
}

function EditForm({
  entry,
  onClose,
  tags,
}: {
  entry: FocusEntryDto;
  onClose: () => void;
  tags: string[];
}) {
  const update = useUpdateFocus();
  const del = useDeleteFocus();
  const names = useHabitNames();
  const length =
    entry.minutes ??
    (entry.endedAt === null ? null : Math.round((entry.endedAt - entry.startedAt) / MIN));
  const [minutes, setMinutes] = useState<number | null>(length);
  const [tag, setTag] = useState(entry.tag);
  return (
    <>
      <div className="text-[17px] font-semibold">{sessionLabel(entry, names)}</div>
      {entry.whoop && <WhoopDetail w={entry.whoop} />}
      {entry.kind === "moderate" && tags.length > 0 && (
        <div className="mt-4">
          <TagPicker tags={tags} value={tag} onChange={setTag} />
        </div>
      )}
      <div className="mt-4">
        <MinutesStepper value={minutes} onChange={setMinutes} placeholder="running" />
      </div>
      <Button
        className="mt-4"
        disabled={length !== null && !minutes}
        onClick={() => {
          update.mutate({
            id: entry.id,
            minutes: minutes !== null && minutes !== length ? minutes : undefined,
            tag: tag === entry.tag ? undefined : tag,
          });
          onClose();
        }}
      >
        Save
      </Button>
      <Button
        variant="danger"
        className="mt-2 mb-2"
        onClick={() => {
          del.mutate(entry.id);
          onClose();
        }}
      >
        Delete
      </Button>
    </>
  );
}

/** A rest kind's start button, with its own length that cycles through presets on tap. */
function RestStart({
  kind,
  onStart,
}: {
  kind: RestoreKind;
  onStart: (min: number | null) => void;
}) {
  const [length, setLength] = useTimerLength(`focus.length.${kind}`, REST_DEFAULT[kind]);
  const next = () => {
    const i = REST_LENGTHS.indexOf(length as (typeof REST_LENGTHS)[number]);
    setLength(REST_LENGTHS[(i + 1) % REST_LENGTHS.length] ?? null);
  };
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className="flex h-14 flex-1 items-center gap-3 rounded-md bg-surface px-4 text-[17px] font-semibold active:opacity-60"
        onClick={() => onStart(length)}
      >
        <PlayIcon className="size-4" />
        {KIND_LABEL[kind]}
      </button>
      <button
        type="button"
        aria-label={`${KIND_LABEL[kind]} length`}
        onClick={next}
        className="num h-14 w-16 shrink-0 rounded-md bg-surface text-[15px] font-medium text-ink-2 active:opacity-60"
      >
        {length === null ? "∞" : length}
      </button>
    </div>
  );
}

/** Pick what to start: deep, moderate (or one of its tags), a call, or a kind of rest. */
function StartSheet({
  open,
  onClose,
  tags,
}: {
  open: boolean;
  onClose: () => void;
  tags: string[];
}) {
  const log = useFocusLog();
  const [length, setLength] = useTimerLength("focus.length");
  const start = (k: FocusKind, tag?: string) => {
    primeAudio();
    log.start(k, tag, length ?? undefined);
    onClose();
  };
  const row =
    "flex h-14 w-full items-center gap-3 rounded-md bg-surface px-4 text-[17px] font-semibold active:opacity-60";
  return (
    <Sheet open={open} onClose={onClose}>
      <LengthPicker value={length} onChange={setLength} />
      <div className="mt-4 space-y-2">
        {drainKinds.map((k) => (
          <div key={k}>
            <button type="button" className={row} onClick={() => start(k)}>
              <PlayIcon className="size-4" />
              {KIND_LABEL[k]}
            </button>
            {k === "moderate" && tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2 pl-11">
                {tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => start("moderate", t)}
                    className="h-11 rounded-md bg-surface px-4 text-[15px] font-medium active:opacity-60"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-6 space-y-2 pb-2">
        {restKinds.map((k) => (
          <RestStart
            key={k}
            kind={k}
            onStart={(min) => {
              primeAudio();
              log.start(k, undefined, min ?? undefined);
              onClose();
            }}
          />
        ))}
      </div>
    </Sheet>
  );
}

/** The first minutes of deep focus are preparation: they don't count toward the weekly goal. */
function Prep({ running }: { running: NonNullable<FocusStateDto["running"]> }) {
  const now = useNow(5000);
  const left = prepLeft(running, now);
  if (left <= 0) return null;
  return (
    <ProgressBar className="mt-2" value={GOAL_PREP_MIN - left} max={GOAL_PREP_MIN} tone="accent" />
  );
}

function Actions({
  st,
  onStart,
  onAdd,
}: {
  st: FocusStateDto;
  onStart: () => void;
  onAdd: () => void;
}) {
  const names = useHabitNames();
  const { stop } = useStopFocus();
  return (
    <div className="pb-3">
      {st.running && (
        <div className="mb-3 flex items-center gap-3">
          <div className="flex-1">
            <div className="text-[13px] text-ink-2">{sessionLabel(st.running, names)}</div>
            <TimerClock
              id={st.running.id}
              startedAt={st.running.startedAt}
              targetMin={st.running.targetMin}
              className="text-[28px] leading-none font-semibold"
            />
            <Prep running={st.running} />
          </div>
          <button
            type="button"
            onClick={stop}
            className="flex h-14 items-center gap-2 rounded-md bg-ink px-6 text-[17px] font-semibold text-on-ink active:opacity-70"
          >
            <StopIcon className="size-5" />
            Stop
          </button>
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onStart}
          className={cx(
            "flex h-14 flex-1 items-center justify-center gap-2 rounded-md text-[17px] font-semibold active:opacity-60",
            st.running ? "bg-surface" : "bg-ink text-on-ink",
          )}
        >
          <PlayIcon className="size-5" />
          Start
        </button>
        <button
          type="button"
          aria-label="Add minutes done earlier"
          onClick={onAdd}
          className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-surface active:opacity-60"
        >
          <PlusIcon />
        </button>
      </div>
    </div>
  );
}

function FocusScreen() {
  const { data: d } = useFocusDay();
  const st = useFocusState();
  const [add, setAdd] = useState(false);
  const [starting, setStarting] = useState(false);
  const [editing, setEditing] = useState<FocusEntryDto | null>(null);
  // `stack`: every control in view; `timeline`: the night folded into a line, energy as a curve over
  // the day's sessions in their kinds' colors, only the kinds that happened.
  const layout = useVariant("focus.layout", { stack: "stack", timeline: "timeline" } as const);
  const tags = d?.settings.tags ?? [];
  // Re-computed with each state tick, so a running timer's change grows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: st is the tick
  const effects = useMemo(() => (d ? entryEffects(d, Date.now()) : new Map()), [d, st]);
  const today =
    st && d
      ? d.entries
          .filter((e) => e.startedAt >= st.dayStartedAt)
          .sort((a, b) => b.startedAt - a.startedAt)
      : [];

  return (
    <Screen
      tone="focus"
      back="/"
      title="Focus"
      right={
        <>
          <IconLink to="/focus/stats" label="Focus stats">
            <ChartIcon />
          </IconLink>
          <IconLink to="/focus/settings" label="Focus settings" className="-mr-1">
            <SlidersIcon />
          </IconLink>
        </>
      }
      footer={
        st && <Actions st={st} onStart={() => setStarting(true)} onAdd={() => setAdd(true)} />
      }
    >
      {st && d && (
        <>
          {st.week.goal && (
            <div className="mt-2 mb-6">
              <WeekGoal st={st} />
            </div>
          )}
          {layout === "stack" ? (
            <>
              <div className="mt-2">
                <SleepPicker st={st} />
                <Night st={st} sleep={d.sleep.find((x) => x.date === st.date)} />
              </div>
              <div className="mt-6">
                <Summary d={d} st={st} />
              </div>
              <div className="mt-8">
                <Totals st={st} />
              </div>
              <Entries entries={today} effects={effects} onEdit={setEditing} />
            </>
          ) : (
            <>
              <NightLine st={st} sleep={d.sleep.find((x) => x.date === st.date)} />
              <div className="mt-4">
                <Summary d={d} st={st} bar={false} />
              </div>
              <div className="mt-3">
                <DayTimeline st={st} entries={today} thresholds={d.settings.thresholds} />
              </div>
              <div className="mt-6">
                <KindTotals st={st} />
              </div>
              <Entries entries={today} effects={effects} onEdit={setEditing} marks />
            </>
          )}
        </>
      )}
      {/* Outside the sticky footer, which would trap the sheets under the header. */}
      <StartSheet open={starting} onClose={() => setStarting(false)} tags={tags} />
      <AddSheet open={add} onClose={() => setAdd(false)} tags={tags} />
      <EditSheet entry={editing} onClose={() => setEditing(null)} tags={tags} />
    </Screen>
  );
}
