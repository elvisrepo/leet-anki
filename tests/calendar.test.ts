import { describe, expect, it } from 'vitest';
import { computeCalendarMonth, monthOf, type CalendarAttemptRow } from '../lib/calendar';

function row(problemId: number, studyDate: string, outcome: CalendarAttemptRow['outcome']): CalendarAttemptRow {
  return { problemId, studyDate, outcome, attemptedAt: new Date(`${studyDate}T12:00:00Z`) };
}

function day(month: ReturnType<typeof computeCalendarMonth>, dayOfMonth: number) {
  const found = month.days.find((d) => d.dayOfMonth === dayOfMonth);
  if (!found) throw new Error(`no day ${dayOfMonth}`);
  return found;
}

describe('computeCalendarMonth', () => {
  const today = '2026-10-16';

  it('marks a day studied when attempts exist', () => {
    const m = computeCalendarMonth(today, [row(1, '2026-10-05', 'solution')], 2026, 10);
    expect(day(m, 5).studied).toBe(true);
    expect(day(m, 5).attemptsCount).toBe(1);
  });

  it('marks today and future days', () => {
    const m = computeCalendarMonth(today, [], 2026, 10);
    expect(day(m, 16).isToday).toBe(true);
    expect(day(m, 16).isFuture).toBe(false);
    expect(day(m, 17).isFuture).toBe(true);
    expect(day(m, 15).isFuture).toBe(false);
  });

  it('flags days where a review was due and not cleared', () => {
    // solution on Oct 2 → due Oct 3; never cleared → Oct 3..today all pending
    const m = computeCalendarMonth(today, [row(1, '2026-10-02', 'solution')], 2026, 10);
    expect(day(m, 2).studied).toBe(true);
    expect(day(m, 2).dueNotCleared).toBe(false);
    expect(day(m, 3).dueNotCleared).toBe(true);
    expect(day(m, 10).dueNotCleared).toBe(true);
    expect(day(m, 16).dueNotCleared).toBe(true);
    expect(day(m, 17).dueNotCleared).toBe(false);
  });

  it('clears pending dues on the next attempt day', () => {
    const m = computeCalendarMonth(
      today,
      [row(1, '2026-10-02', 'solution'), row(1, '2026-10-06', 'independent')],
      2026,
      10,
    );
    // solution at streak 0 → +1d → due Oct 3; cleared Oct 6
    expect(day(m, 3).dueNotCleared).toBe(true);
    expect(day(m, 5).dueNotCleared).toBe(true);
    expect(day(m, 6).studied).toBe(true);
    expect(day(m, 6).dueNotCleared).toBe(false);
    // independent at streak 1 → +30d → due Nov 5, outside this month
    expect(day(m, 13).dueNotCleared).toBe(false);
    expect(day(m, 31).dueNotCleared).toBe(false);
  });

  it('replays streak ladders per problem independently', () => {
    const m = computeCalendarMonth(
      today,
      [
        row(1, '2026-10-01', 'independent'), // streak 1 → +30d → due Oct 31
        row(1, '2026-10-02', 'hints'), // streak 2 → hints[1] = +7d → due Oct 9
      ],
      2026,
      10,
    );
    // Oct 1 due date is overridden by the Oct 2 attempt → no pending on Oct 8
    expect(day(m, 8).dueNotCleared).toBe(false);
    expect(day(m, 9).dueNotCleared).toBe(true);
    expect(day(m, 15).dueNotCleared).toBe(true);
  });

  it('flags a failed problem as due the next day', () => {
    const m = computeCalendarMonth(today, [row(2, '2026-10-02', 'fail')], 2026, 10);
    expect(day(m, 2).dueNotCleared).toBe(false);
    expect(day(m, 3).dueNotCleared).toBe(true);
  });

  it('never flags same-day re-attempts as pending', () => {
    const m = computeCalendarMonth(
      today,
      [row(1, '2026-10-02', 'fail'), row(1, '2026-10-02', 'independent')],
      2026,
      10,
    );
    // first attempt due Oct 3, cleared the same day by the re-attempt → no pending on Oct 3
    expect(day(m, 3).dueNotCleared).toBe(false);
    // independent at streak 0 → due Oct 9
    expect(day(m, 9).dueNotCleared).toBe(true);
  });

  it('builds a Monday-first grid', () => {
    // Oct 1 2026 is a Thursday → 3 leading blanks
    const m = computeCalendarMonth(today, [], 2026, 10);
    expect(m.leadingBlanks).toBe(3);
    expect(m.days).toHaveLength(31);
    expect(m.label).toBe('October 2026');
  });
});

describe('monthOf', () => {
  it('parses year and month', () => {
    expect(monthOf('2026-10-16')).toEqual({ year: 2026, month: 10 });
  });
});
