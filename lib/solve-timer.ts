export const TIMER_PRESETS = [15, 20, 30] as const;
export const DEFAULT_TIMER_MINUTES = 20;
export const MAX_TIMER_SECONDS = 24 * 60 * 60;

export interface StoredTimer {
  durationSeconds: number;
  startedAt: number;
  keepGoingAt: number | null;
}

export function timerStorageKey(problemId: number): string {
  return `leetanki:solve-timer:${problemId}`;
}

export function parseStoredTimer(raw: string | null, now = Date.now()): StoredTimer | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { durationSeconds, startedAt } = data as Record<string, unknown>;
  if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds)) return null;
  if (durationSeconds <= 0 || durationSeconds > MAX_TIMER_SECONDS) return null;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || startedAt <= 0) return null;
  if (startedAt > now + 5 * 60_000) return null;
  const rawKeepGoing = (data as Record<string, unknown>).keepGoingAt;
  let keepGoingAt: number | null = null;
  if (rawKeepGoing !== undefined && rawKeepGoing !== null) {
    if (
      typeof rawKeepGoing !== 'number' ||
      !Number.isFinite(rawKeepGoing) ||
      rawKeepGoing < startedAt ||
      rawKeepGoing > now + 5 * 60_000
    ) {
      return null;
    }
    keepGoingAt = Math.round(rawKeepGoing);
  }
  return {
    durationSeconds: Math.max(1, Math.round(durationSeconds)),
    startedAt: Math.round(startedAt),
    keepGoingAt,
  };
}

export function remainingSeconds(timer: StoredTimer, now: number): number {
  const remainingMs = timer.durationSeconds * 1000 - (now - timer.startedAt);
  return Math.max(0, Math.ceil(remainingMs / 1000));
}

export function isTimerExpired(timer: StoredTimer, now: number): boolean {
  return now - timer.startedAt >= timer.durationSeconds * 1000;
}

export function timerElapsedSeconds(
  timer: StoredTimer,
  now: number,
  keepGoingAt: number | null,
): number {
  if (keepGoingAt !== null) {
    const overtime = Math.max(0, Math.floor((now - keepGoingAt) / 1000));
    return Math.min(MAX_TIMER_SECONDS, timer.durationSeconds + overtime);
  }
  const spent = Math.max(0, Math.floor((now - timer.startedAt) / 1000));
  return Math.min(timer.durationSeconds, spent);
}

export function formatTimerClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Compact human label for a completed attempt, e.g. "10m 46s" or "1h 05m". */
export function formatDurationLabel(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0s';
  const seconds = Math.round(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return s > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${m}m`;
  return `${s}s`;
}
