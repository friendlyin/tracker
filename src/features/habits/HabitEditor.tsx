import { useRef, useState } from "react";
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
import { uuidv7 } from "../../../shared/id";
import { useAutosave } from "../../lib/useAutosave";
import { Button } from "../../ui/Button";
import { Choices } from "../../ui/Choices";
import { cx } from "../../ui/cx";
import { CheckIcon } from "../../ui/icons";
import { NameInput } from "../../ui/NameInput";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Stepper } from "../../ui/Stepper";
import { useArchiveHabit, useCreateHabit, useUpdateHabit } from "./api";
import { DAY_LETTERS, hcStyle, IconGlyph } from "./look";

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
const defaultTarget = (k: HabitKind) => (k === "check" ? null : k === "time" ? 10 : 1);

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

/** What the form edits. The position stays out: the list may be reordered meanwhile. */
function formFields({ id, position, createdAt, ...fields }: HabitDto): HabitFields {
  return fields;
}

/** Add (no `habit`) or edit a habit. Saved as it is filled in, while it is valid. */
export function HabitEditor({
  habit,
  used,
  onDone,
}: {
  habit?: HabitDto;
  /** The other habits' colors: a new habit starts with the next free one. */
  used: HabitDto["color"][];
  onDone: () => void;
}) {
  const [id] = useState(() => habit?.id ?? uuidv7());
  const exists = useRef(habit !== undefined);
  const create = useCreateHabit();
  const update = useUpdateHabit();
  const archive = useArchiveHabit();
  const [f, setF] = useState<HabitFields>(
    habit
      ? formFields(habit)
      : {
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
  const fields: HabitFields = {
    ...f,
    name: f.name.trim() || (habit?.name ?? ""),
    unit: f.unit?.trim() || null,
  };
  const valid = fields.name !== "" && habitProblem(fields) === null;
  const stop = useAutosave(valid ? fields : null, (v) => {
    if (exists.current) update(id, v);
    else create(v, id);
    exists.current = true;
  });

  return (
    <Screen tone="habits" back="/habits/settings">
      <NameInput
        label="Habit"
        placeholder={habit?.name}
        value={f.name}
        onChange={(name) => set({ name })}
        maxLength={40}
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
      {habit && (
        <Button
          variant="danger"
          className="mt-8"
          onClick={() => {
            stop();
            archive(id);
            onDone();
          }}
        >
          Remove
        </Button>
      )}
    </Screen>
  );
}
