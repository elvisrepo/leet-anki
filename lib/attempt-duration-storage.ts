import { and, eq, isNull } from 'drizzle-orm';
import { db } from './db/client';
import { attempts } from './db/schema';
import { validAttemptDuration, type AttemptDurationResult } from './attempt-duration';
export async function updateAttemptDuration(input: unknown): Promise<AttemptDurationResult> {
  if (!validAttemptDuration(input)) return { ok: false, error: 'Enter a duration between 0 and 24 hours.' };
  const identity = and(eq(attempts.id, input.attemptId), eq(attempts.problemId, input.problemId));
  const [updated] = await db.update(attempts).set({ durationSeconds: input.durationSeconds }).where(and(identity,
    input.expectedDurationSeconds === null ? isNull(attempts.durationSeconds) : eq(attempts.durationSeconds, input.expectedDurationSeconds),
  )).returning({ durationSeconds: attempts.durationSeconds });
  if (updated) return { ok: true, durationSeconds: updated.durationSeconds };
  const [current] = await db.select({ durationSeconds: attempts.durationSeconds }).from(attempts).where(identity);
  if (!current) return { ok: false, error: 'This attempt is no longer available.' };
  if (current.durationSeconds === input.durationSeconds) return { ok: true, durationSeconds: current.durationSeconds };
  return { ok: false, error: 'This attempt’s time changed elsewhere. Refresh the page and try again.' };
}
