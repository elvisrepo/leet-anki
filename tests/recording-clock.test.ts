import { describe, expect, it } from 'vitest';
import { RecordingClock } from '../lib/recording-clock';

describe('active recording duration', () => {
  it('excludes multiple pauses and preserves subsecond capture time', () => {
    const clock = new RecordingClock();
    clock.start(100);
    clock.pause(850);
    expect(clock.elapsed(60_000)).toBe(750);
    clock.resume(60_000);
    clock.pause(61_250);
    clock.resume(90_000);
    expect(clock.elapsed(90_500)).toBe(2500);
    clock.pause(90_500);
    expect(clock.elapsed(999_999)).toBe(2500);
  });
  it('keeps the same duration when stopped while paused and ignores duplicate pause/resume calls', () => {
    const clock = new RecordingClock();
    clock.start(0); clock.resume(500); clock.pause(1500); clock.pause(50_000);
    expect(clock.elapsed(90_000)).toBe(1500);
  });
  it('resets duration for a new recording', () => {
    const clock = new RecordingClock();
    clock.start(0); clock.pause(2500); clock.reset();
    expect(clock.elapsed(3000)).toBe(0);
    clock.start(5000);
    expect(clock.elapsed(5500)).toBe(500);
  });
});
