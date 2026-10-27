/** Monotonic active capture time, excluding paused intervals and finalization. */
export class RecordingClock {
  private accumulated = 0;
  private runningSince: number | null = null;
  reset() { this.accumulated = 0; this.runningSince = null; }
  start(now = performance.now()) { this.reset(); this.runningSince = now; }
  pause(now = performance.now()) {
    if (this.runningSince === null) return;
    this.accumulated += Math.max(0, now - this.runningSince);
    this.runningSince = null;
  }
  resume(now = performance.now()) { this.runningSince ??= now; }
  elapsed(now = performance.now()) {
    return this.accumulated + (this.runningSince === null ? 0 : Math.max(0, now - this.runningSince));
  }
}
