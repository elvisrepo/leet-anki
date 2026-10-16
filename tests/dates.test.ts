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

  it('handles the autumn DST fallback (clocks back)', () => {
    // 2026-11-01 in New York: midnight EDT = 04:00Z; 06:00Z clocks fall back to 01:00 EST
    expect(todayInTz('America/New_York', new Date('2026-11-01T03:30:00Z'))).toBe('2026-10-31');
    expect(todayInTz('America/New_York', new Date('2026-11-01T05:30:00Z'))).toBe('2026-11-01');
    expect(todayInTz('America/New_York', new Date('2026-11-01T06:30:00Z'))).toBe('2026-11-01');
  });

  it('handles the spring DST jump (clocks forward)', () => {
    // 2026-03-08 in New York: 02:00 EST → 03:00 EDT (07:00Z)
    expect(todayInTz('America/New_York', new Date('2026-03-08T06:30:00Z'))).toBe('2026-03-08');
    expect(todayInTz('America/New_York', new Date('2026-03-08T07:30:00Z'))).toBe('2026-03-08');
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

  it('respects timezone offsets for the countdown', () => {
    // 15:30 UTC = 17:30 in Europe/Rome (UTC+2) → 6.5h to local midnight
    const now = new Date('2026-10-16T15:30:00Z');
    expect(msUntilNextMidnight('Europe/Rome', now)).toBe(6.5 * 3600 * 1000);
  });

  it('counts to local midnight across the autumn DST fallback', () => {
    // 21:00 EDT on 2026-11-01 New York (= 2026-11-02T01:00:00Z); local midnight is 2026-11-02T05:00:00Z
    const now = new Date('2026-11-02T01:00:00Z');
    expect(msUntilNextMidnight('America/New_York', now)).toBe(4 * 3600 * 1000);
  });

  it('formats hh:mm:ss', () => {
    expect(formatCountdown(8.5 * 3600 * 1000)).toBe('08:30:00');
    expect(formatCountdown(3661000)).toBe('01:01:01');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});
