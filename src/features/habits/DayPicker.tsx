import { addDays, localDate } from "../../../shared/time";
import { deviceTimeZone } from "../../lib/api";
import { fmtDay } from "../../lib/format";
import { ChevronIcon } from "../../ui/icons";

// Which day the habits screen shows: today (null) or a past day, to log what was not tracked.
// ‹ day ›; tapping the day goes back to today.

interface Props {
  /** Null: today. */
  date: string | null;
  onChange: (date: string | null) => void;
  /** The earliest day that can be picked. */
  min: string;
}

const arrow =
  "grid size-11 shrink-0 place-items-center text-ink-2 active:opacity-60 disabled:opacity-25";

export function DayPicker({ date, onChange, min }: Props) {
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
