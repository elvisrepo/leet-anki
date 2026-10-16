import { describe, expect, it } from 'vitest';
import { computeStreaks } from '../lib/streaks';

const TODAY = '2026-10-16';

describe('computeStreaks', () => {
  it('returns zeros for no activity', () => {
    expect(computeStreaks([], TODAY)).toEqual({ current: 0, best: 0 });
  });

  it('counts a run ending today', () => {
    const dates = ['2026-10-14', '2026-10-15', '2026-10-16'];
    expect(computeStreaks(dates, TODAY)).toEqual({ current: 3, best: 3 });
  });

  it('tolerates an empty today without breaking the streak', () => {
    const dates = ['2026-10-13', '2026-10-14', '2026-10-15'];
    expect(computeStreaks(dates, TODAY).current).toBe(3);
  });

  it('breaks the streak after a full missed day', () => {
    const dates = ['2026-10-13', '2026-10-14'];
    expect(computeStreaks(dates, TODAY)).toEqual({ current: 0, best: 2 });
  });

  it('keeps the best historical run separate from current', () => {
    const dates = [
      '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
      '2026-10-15', '2026-10-16',
    ];
    expect(computeStreaks(dates, TODAY)).toEqual({ current: 2, best: 4 });
  });

  it('handles month and year boundaries', () => {
    const dates = ['2026-10-30', '2026-10-31', '2026-11-01'];
    expect(computeStreaks(dates, '2026-11-01')).toEqual({ current: 3, best: 3 });

    const dates2 = ['2025-12-31', '2026-01-01'];
    expect(computeStreaks(dates2, '2026-01-01')).toEqual({ current: 2, best: 2 });
  });

  it('deduplicates multiple attempts on the same day', () => {
    const dates = ['2026-10-16', '2026-10-16', '2026-10-15', '2026-10-15'];
    expect(computeStreaks(dates, TODAY)).toEqual({ current: 2, best: 2 });
  });
});
