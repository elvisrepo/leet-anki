import { addDaysStr, type DateStr } from './dates';

export type Outcome = 'independent' | 'hints' | 'solution' | 'fail';
export type Status = 'not_started' | 'attempted' | 'solved' | 'mastered';

/**
 * Interval ladders (days) per outcome, indexed by the success streak *before* this attempt
 * (clamped to the ladder's last rung). `fail` is always 1 day and resets the streak.
 */
export const LADDERS: Record<Exclude<Outcome, 'fail'>, number[]> = {
  independent: [7, 30, 90],
  hints: [2, 7, 21, 60],
  solution: [1, 3, 7, 21, 60],
};

/** Streak at which a problem solved independently at least once is considered mastered. */
export const MASTERED_STREAK = 3;

export interface ScheduleInput {
  currentStreak: number;
  hasSolvedIndependently: boolean;
  totalAttempts: number;
}

export interface ScheduleResult {
  nextReviewDate: DateStr;
  successStreak: number;
  status: Status;
  intervalDays: number;
  hasSolvedIndependently: boolean;
  totalAttempts: number;
}

export function deriveStatus(streak: number, hasSolvedIndependently: boolean): Status {
  if (!hasSolvedIndependently) return 'attempted';
  return streak >= MASTERED_STREAK ? 'mastered' : 'solved';
}

/**
 * Pure scheduling rule engine (PLAN.md §5).
 * Given the state before an attempt, the outcome, and the study day, returns the new state.
 */
export function schedule(input: ScheduleInput, outcome: Outcome, today: DateStr): ScheduleResult {
  let intervalDays: number;
  let successStreak: number;

  if (outcome === 'fail') {
    intervalDays = 1;
    successStreak = 0;
  } else {
    const ladder = LADDERS[outcome];
    intervalDays = ladder[Math.min(input.currentStreak, ladder.length - 1)];
    successStreak = input.currentStreak + 1;
  }

  const hasSolvedIndependently = input.hasSolvedIndependently || outcome === 'independent';
  const totalAttempts = input.totalAttempts + 1;

  return {
    nextReviewDate: addDaysStr(today, intervalDays),
    successStreak,
    status: deriveStatus(successStreak, hasSolvedIndependently),
    intervalDays,
    hasSolvedIndependently,
    totalAttempts,
  };
}
