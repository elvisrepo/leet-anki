import { MAX_TIMER_SECONDS } from './solve-timer';
export type AttemptDurationInput = { attemptId: number; problemId: number; durationSeconds: number | null; expectedDurationSeconds: number | null };
export function validAttemptDuration(value: unknown): value is AttemptDurationInput {
  if (!value || typeof value !== 'object') return false;
  const input = value as AttemptDurationInput;
  return Number.isSafeInteger(input.attemptId) && input.attemptId > 0 && Number.isSafeInteger(input.problemId) && input.problemId > 0
    && (input.durationSeconds === null || Number.isInteger(input.durationSeconds) && input.durationSeconds >= 0 && input.durationSeconds <= MAX_TIMER_SECONDS)
    && (input.expectedDurationSeconds === null || Number.isInteger(input.expectedDurationSeconds) && input.expectedDurationSeconds >= 0 && input.expectedDurationSeconds <= 2147483647);
}
export type AttemptDurationResult = { ok: true; durationSeconds: number | null } | { ok: false; error: string };
