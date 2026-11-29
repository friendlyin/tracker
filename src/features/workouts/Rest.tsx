import { useEffect } from "react";
import { restEndsAt } from "../../../shared/workouts/rest";
import type { SetDto, WorkoutDto } from "../../../shared/workouts/types";
import { useVariant } from "../../dev/variants";
import { fmtElapsed } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { cx } from "../../ui/cx";
import { signalEnd } from "../timer/signal";
import { useUpdateSet } from "./api";

// The rest between sets: it runs from the last logged set of the active workout for that set's
// rest. Skipping and ±15 s change the set's rest (an outbox write, safe to replay). It chimes at zero
// while the app is visible; with the phone locked, the push notification is the signal.

/** After zero the timer shows the overtime for this long, then goes away. */
const OVER_MS = 2 * 60_000;

/** The latest set of the active workout, while its rest runs (or just ended). */
export function useRest(active: WorkoutDto | null) {
  const now = useNow(1000);
  const last = active?.sets.reduce<SetDto | null>(
    (m, s) => (!m || s.performedAt >= m.performedAt ? s : m),
    null,
  );
  const end = last ? restEndsAt(last) : null;
  const running = last && end !== null && now < end + OVER_MS ? { set: last, end } : null;
  const fireId = running ? `rest:${running.set.id}:${running.set.restSec}` : null;
  useEffect(() => {
    if (running && fireId) signalEnd(fireId, running.end, now);
  }, [running, fireId, now]);
  return running ? { ...running, left: running.end - now } : null;
}

type Rest = NonNullable<ReturnType<typeof useRest>>;

const text = (left: number) => (left > 0 ? fmtElapsed(left + 999) : `+${fmtElapsed(-left)}`);

function useAdjust(rest: Rest) {
  const update = useUpdateSet();
  const s = rest.set;
  const by = (sec: number) =>
    update.mutate({ ...s, restSec: Math.max(1, Math.min(600, (s.restSec ?? 0) + sec)) });
  return {
    minus: () => by(-15),
    plus: () => by(15),
    skip: () => update.mutate({ ...s, restSec: 0 }),
  };
}

const small =
  "grid h-11 min-w-12 place-items-center rounded-md bg-surface px-2 text-[15px] font-medium active:opacity-60";

/** One line above the set logger: the countdown, −15 / +15 and skip. */
export function RestBar({ rest }: { rest: Rest }) {
  const a = useAdjust(rest);
  return (
    <div className="flex items-center gap-2">
      <span
        className={cx(
          "num flex-1 text-[28px] leading-none font-semibold",
          rest.left <= 0 && "text-warn",
        )}
      >
        {text(rest.left)}
      </span>
      <button type="button" className={small} onClick={a.minus}>
        −15
      </button>
      <button type="button" className={small} onClick={a.plus}>
        +15
      </button>
      <button type="button" className={small} onClick={a.skip} aria-label="Skip rest">
        Skip
      </button>
    </div>
  );
}

/** A large countdown in place of the logger; skip brings the logger back. */
export function RestBig({ rest }: { rest: Rest }) {
  const a = useAdjust(rest);
  return (
    <div className="flex flex-col items-center gap-4 py-4">
      <span
        className={cx("num text-[64px] leading-none font-semibold", rest.left <= 0 && "text-warn")}
      >
        {text(rest.left)}
      </span>
      <div className="flex w-full gap-2">
        <button type="button" className={cx(small, "h-14 flex-1")} onClick={a.minus}>
          −15
        </button>
        <button type="button" className={cx(small, "h-14 flex-1")} onClick={a.plus}>
          +15
        </button>
        <button
          type="button"
          className="h-14 flex-[2] rounded-md bg-ink text-[17px] font-semibold text-on-ink active:opacity-70"
          onClick={a.skip}
        >
          Skip
        </button>
      </div>
    </div>
  );
}

/** Variant `workouts.rest`: a bar above the logger, or a large countdown replacing it. */
export const useRestStyle = () => useVariant("workouts.rest", { bar: "bar", big: "big" } as const);
