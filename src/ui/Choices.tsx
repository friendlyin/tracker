import { cx } from "./cx";

/** Like Segmented, for more options than fit one row: a grid of `cols` per row. */
export function Choices<T extends string>({
  value,
  options,
  onChange,
  cols = 4,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  cols?: 3 | 4;
}) {
  return (
    <div
      className={cx(
        "grid gap-0.5 rounded-md bg-surface p-0.5",
        cols === 3 ? "grid-cols-3" : "grid-cols-4",
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "h-10 rounded-sm px-1 text-[15px] font-medium",
            o.value === value ? "bg-paper text-ink" : "text-ink-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
