import { Link } from "@tanstack/react-router";
import { cx } from "../../ui/cx";
import { CheckIcon } from "../../ui/icons";
import { ProgressBar } from "../../ui/ProgressBar";
import { TimerClock } from "../timer/Countdown";
import { useHabitsToday } from "./today";

// Home tile: how many of today's habits are left, with a bar (a running habit timer instead of the
// caption).

type Today = NonNullable<ReturnType<typeof useHabitsToday>>;

function Running({ t }: { t: Today }) {
  const r = t.running;
  if (!r) return null;
  const name = t.d.habits.find((h) => h.id === r.habitId)?.name;
  return (
    <div className="truncate text-[12px]">
      {name} · <TimerClock id={r.id} startedAt={r.at} targetMin={r.targetMin} />
    </div>
  );
}

function Body({ t }: { t: Today }) {
  const { due, done, left } = t.status;
  return (
    <div>
      {due > 0 && left === 0 ? (
        <CheckIcon className="size-9 text-ok" />
      ) : (
        <div className="num text-[40px] leading-none font-semibold">{left}</div>
      )}
      <div className="mt-1 h-4 text-[13px] text-ink-2">
        {t.running ? <Running t={t} /> : `of ${due} left today`}
      </div>
      <ProgressBar
        className="mt-3"
        value={done}
        max={due}
        tone={due > 0 && left === 0 ? "ok" : "accent"}
      />
    </div>
  );
}

export function HabitsTile({ className }: { className: string }) {
  const t = useHabitsToday();
  return (
    <Link to="/habits" className={cx(className, "active:opacity-70")}>
      <div className="text-[15px] font-medium text-accent">Habits</div>
      {t ? <Body t={t} /> : "–"}
    </Link>
  );
}
