import type { FocusGoal } from "./settings";

// The weekly deep focus goal. The first minutes of a deep session are preparation (getting into the
// zone): a session shorter than that does not count, and a longer one counts its minutes past it.
// The whole session still drains energy as deep focus.

/** Preparation at the start of each deep session. */
export const GOAL_PREP_MIN = 15;

export interface GoalProgress {
  sessions: number;
  minutes: number;
}

/** What one deep session of `minutes` adds to the goal. */
export function goalCredit(minutes: number): GoalProgress {
  return minutes >= GOAL_PREP_MIN
    ? { sessions: 1, minutes: Math.round(minutes - GOAL_PREP_MIN) }
    : { sessions: 0, minutes: 0 };
}

/** The total over deep sessions of the given lengths. */
export function goalProgress(lengths: readonly number[]): GoalProgress {
  return lengths.reduce<GoalProgress>(
    (p, m) => {
      const c = goalCredit(m);
      return { sessions: p.sessions + c.sessions, minutes: p.minutes + c.minutes };
    },
    { sessions: 0, minutes: 0 },
  );
}

export const addProgress = (a: GoalProgress, b: GoalProgress): GoalProgress => ({
  sessions: a.sessions + b.sessions,
  minutes: a.minutes + b.minutes,
});

/** Done in the goal's unit, and the share of the target (0–1). */
export function goalShare(goal: FocusGoal, p: GoalProgress): { done: number; share: number } {
  const done = goal.unit === "sessions" ? p.sessions : p.minutes;
  return { done, share: Math.min(1, done / goal.target) };
}
