import { useEffect, useRef, useState } from "react";
import { cx } from "./cx";
import { MinusIcon, PlusIcon } from "./icons";
import { clampStep, parseStepper } from "./stepperText";

const show = (v: number | null) => (v === null ? "" : String(v));

/** − value + with a typeable center field (numeric keypad on phones). */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  unit,
  decimal = false,
  placeholder = "–",
  size = "md",
  label,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  decimal?: boolean;
  placeholder?: string;
  size?: "md" | "lg";
  label: string;
}) {
  const [text, setText] = useState(show(value));
  // While typing, the field keeps its own text: a partial value ("1" on the way to "120") is not
  // clamped or written back. Outside changes (± buttons, a reset) show when the field is not focused.
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(show(value));
  }, [value]);

  const clamp = (n: number) => clampStep(n, min, max);
  const bump = (d: number) => {
    const v = clamp((value ?? 0) + d);
    setText(show(v));
    onChange(v);
  };

  const btn = cx(
    "grid shrink-0 place-items-center rounded-md bg-surface text-ink active:opacity-60",
    size === "lg" ? "size-14" : "size-11",
  );

  return (
    <div className="flex items-center gap-2">
      <button type="button" className={btn} onClick={() => bump(-step)} aria-label={`${label} −`}>
        <MinusIcon />
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <input
          aria-label={label}
          inputMode={decimal ? "decimal" : "numeric"}
          className={cx(
            "num w-full min-w-0 bg-transparent text-center font-semibold outline-none placeholder:text-ink-3",
            size === "lg" ? "text-[32px]" : "text-[22px]",
          )}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            const t = e.target.value.replace(",", ".");
            setText(t);
            const v = parseStepper(t, min, max);
            if (v !== undefined && v !== value) onChange(v);
          }}
          onFocus={(e) => {
            editing.current = true;
            e.target.select();
          }}
          onBlur={() => {
            editing.current = false;
            const v = parseStepper(text, min, max);
            if (v !== undefined) return setText(show(v));
            // Not a valid value: clamp a number into range, otherwise go back to the current value.
            const n = Number(text);
            if (text.trim() !== "" && Number.isFinite(n)) {
              const c = clamp(n);
              setText(show(c));
              if (c !== value) onChange(c);
            } else setText(show(value));
          }}
        />
        {unit && <span className="-mt-0.5 text-[12px] leading-none text-ink-3">{unit}</span>}
      </label>
      <button type="button" className={btn} onClick={() => bump(step)} aria-label={`${label} +`}>
        <PlusIcon />
      </button>
    </div>
  );
}
