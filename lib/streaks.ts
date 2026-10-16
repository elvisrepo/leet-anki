import { addDaysStr, daysBetween, type DateStr } from './dates';

export interface StreakResult {
  current: number;
  best: number;
}

/**
 * Current streak = consecutive study days with at least one attempt, ending today
 * or yesterday (an empty today does not break the streak until the day ends).
 * Best streak = longest historical run.
 */
export function computeStreaks(studyDates: DateStr[], today: DateStr): StreakResult {
  const unique = [...new Set(studyDates)].sort();
  if (unique.length === 0) return { current: 0, best: 0 };

  let best = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i++) {
    run = daysBetween(unique[i - 1], unique[i]) === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }

  const set = new Set(unique);
  let anchor: DateStr | null = null;
  if (set.has(today)) anchor = today;
  else {
    const yesterday = addDaysStr(today, -1);
    if (set.has(yesterday)) anchor = yesterday;
  }

  let current = 0;
  let cursor = anchor;
  while (cursor && set.has(cursor)) {
    current++;
    cursor = addDaysStr(cursor, -1);
  }

  return { current, best };
}
