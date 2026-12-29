import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { type FocusKind, focusKinds } from "../../../shared/focus/schemas";
import { colorOf, letterOf, nextColor } from "../../../shared/habits/look";
import {
  EVERY_DAY,
  type HabitFields,
  type HabitKind,
  type HabitPeriod,
  habitColors,
  habitIcons,
  habitKinds,
  habitProblem,
  type WeekMeasure,
} from "../../../shared/habits/schemas";
import type { HabitDto } from "../../../shared/habits/types";
import {
  useArchiveHabit,
  useCreateHabit,
  useHabitsDay,
  useUpdateHabit,
} from "../../features/habits/api";
import { HabitGlyph, hcStyle, IconGlyph } from "../../features/habits/look";
import { Button } from "../../ui/Button";
import { Choices } from "../../ui/Choices";
import { cx } from "../../ui/cx";
import { CheckIcon, ChevronIcon, PlusIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Sheet, SheetActions } from "../../ui/Sheet";
import { Stepper } from "../../ui/Stepper";

export const Route = createFileRoute("/habits/settings")({ component: HabitSettings });

const KIND_LABEL: Record<HabitKind, string> = {
  check: "Check",
  time: "Time",
  count: "Count",
  amount: "Amount",
};
const FOCUS_LABEL: Record<FocusKind | "none", string> = {
  none: "None",
  moderate: "Moderate",
  deep: "Deep",
  call: "Call",
  unfocus: "Unfocus",
  relax: "Relax",
  nap: "Nap",
};
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

const defaultTarget = (k: HabitKind) => (k === "check" ? null : k === "time" ? 10 : 1);

/** "Every day", "Weekdays" or the day letters. */
function daysText(days: number) {
  if (days === EVERY_DAY) return "Every day";
  if (days === 31) return "Weekdays";
  if (days === 96) return "Weekends";
  return DAY_LETTERS.filter((_, i) => days & (1 << i)).join(" ");
}

/** "10 min", "50", "5 km"; "" for a check. */
const amountText = (h: Pick<HabitFields, "kind" | "unit">, n: number | null) =>
  n === null || h.kind === "check"
    ? ""
    : h.kind === "time"
      ? `${n} min`
      : `${n}${h.unit ? ` ${h.unit}` : ""}`;

function summary(h: HabitDto) {
  if (h.period === "week") {
    const per =
      h.weekMeasure === "days"
        ? `${h.weekTarget} days a week`
        : h.kind === "check"
          ? `${h.weekTarget}× a week`
          : `${amountText(h, h.weekTarget)} a week`;
    return [amountText(h, h.target), per].filter(Boolean).join(" · ");
  }
  return [amountText(h, h.target), daysText(h.days)].filter(Boolean).join(" · ");
}

/** Whether the form asks for a day's target (not for a check or a weekly total). */
const hasDayTarget = (f: HabitFields) =>
  f.kind !== "check" && !(f.period === "week" && f.weekMeasure === "total");

function DaysPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {DAY_LETTERS.map((l, i) => {
        const bit = 1 << i;
        const on = (value & bit) !== 0;
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed Monday-to-Sunday positions
            key={i}
            type="button"
            aria-pressed={on}
            onClick={() => {
              const next = value ^ bit;
              if (next !== 0) onChange(next);
            }}
            className={cx(
              "h-11 flex-1 rounded-md text-[15px] font-medium active:opacity-60",
              on ? "bg-ink text-on-ink" : "bg-surface text-ink-2",
            )}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

const label = "mt-5 mb-2 text-[13px] font-medium text-ink-3";

/** The palette; a habit without a chosen color shows the one picked from its id. */
function ColorPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: HabitFields["color"];
  onChange: (c: HabitFields["color"]) => void;
}) {
  const shown = colorOf({ id, color: value });
  return (
    <div className="grid grid-cols-8 gap-1">
      {habitColors.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          aria-pressed={c === shown}
          onClick={() => onChange(c)}
          style={{ background: `var(--h-${c})` }}
          className="grid h-11 place-items-center rounded-md text-on-ink active:opacity-60"
        >
          {c === shown && <CheckIcon className="size-5" />}
        </button>
      ))}
    </div>
  );
}

