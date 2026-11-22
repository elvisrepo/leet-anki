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
  timerOvertimeSeconds,
  timerStorageKey,
  toggleTimerPause,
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
    expect(timerElapsedSeconds(t, START + 300_000)).toBe(300);
    expect(timerElapsedSeconds(t, START + 3_600_000)).toBe(1200);
  });

  it('adds overtime only after Keep going', () => {
    const keepGoingAt = START + 1_200_000;
    const t = timer(1200, keepGoingAt);
    expect(timerElapsedSeconds(t, keepGoingAt)).toBe(1200);
    expect(timerElapsedSeconds(t, keepGoingAt + 93_000)).toBe(1293);
    expect(timerElapsedSeconds(t, keepGoingAt + MAX_TIMER_SECONDS * 1000)).toBe(MAX_TIMER_SECONDS);
  });

  it('persists a pause past the original deadline and keeps only active time', () => {
    const t = timer(1200);
    const pauseAt = START + 250_500;
    const resumeAt = START + 3_600_000;
    const paused = toggleTimerPause(t, pauseAt);
    expect(parseStoredTimer(JSON.stringify(paused), resumeAt)).toEqual(paused);
    expect(remainingSeconds(paused, resumeAt)).toBe(950);
    expect(isTimerExpired(paused, resumeAt)).toBe(false);
    expect(timerElapsedSeconds(paused, resumeAt)).toBe(250);

    const resumed = toggleTimerPause(paused, resumeAt);
    expect(resumed.pausedAt).toBeUndefined();
    expect(remainingSeconds(resumed, resumeAt)).toBe(950);
    expect(timerElapsedSeconds(resumed, resumeAt + 500)).toBe(251);
    expect(isTimerExpired(resumed, resumeAt + 949_499)).toBe(false);
    expect(isTimerExpired(resumed, resumeAt + 949_500)).toBe(true);
    expect(toggleTimerPause(resumed, resumeAt + 949_500)).toBe(resumed);
  });

  it('freezes overtime and excludes each pause from the logged duration', () => {
    const keepGoingAt = START + 1_201_000;
    const paused = toggleTimerPause(timer(1200, keepGoingAt), keepGoingAt + 3_500);
    const resumed = toggleTimerPause(paused, keepGoingAt + 10_500);
    const pausedAgain = toggleTimerPause(resumed, keepGoingAt + 12_000);
    expect(timerOvertimeSeconds(pausedAgain, keepGoingAt + 23_000)).toBe(5);
    expect(timerElapsedSeconds(pausedAgain, keepGoingAt + 23_000)).toBe(1205);
    const resumedAgain = toggleTimerPause(pausedAgain, keepGoingAt + 23_000);
    expect(timerElapsedSeconds(resumedAgain, keepGoingAt + 25_000)).toBe(1207);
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
