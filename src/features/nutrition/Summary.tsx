import type { NutritionDayDto, NutritionDayStatusDto } from "../../../shared/nutrition/types";
import { fmtInt } from "../../lib/format";
import { cx } from "../../ui/cx";
import { CheckIcon } from "../../ui/icons";
import { ProgressBar } from "../../ui/ProgressBar";

// Day budget: kcal, protein, fat and carbs against today's targets. Over the kcal target is a warning;
// protein at or above target is reached (going over is fine). A target that is switched off leaves
// the amount eaten, without a bar.

type Tone = "accent" | "ok" | "warn";

export interface Line {
  value: string;
  unit: string;
  tone?: Tone;
  consumed: number;
  /** Null: switched off. */
  target: number | null;
}

export function kcalLine(s: NutritionDayStatusDto): Line {
  const base = { consumed: s.totals.kcal, target: s.targets.kcal };
  if (s.remaining.kcal === null) return { ...base, value: fmtInt(s.totals.kcal), unit: "kcal" };
  return s.overKcal > 0
    ? { ...base, value: `+${fmtInt(s.overKcal)}`, unit: "kcal over", tone: "warn" }
    : { ...base, value: fmtInt(s.remaining.kcal), unit: "kcal left" };
}

export function proteinLine(s: NutritionDayStatusDto): Line {
  const base = { consumed: s.totals.proteinG, target: s.targets.proteinG };
  if (s.remaining.proteinG === null || s.proteinReached)
    return {
      ...base,
      value: fmtInt(s.totals.proteinG),
      unit: "g protein",
      tone: s.proteinReached ? "ok" : undefined,
    };
  return { ...base, value: fmtInt(s.remaining.proteinG), unit: "g protein left" };
}

/** Fat and carbs: neither a limit nor a goal to reach, so no color either way. */
function macroLine(s: NutritionDayStatusDto, key: "fatG" | "carbsG", name: string): Line {
  const consumed = s.totals[key];
  const left = s.remaining[key];
  const base = { consumed: consumed ?? 0, target: s.targets[key] };
  if (left !== null && left > 0) return { ...base, value: fmtInt(left), unit: `g ${name} left` };
  return { ...base, value: consumed === null ? "–" : fmtInt(consumed), unit: `g ${name}` };
}

const toneText = (t?: Tone) => cx(t === "warn" && "text-warn", t === "ok" && "text-ok");

function Cell({ l, avg, big }: { l: Line; avg: number | null; big?: boolean }) {
  return (
    <div>
      <span
        className={cx(
          "num inline-flex items-center gap-1 leading-none font-semibold",
          big ? "text-[52px]" : "text-[28px]",
          toneText(l.tone),
        )}
      >
        {l.value}
        {l.tone === "ok" && <CheckIcon className="size-6" />}
      </span>
      <div className="num mt-1 flex justify-between text-[13px] text-ink-2">
        {l.unit}
        {avg !== null && <span className="text-ink-3">7-day {fmtInt(avg)}</span>}
      </div>
      {l.target !== null && (
        <>
          <ProgressBar
            className={big ? "mt-3" : "mt-2"}
            value={l.consumed}
            max={l.target}
            tone={l.tone}
          />
          <div className="num mt-2 text-[13px] text-ink-3">
            {fmtInt(l.consumed)} / {fmtInt(l.target)}
          </div>
        </>
      )}
    </div>
  );
}

/** kcal and protein side by side with large remaining numbers, then fat and carbs smaller. */
export function Summary({ s }: { s: NutritionDayDto }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-6">
      <Cell big l={kcalLine(s)} avg={s.average7.kcal} />
      <Cell big l={proteinLine(s)} avg={s.average7.proteinG} />
      <Cell l={macroLine(s, "fatG", "fat")} avg={s.average7.fatG} />
      <Cell l={macroLine(s, "carbsG", "carbs")} avg={s.average7.carbsG} />
    </div>
  );
}
