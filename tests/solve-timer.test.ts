import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMER_MINUTES,
  MAX_TIMER_SECONDS,
  TIMER_PRESETS,
  formatDurationLabel,
  formatTimerClock,
  isTimerExpired,
  parseStoredTimer,
  remainingSeconds,
  timerElapsedSeconds,
  timerStorageKey,
  type StoredTimer,
} from '../lib/solve-timer';

const START = 1_700_000_000_000;
const timer = (durationSeconds: number, keepGoingAt: number | null = null): StoredTimer => ({
  durationSeconds,
  startedAt: START,
  keepGoingAt,
});

describe('solve timer', () => {
  it('offers the requested presets and defaults to 20 minutes', () => {
    expect([...TIMER_PRESETS]).toEqual([15, 20, 30]);
    expect(DEFAULT_TIMER_MINUTES).toBe(20);
    expect(timerStorageKey(42)).toBe('leetanki:solve-timer:42');
  });

  it('formats countdowns and overtime with an hours field when needed', () => {
    expect(formatTimerClock(0)).toBe('0:00');
    expect(formatTimerClock(65)).toBe('1:05');
    expect(formatTimerClock(900)).toBe('15:00');
    expect(formatTimerClock(3600)).toBe('1:00:00');
    expect(formatTimerClock(3661)).toBe('1:01:01');
    expect(formatTimerClock(-5)).toBe('0:00');
  });

  it('formats completed attempt durations compactly', () => {
    expect(formatDurationLabel(0)).toBe('0s');
    expect(formatDurationLabel(-5)).toBe('0s');
    expect(formatDurationLabel(Number.NaN)).toBe('0s');
    expect(formatDurationLabel(45)).toBe('45s');
    expect(formatDurationLabel(60)).toBe('1m');
    expect(formatDurationLabel(646)).toBe('10m 46s');
    expect(formatDurationLabel(3600)).toBe('1h 00m');
    expect(formatDurationLabel(3661)).toBe('1h 01m');
  });

  it('counts down from the stored start and clamps at zero', () => {
    const t = timer(1200);
    expect(remainingSeconds(t, START)).toBe(1200);
    expect(remainingSeconds(t, START + 1_200)).toBe(1199);
    expect(remainingSeconds(t, START + 599_500)).toBe(601);
    expect(remainingSeconds(t, START + 1200 * 1000)).toBe(0);
    expect(remainingSeconds(t, START + 99_000_000)).toBe(0);
    expect(isTimerExpired(t, START + 1_199_999)).toBe(false);
    expect(isTimerExpired(t, START + 1_200_000)).toBe(true);
  });

  it('caps unconfirmed runovers at the selected duration', () => {
    const t = timer(1200);
    expect(timerElapsedSeconds(t, START + 300_000, null)).toBe(300);
    expect(timerElapsedSeconds(t, START + 3_600_000, null)).toBe(1200);
  });

  it('adds overtime only after Keep going', () => {
    const t = timer(1200);
    const keepGoingAt = START + 1_200_000;
    expect(timerElapsedSeconds(t, keepGoingAt, keepGoingAt)).toBe(1200);
    expect(timerElapsedSeconds(t, keepGoingAt + 93_000, keepGoingAt)).toBe(1293);
    expect(timerElapsedSeconds(t, keepGoingAt + 93_000, keepGoingAt)).toBeLessThanOrEqual(
      MAX_TIMER_SECONDS,
    );
  });

  it('parses valid persisted timers and rejects malformed ones', () => {
    const raw = JSON.stringify(timer(900));
    expect(parseStoredTimer(raw, START + 1000)).toEqual(timer(900));
    expect(parseStoredTimer(null)).toBeNull();
    expect(parseStoredTimer('not json')).toBeNull();
    expect(parseStoredTimer('null')).toBeNull();
    expect(parseStoredTimer(JSON.stringify({ startedAt: START }))).toBeNull();
    expect(parseStoredTimer(JSON.stringify({ durationSeconds: 0, startedAt: START }))).toBeNull();
    expect(
      parseStoredTimer(JSON.stringify({ durationSeconds: MAX_TIMER_SECONDS + 1, startedAt: START })),
    ).toBeNull();
    expect(parseStoredTimer(JSON.stringify({ durationSeconds: 900, startedAt: 0 }))).toBeNull();
    expect(
      parseStoredTimer(JSON.stringify({ durationSeconds: 900, startedAt: START + 600_000 }), START),
    ).toBeNull();
    expect(parseStoredTimer(JSON.stringify(timer(900, START + 900_000)), START + 900_000)).toEqual(
      timer(900, START + 900_000),
    );
    expect(
      parseStoredTimer(JSON.stringify(timer(900, START - 1)), START + 900_000),
    ).toBeNull();
  });
});
