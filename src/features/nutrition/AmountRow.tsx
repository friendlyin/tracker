import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  NUTRIENTS,
  type NutrientKey,
  VITAMIN_D_IU_PER_UG,
} from "../../../shared/nutrition/nutrients";
import { cx } from "../../ui/cx";
import { parseStepper } from "../../ui/stepperText";

/**
 * A nutrient with a typed amount: decimals with a point or a comma, empty when it is not known.
 * Vitamin D also takes IU, as many labels give it; the value stays in µg.
 */
export function AmountRow({
  k,
  value,
  onChange,
  autoFocus,
  end,
}: {
  k: NutrientKey;
  value: number | null;
  onChange: (v: number | null) => void;
  autoFocus?: boolean;
  /** At the end of the row (a remove button). */
  end?: ReactNode;
}) {
  const { label, unit, max } = NUTRIENTS[k];
  const [iu, setIu] = useState(false);
  const factor = iu ? VITAMIN_D_IU_PER_UG : 1;
  const show = (v: number | null, f: number) =>
    v === null ? "" : String(Math.round(v * f * 100) / 100);
  const [text, setText] = useState(show(value, 1));
  const parsed = parseStepper(text, 0, max * factor);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const unitButton = (name: string, on: boolean) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        if (on) return;
        setIu(!iu);
        setText(show(value, iu ? 1 : VITAMIN_D_IU_PER_UG));
      }}
      className={cx("h-11 px-1 text-[15px]", on ? "text-ink" : "text-ink-3")}
    >
      {name}
    </button>
  );

  return (
    <div className="flex min-h-12 items-center gap-2 border-b border-line">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <span className="text-[17px]">{label}</span>
        <input
          ref={input}
          inputMode="decimal"
          className={cx(
            "num h-11 min-w-0 flex-1 bg-transparent text-right text-[17px] outline-none placeholder:text-ink-3",
            parsed === undefined && "text-warn",
          )}
          value={text}
          placeholder="–"
          onChange={(e) => {
            const t = e.target.value;
            setText(t);
            const v = parseStepper(t, 0, max * factor);
            if (v !== undefined) onChange(v === null ? null : v / factor);
          }}
          onBlur={() => parsed === undefined && setText(show(value, factor))}
        />
      </label>
      {k === "vitaminDUg" ? (
        <span className="-mr-1 flex">
          {unitButton("µg", !iu)}
          {unitButton("IU", iu)}
        </span>
      ) : (
        <span className="w-9 text-[15px] text-ink-2">{unit}</span>
      )}
      {end}
    </div>
  );
}
