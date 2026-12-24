import { addDaysStr, type DateStr } from './dates';
import type { Outcome, Status } from './scheduler';

/**
 * Deterministic SM-2 scheduler (T405), selectable via the `scheduler` setting.
 * Quality map: independent=5, hints=3, solution=2, fail=0.
 */
export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2Input {
  state: Sm2State;
  hasSolvedIndependently: boolean;
}

export interface Sm2Result extends Sm2State {
  nextReviewDate: DateStr;
  status: Status;
}

export const SM2_INITIAL: Sm2State = { easeFactor: 2.5, intervalDays: 0, repetitions: 0 };
export const SM2_MIN_EASE = 1.3;
/** Interval at which a problem solved independently at least once counts as mastered (mature card). */
export const SM2_MASTERED_INTERVAL = 21;

export const SM2_QUALITY: Record<Outcome, number> = {
  independent: 5,
  hints: 3,
  solution: 2,
  fail: 0,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function sm2Schedule(input: Sm2Input, outcome: Outcome, today: DateStr): Sm2Result {
  const q = SM2_QUALITY[outcome];
  const prev = input.state;

  let repetitions: number;
  let intervalDays: number;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions = prev.repetitions + 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(prev.intervalDays * prev.easeFactor));
    }
  }

  const easeFactor = Math.max(
    SM2_MIN_EASE,
    round2(prev.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))),
  );

  const hasSolved = input.hasSolvedIndependently || outcome === 'independent';
  const status: Status =
    !hasSolved ? 'attempted' : intervalDays >= SM2_MASTERED_INTERVAL ? 'mastered' : 'solved';

  return {
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewDate: addDaysStr(today, intervalDays),
    status,
  };
}
