import { format } from 'date-fns';
import type { DateStr } from './dates';
import { schedule, type Outcome } from './scheduler';

/**
 * Calendar day flags (PLAN.md §7.4 / "Calendar day states").
 * Flags, not an enum, so visuals can compose (e.g. today + studied shows ring + green fill).
 */
export interface CalendarDay {
  date: DateStr;
  dayOfMonth: number;
  isToday: boolean;
  isFuture: boolean;
  studied: boolean;
  dueNotCleared: boolean;
  attemptsCount: number;
}

export interface CalendarMonth {
  label: string;
  days: CalendarDay[];
  leadingBlanks: number;
}

export interface CalendarDayAttempt {
  slug: string;
  title: string;
  outcome: Outcome;
}

export interface CalendarPayload {
  monthKey: string;
  today: DateStr;
  month: CalendarMonth;
  attemptsByDay: Record<DateStr, CalendarDayAttempt[]>;
}

export interface CalendarAttemptRow {
  problemId: number;
  studyDate: DateStr;
  outcome: Outcome;
  attemptedAt: Date;
}

interface OutstandingInterval {
  due: DateStr;
  clearedOn: DateStr | null;
}

/**
 * Replay the scheduler over each problem's attempts to reconstruct, per problem,
 * the periods where a review was due and not yet cleared:
 * interval = [dueDateOfAttempt, nextAttemptDay) — open-ended when never cleared.
 */
export function computeOutstandingIntervals(rows: CalendarAttemptRow[]): OutstandingInterval[] {
  const byProblem = new Map<number, CalendarAttemptRow[]>();
  for (const row of rows) {
    const list = byProblem.get(row.problemId);
    if (list) list.push(row);
    else byProblem.set(row.problemId, [row]);
  }

  const intervals: OutstandingInterval[] = [];
  for (const attempts of byProblem.values()) {
    attempts.sort(
      (a, b) => a.studyDate.localeCompare(b.studyDate) || a.attemptedAt.getTime() - b.attemptedAt.getTime(),
    );
    let state = { currentStreak: 0, hasSolvedIndependently: false, totalAttempts: 0 };
    for (let i = 0; i < attempts.length; i += 1) {
      const result = schedule(state, attempts[i].outcome, attempts[i].studyDate);
      state = {
        currentStreak: result.successStreak,
        hasSolvedIndependently: result.hasSolvedIndependently,
        totalAttempts: result.totalAttempts,
      };
      intervals.push({
        due: result.nextReviewDate,
        clearedOn: attempts[i + 1]?.studyDate ?? null,
      });
    }
  }
  return intervals;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Monday-first offset of the first day of the month (0 = Monday). */
function mondayOffset(year: number, month: number): number {
  const dow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return (dow + 6) % 7;
}

export function computeCalendarMonth(
  today: DateStr,
  rows: CalendarAttemptRow[],
  year: number,
  month: number,
): CalendarMonth {
  const attemptsByDate = new Map<DateStr, number>();
  for (const row of rows) {
    attemptsByDate.set(row.studyDate, (attemptsByDate.get(row.studyDate) ?? 0) + 1);
  }

  const intervals = computeOutstandingIntervals(rows);
  const days: CalendarDay[] = [];
  const count = daysInMonth(year, month);

  for (let day = 1; day <= count; day += 1) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const attemptsCount = attemptsByDate.get(date) ?? 0;
    const studied = attemptsCount > 0;
    const isToday = date === today;
    const isFuture = date > today;
    const dueNotCleared =
      !studied &&
      !isFuture &&
      intervals.some((iv) => iv.due <= date && (iv.clearedOn === null || date < iv.clearedOn));

    days.push({ date, dayOfMonth: day, isToday, isFuture, studied, dueNotCleared, attemptsCount });
  }

  return {
    label: format(new Date(Date.UTC(year, month - 1, 1)), 'MMMM yyyy'),
    days,
    leadingBlanks: mondayOffset(year, month),
  };
}

export function monthOf(date: DateStr): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}