/** The name's first letter, or one of the icons. */
function IconPicker({
  f,
  onChange,
}: {
  f: HabitFields;
  onChange: (i: HabitFields["icon"]) => void;
}) {
  const cell = (on: boolean) =>
    cx(
      "grid h-11 place-items-center rounded-md active:opacity-60",
      on ? "bg-(--hc) text-on-ink" : "bg-surface text-(--hc)",
    );
  return (
    <div className="grid grid-cols-7 gap-1">
      <button
        type="button"
        aria-label="First letter"
        aria-pressed={f.icon === null}
        onClick={() => onChange(null)}
        className={cell(f.icon === null)}
      >
        <span className="text-[19px] leading-none font-semibold">{letterOf(f.name)}</span>
      </button>
      {habitIcons.map((i) => (
        <button
          key={i}
          type="button"
          aria-label={i}
          aria-pressed={f.icon === i}
          onClick={() => onChange(i)}
          className={cell(f.icon === i)}
        >
          <IconGlyph icon={i} />
        </button>
      ))}
    </div>
  );
}

/** Create (no `habit`) or edit a habit. */
function EditSheet({
  habit,
  used,
  onClose,
}: {
  habit?: HabitDto;
  /** The other habits' colors: a new habit starts with the next free one. */
  used: HabitDto["color"][];
  onClose: () => void;
}) {
  const id = habit?.id ?? "new";
  const create = useCreateHabit();
  const update = useUpdateHabit();
  const archive = useArchiveHabit();
  const [f, setF] = useState<HabitFields>(
    habit ?? {
      name: "",
      kind: "check",
      target: null,
      unit: null,
      focus: null,
      days: EVERY_DAY,
      period: "day",
      weekMeasure: null,
      weekTarget: null,
      color: nextColor(used),
      icon: null,
    },
  );
  /** Keeps the target fields consistent with the kind, period and measure. */
  const set = (patch: Partial<HabitFields>) =>
    setF((v) => {
      const n = { ...v, ...patch };
      const target = hasDayTarget(n) ? (n.target ?? defaultTarget(n.kind)) : null;
      const week =
        n.period === "week"
          ? {
              weekMeasure: n.weekMeasure ?? "days",
              weekTarget:
                n.weekTarget ?? (n.weekMeasure === "total" ? (n.kind === "time" ? 60 : 3) : 3),
            }
          : { weekMeasure: null, weekTarget: null };
      return { ...n, target, ...week };
    });
  const fields: HabitFields = { ...f, name: f.name.trim(), unit: f.unit?.trim() || null };
  const invalid = fields.name === "" || habitProblem(fields) !== null;

  return (
    <div className="pb-4">
      <input
        aria-label="Name"
        className="h-12 w-full border-b border-line bg-transparent text-[20px] font-semibold outline-none"
        value={f.name}
        placeholder="Name"
        maxLength={40}
        onChange={(e) => set({ name: e.target.value })}
      />
      <div className={label}>Type</div>
      <Segmented<HabitKind>
        value={f.kind}
        options={habitKinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        onChange={(k) =>
          set({
            kind: k,
            target: k === f.kind ? f.target : defaultTarget(k),
            weekTarget: k === f.kind ? f.weekTarget : null,
            unit: k === "amount" ? f.unit : null,
            focus: k === "time" ? f.focus : null,
          })
        }
      />
      <div className={label}>Plan</div>
      <Segmented<HabitPeriod>
        value={f.period}
        options={[
          { value: "day", label: "Days" },
          { value: "week", label: "Per week" },
        ]}
        onChange={(period) => set({ period })}
      />
      {f.period === "week" && (
        <Segmented<WeekMeasure>
          className="mt-2"
          value={f.weekMeasure ?? "days"}
          options={[
            { value: "days", label: "Days done" },
            { value: "total", label: f.kind === "check" ? "Times" : "Total" },
          ]}
          onChange={(weekMeasure) => set({ weekMeasure, weekTarget: null })}
        />
      )}
      {hasDayTarget(f) && (
        <>
          <div className={label}>{f.period === "week" ? "Each day" : "Target"}</div>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Stepper
                label="Target"
                value={f.target}
                onChange={(v) => setF((x) => ({ ...x, target: v }))}
                step={f.kind === "time" ? 5 : 1}
                min={f.kind === "time" ? 1 : 0.1}
                max={f.kind === "time" ? 1440 : 100_000}
                decimal={f.kind === "amount"}
                unit={f.kind === "time" ? "min" : undefined}
              />
            </div>
            {f.kind === "amount" && (
              <input
                aria-label="Unit"
                className="h-11 w-24 rounded-md bg-surface px-3 text-[17px] outline-none"
                value={f.unit ?? ""}
                placeholder="unit"
                maxLength={12}
                onChange={(e) => set({ unit: e.target.value })}
              />
            )}
          </div>
        </>
      )}
      {f.kind === "time" && (
        <>
          <div className={label}>Focus energy</div>
          <Choices<FocusKind | "none">
            value={f.focus ?? "none"}
            options={(["none", ...focusKinds] as const).map((k) => ({
              value: k,
              label: FOCUS_LABEL[k],
            }))}
            onChange={(k) => set({ focus: k === "none" ? null : k })}
          />
        </>
      )}
      {f.period === "day" ? (
        <>
          <div className={label}>Days</div>
          <DaysPicker value={f.days} onChange={(days) => set({ days })} />
        </>
      ) : (
        <>
          <div className={label}>Week</div>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Stepper
                label="Week target"
                value={f.weekTarget}
                onChange={(weekTarget) => setF((v) => ({ ...v, weekTarget }))}
                step={f.weekMeasure === "total" && f.kind === "time" ? 15 : 1}
                min={1}
                max={f.weekMeasure === "days" ? 7 : 100_000}
                decimal={f.weekMeasure === "total" && f.kind === "amount"}
                unit={
                  f.weekMeasure === "days"
                    ? "days"
                    : f.kind === "time"
                      ? "min"
                      : f.kind === "check"
                        ? "times"
                        : (f.unit ?? undefined)
                }
              />
            </div>
            {f.kind === "amount" && f.weekMeasure === "total" && (
              <input
                aria-label="Unit"
                className="h-11 w-24 rounded-md bg-surface px-3 text-[17px] outline-none"
                value={f.unit ?? ""}
                placeholder="unit"
                maxLength={12}
                onChange={(e) => setF((v) => ({ ...v, unit: e.target.value }))}
              />
            )}
          </div>
        </>
      )}
      <div className={label}>Look</div>
      <div style={hcStyle({ id, color: f.color })}>
        <ColorPicker id={id} value={f.color} onChange={(color) => set({ color })} />
        <div className="mt-2">
          <IconPicker f={f} onChange={(icon) => set({ icon })} />
        </div>
      </div>
      <SheetActions>
        <Button
          disabled={invalid}
          onClick={() => {
            if (habit) update(habit.id, fields);
            else create(fields);
            onClose();
          }}
        >
          {habit ? "Save" : "Add"}
        </Button>
      </SheetActions>
      {habit && (
        <Button
          variant="danger"
          className="mt-6"
          onClick={() => {
            archive(habit.id);
            onClose();
          }}
        >
          Remove
        </Button>
      )}
    </div>
  );
}

function HabitSettings() {
  const { data } = useHabitsDay();
  const update = useUpdateHabit();
  const [editing, setEditing] = useState<HabitDto | "new" | null>(null);
  const habits = data?.habits ?? [];

  /** Swaps positions with the neighbour (positions may have gaps). */
  const move = (i: number, dir: -1 | 1) => {
    const a = habits[i];
    const b = habits[i + dir];
    if (!a || !b) return;
    const [pa, pb] = a.position === b.position ? [i, i + dir] : [a.position, b.position];
    update(a.id, { position: pb });
    update(b.id, { position: pa });
  };

  return (
    <Screen
      tone="habits"
      back="/habits"
      title="Habits"
      footer={
        <div className="pb-3">
          <Button onClick={() => setEditing("new")}>
            <span className="flex items-center justify-center gap-2">
              <PlusIcon className="size-5" />
              Habit
            </span>
          </Button>
        </div>
      }
    >
      <div className="mt-2">
        {habits.map((h, i) => (
          <div key={h.id} className="flex min-h-14 items-center gap-1 border-b border-line">
            <button
              type="button"
              onClick={() => setEditing(h)}
              style={hcStyle(h)}
              className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-60"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-md bg-(--hc)/15 text-(--hc)">
                <HabitGlyph h={h} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[17px]">{h.name}</span>
                <span className="block text-[13px] text-ink-2">{summary(h)}</span>
              </span>
            </button>
            <button
              type="button"
              aria-label={`Move ${h.name} up`}
              disabled={i === 0}
              onClick={() => move(i, -1)}
              className="grid size-11 place-items-center text-ink-2 active:opacity-60 disabled:opacity-25"
            >
              <ChevronIcon className="size-5 -rotate-90" />
            </button>
            <button
              type="button"
              aria-label={`Move ${h.name} down`}
              disabled={i === habits.length - 1}
              onClick={() => move(i, 1)}
              className="-mr-2 grid size-11 place-items-center text-ink-2 active:opacity-60 disabled:opacity-25"
            >
              <ChevronIcon className="size-5 rotate-90" />
            </button>
          </div>
        ))}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && (
          <EditSheet
            key={editing === "new" ? "new" : editing.id}
            habit={editing === "new" ? undefined : editing}
            used={habits.map((h) => h.color)}
            onClose={() => setEditing(null)}
          />
        )}
      </Sheet>
    </Screen>
  );
}
