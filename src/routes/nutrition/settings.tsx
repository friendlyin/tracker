import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  DAILY_KEYS,
  DAY_TYPE_KEYS,
  type DailyKey,
  type DayTypeKey,
  NUTRIENTS,
  type NutrientKey,
} from "../../../shared/nutrition/nutrients";
import type { NutritionSettings } from "../../../shared/nutrition/settings";
import { useVariant } from "../../dev/variants";
import { useNutritionSettings, useUpdateNutritionSettings } from "../../features/nutrition/api";
import { fmtAmount } from "../../lib/format";
import { cx } from "../../ui/cx";
import { ChevronIcon } from "../../ui/icons";
import { SectionLabel } from "../../ui/Row";
import { Screen } from "../../ui/Screen";
import { Sheet } from "../../ui/Sheet";
import { Stepper } from "../../ui/Stepper";
import { Toggle } from "../../ui/Toggle";

export const Route = createFileRoute("/nutrition/settings")({ component: NutritionSettingsScreen });

// Every target can be changed and switched off. Variant `nutrition.targets`: `list` (one line per
// target, a tap opens its steppers) or `inline` (the steppers on the screen).

const isDayTypeKey = (k: NutrientKey): k is DayTypeKey =>
  (DAY_TYPE_KEYS as readonly string[]).includes(k);

interface Field {
  label: string;
  value: number;
  set: (n: number) => void;
}

/** The numbers behind a target: one per day type, or one for every day. */
function useFields(s: NutritionSettings) {
  const update = useUpdateNutritionSettings();
  return {
    toggle: (k: NutrientKey, on: boolean) => update.mutate({ enabled: { [k]: on } }),
    fields: (k: NutrientKey): Field[] =>
      isDayTypeKey(k)
        ? [
            {
              label: "Workout day",
              value: s.workout[k],
              set: (n) => update.mutate({ workout: { [k]: n } }),
            },
            {
              label: "Rest day",
              value: s.rest[k],
              set: (n) => update.mutate({ rest: { [k]: n } }),
            },
          ]
        : [
            {
              label: "Every day",
              value: s.daily[k as DailyKey],
              set: (n) => update.mutate({ daily: { [k]: n } }),
            },
          ],
  };
}

function TargetStepper({ k, f }: { k: NutrientKey; f: Field }) {
  const d = NUTRIENTS[k];
  return (
    <Stepper
      label={`${f.label} ${d.label}`}
      unit={d.unit}
      step={d.step}
      max={d.max}
      decimal={k !== "kcal"}
      value={f.value}
      onChange={(n) => n !== null && f.set(k === "kcal" ? Math.round(n) : n)}
    />
  );
}

function ListTargets({ s, keys }: { s: NutritionSettings; keys: readonly NutrientKey[] }) {
  const { fields, toggle } = useFields(s);
  const [open, setOpen] = useState<NutrientKey | null>(null);
  return (
    <>
      {keys.map((k) => (
        <div key={k} className="flex min-h-13 items-center gap-3 border-b border-line">
          <button
            type="button"
            onClick={() => setOpen(k)}
            className={cx(
              "flex min-h-13 min-w-0 flex-1 items-center gap-2 text-left active:opacity-60",
              !s.enabled[k] && "text-ink-3",
            )}
          >
            <span className="flex-1 text-[17px]">{NUTRIENTS[k].label}</span>
            <span className={cx("num text-[15px]", s.enabled[k] && "text-ink-2")}>
              {fields(k)
                .map((f) => fmtAmount(f.value))
                .join(" / ")}{" "}
              {NUTRIENTS[k].unit}
            </span>
          </button>
          <Toggle
            label={NUTRIENTS[k].label}
            checked={s.enabled[k]}
            onChange={(on) => toggle(k, on)}
          />
        </div>
      ))}
      <Sheet open={open !== null} onClose={() => setOpen(null)}>
        {open && (
          <div className="space-y-5 pb-4">
            <div className="text-[17px] font-semibold">{NUTRIENTS[open].label}</div>
            {fields(open).map((f) => (
              <div key={f.label}>
                <div className="mb-1 text-[13px] text-ink-3">{f.label}</div>
                <TargetStepper k={open} f={f} />
              </div>
            ))}
          </div>
        )}
      </Sheet>
    </>
  );
}

function InlineTargets({ s, keys }: { s: NutritionSettings; keys: readonly NutrientKey[] }) {
  const { fields, toggle } = useFields(s);
  return keys.map((k) => (
    <div key={k} className="border-b border-line py-2">
      <div className="flex h-11 items-center">
        <span className={cx("flex-1 text-[17px]", !s.enabled[k] && "text-ink-3")}>
          {NUTRIENTS[k].label}
        </span>
        <Toggle
          label={NUTRIENTS[k].label}
          checked={s.enabled[k]}
          onChange={(on) => toggle(k, on)}
        />
      </div>
      {s.enabled[k] && (
        <div className="space-y-2 pb-2">
          {fields(k).map((f) => (
            <div key={f.label} className="flex items-center">
              {isDayTypeKey(k) && (
                <span className="w-28 shrink-0 text-[13px] text-ink-3">{f.label}</span>
              )}
              <div className="min-w-0 flex-1">
                <TargetStepper k={k} f={f} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  ));
}

function NutritionSettingsScreen() {
  const { data: s } = useNutritionSettings();
  const Targets = useVariant("nutrition.targets", { list: ListTargets, inline: InlineTargets });

  return (
    <Screen tone="nutrition" back="/nutrition" title="Targets">
      {s && (
        <>
          <SectionLabel>Workout day / rest day</SectionLabel>
          <Targets s={s} keys={DAY_TYPE_KEYS} />
          <SectionLabel>Every day</SectionLabel>
          <Targets s={s} keys={DAILY_KEYS} />
          <Link
            to="/nutrition/supplements"
            className="mt-6 flex min-h-13 items-center border-y border-line active:opacity-60"
          >
            <span className="flex-1 text-[17px]">Supplements</span>
            <ChevronIcon className="text-ink-3" width={18} height={18} />
          </Link>
        </>
      )}
    </Screen>
  );
}
