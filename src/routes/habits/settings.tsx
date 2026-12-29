import { createFileRoute, Link } from "@tanstack/react-router";
import { EVERY_DAY, type HabitFields } from "../../../shared/habits/schemas";
import type { HabitDto } from "../../../shared/habits/types";
import { useHabitsDay, useUpdateHabit } from "../../features/habits/api";
import { DAY_LETTERS, HabitGlyph, hcStyle } from "../../features/habits/look";
import { ChevronIcon, PlusIcon } from "../../ui/icons";
import { Screen } from "../../ui/Screen";

export const Route = createFileRoute("/habits/settings")({ component: HabitSettings });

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

function HabitSettings() {
  const { data } = useHabitsDay();
  const update = useUpdateHabit();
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
        <Link
          to="/habits/edit/$id"
          params={{ id: "new" }}
          className="mb-3 flex h-13 items-center justify-center gap-2 rounded-md bg-ink text-[17px] font-semibold text-on-ink active:opacity-70"
        >
          <PlusIcon className="size-5" />
          Habit
        </Link>
      }
    >
      <div className="mt-2">
        {habits.map((h, i) => (
          <div key={h.id} className="flex min-h-14 items-center gap-1 border-b border-line">
            <Link
              to="/habits/edit/$id"
              params={{ id: h.id }}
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
            </Link>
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
    </Screen>
  );
}
