import { addDays, localDate, weekRange } from "../../../shared/time";
import { useVariant } from "../../dev/variants";
import { deviceTimeZone } from "../../lib/api";
import { fmtDay } from "../../lib/format";
import { cx } from "../../ui/cx";
import { ChevronIcon } from "../../ui/icons";

// Which day the habits screen shows: today (null) or a past day, to log what was not tracked.
// Variant `habits.day`: a Monday-to-Sunday strip paged by week, or a ‹ day › pager.

interface Props {
  /** Null: today. */
  date: string | null;
  onChange: (date: string | null) => void;
  /** The earliest day that can be picked. */
  min: string;
}

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const arrow =
  "grid size-11 shrink-0 place-items-center text-ink-2 active:opacity-60 disabled:opacity-25";

function Strip({ date, onChange, min }: Props) {
  const today = localDate(Date.now(), deviceTimeZone());
  const shown = date ?? today;
  const { start } = weekRange(shown);
  const pick = (d: string) => onChange(d >= today ? null : d);
  return (
    <div className="-mx-2 flex items-center">
      <button
        type="button"
        aria-label="Previous week"
        className={arrow}
        disabled={addDays(start, -1) < min}
        onClick={() => pick(addDays(shown, -7) < min ? min : addDays(shown, -7))}
      >
        <ChevronIcon className="size-5 rotate-180" />
      </button>
      <div className="grid flex-1 grid-cols-7 gap-1">
        {LETTERS.map((l, i) => {
          const d = addDays(start, i);
          const off = d > today || d < min;
          return (
            <button
              key={d}
              type="button"
              disabled={off}
              aria-pressed={d === shown}
              aria-label={fmtDay(d)}
              onClick={() => pick(d)}
              className={cx(
                "flex h-12 flex-col items-center justify-center rounded-md text-[13px] active:opacity-60 disabled:opacity-25",
                d === shown ? "bg-ink text-on-ink" : "text-ink-2",
              )}
            >
              <span>{l}</span>
              <span
                className={cx(
                  "num text-[15px] font-medium",
                  d === today && d !== shown && "text-ink",
                )}
              >
                {Number(d.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Next week"
        className={arrow}
        disabled={addDays(start, 7) > today}
        onClick={() => pick(addDays(shown, 7))}
      >
        <ChevronIcon className="size-5" />
      </button>
    </div>
  );
}

function Pager({ date, onChange, min }: Props) {
  const today = localDate(Date.now(), deviceTimeZone());
  const shown = date ?? today;
  const go = (n: number) => {
    const d = addDays(shown, n);
    onChange(d >= today ? null : d);
  };
  return (
    <div className="-mx-2 flex items-center justify-between">
      <button
        type="button"
        aria-label="Previous day"
        className={arrow}
        disabled={addDays(shown, -1) < min}
        onClick={() => go(-1)}
      >
        <ChevronIcon className="size-5 rotate-180" />
      </button>
      <button
        type="button"
        className="h-11 px-3 text-[15px] font-medium active:opacity-60"
        onClick={() => onChange(null)}
      >
        {date ? fmtDay(date) : "Today"}
      </button>
      <button
        type="button"
        aria-label="Next day"
        className={arrow}
        disabled={date === null}
        onClick={() => go(1)}
      >
        <ChevronIcon className="size-5" />
      </button>
    </div>
  );
}

export function DayPicker(p: Props) {
  const V = useVariant("habits.day", { strip: Strip, pager: Pager });
  return <V {...p} />;
}
