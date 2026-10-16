import { describe, expect, it } from 'vitest';
import {
  addDaysStr,
  daysBetween,
  formatCountdown,
  isDue,
  isOverdue,
  msUntilNextMidnight,
  relativeDayLabel,
  todayInTz,
} from '../lib/dates';

describe('todayInTz', () => {
  it('resolves the local calendar date per timezone', () => {
    const now = new Date('2026-10-16T06:00:00Z');
    expect(todayInTz('UTC', now)).toBe('2026-10-16');
    expect(todayInTz('America/Los_Angeles', now)).toBe('2026-10-15');
    expect(todayInTz('Asia/Tokyo', now)).toBe('2026-10-16');
  });

  it('handles the exact midnight boundary', () => {
    const justBefore = new Date('2026-10-16T06:59:59Z');
    const justAfter = new Date('2026-10-16T07:00:00Z');
    expect(todayInTz('America/Los_Angeles', justBefore)).toBe('2026-10-15');
    expect(todayInTz('America/Los_Angeles', justAfter)).toBe('2026-10-16');
  });
});

describe('addDaysStr', () => {
  it('crosses month and year boundaries', () => {
    expect(addDaysStr('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDaysStr('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDaysStr('2026-10-16', 90)).toBe('2027-01-14');
  });
});

describe('daysBetween', () => {
  it('returns calendar-day differences', () => {
    expect(daysBetween('2026-10-16', '2026-10-16')).toBe(0);
    expect(daysBetween('2026-10-16', '2026-10-19')).toBe(3);
    expect(daysBetween('2026-10-16', '2026-10-15')).toBe(-1);
  });
});

describe('isDue / isOverdue', () => {
  const today = '2026-10-16';
  it('handles null, future, today, past', () => {
    expect(isDue(null, today)).toBe(false);
    expect(isDue('2026-10-17', today)).toBe(false);
    expect(isDue('2026-10-16', today)).toBe(true);
    expect(isDue('2026-10-15', today)).toBe(true);

    expect(isOverdue(null, today)).toBe(false);
    expect(isOverdue('2026-10-16', today)).toBe(false);
    expect(isOverdue('2026-10-15', today)).toBe(true);
  });
});

describe('relativeDayLabel', () => {
  const today = '2026-10-16';
  it('labels days relative to today', () => {
    expect(relativeDayLabel(null, today)).toBe('—');
    expect(relativeDayLabel('2026-10-16', today)).toBe('Today');
    expect(relativeDayLabel('2026-10-17', today)).toBe('Tomorrow');
    expect(relativeDayLabel('2026-10-19', today)).toBe('in 3d');
    expect(relativeDayLabel('2026-10-14', today)).toBe('2d overdue');
  });
});

describe('countdown helpers', () => {
  it('computes ms until next midnight in UTC', () => {
    const now = new Date('2026-10-16T15:30:00Z');
    expect(msUntilNextMidnight('UTC', now)).toBe(8.5 * 3600 * 1000);
  });

  it('formats hh:mm:ss', () => {
    expect(formatCountdown(8.5 * 3600 * 1000)).toBe('08:30:00');
    expect(formatCountdown(3661000)).toBe('01:01:01');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});
