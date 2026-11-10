import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './db/client';
import { attempts, attemptRecordings, problems, progress, settings } from './db/schema';
import { schedule } from './scheduler';
import { sm2Schedule } from './sm2';
import { deleteRecordingFiles } from './recording-storage';

const identity = z.object({ attemptId: z.number().int().positive(), problemId: z.number().int().positive() });
export type DeleteAttemptResult = { ok: true } | { ok: false; error: string };

/** Replay surviving history while preserving the problem's notes and current workspace. */
export async function deleteStoredAttempt(input: unknown): Promise<DeleteAttemptResult> {
  const parsed = identity.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Invalid attempt.' };
  const { attemptId, problemId } = parsed.data;
  const result = await db.transaction(async tx => {
    // Logging and deletion share this lock, including problems without a progress row.
    await tx.select({ id: problems.id }).from(problems).where(eq(problems.id, problemId)).for('update');
    const [target] = await tx.select({ id: attempts.id }).from(attempts).where(and(eq(attempts.id, attemptId), eq(attempts.problemId, problemId)));
    if (!target) return null;
    const files = await tx.select({ fileName: attemptRecordings.fileName }).from(attemptRecordings).where(eq(attemptRecordings.attemptId, attemptId));
    await tx.delete(attempts).where(eq(attempts.id, attemptId));
    const remaining = await tx.select().from(attempts).where(eq(attempts.problemId, problemId)).orderBy(asc(attempts.attemptedAt), asc(attempts.id));
    const [config] = await tx.select({ scheduler: settings.scheduler }).from(settings).where(eq(settings.id, 1));
    const state = {
      status: 'not_started' as typeof progress.$inferInsert.status,
      firstAttemptAt: remaining[0]?.attemptedAt ?? null,
      lastAttemptAt: remaining.at(-1)?.attemptedAt ?? null,
      solvedAt: null as Date | null,
      nextReviewDate: null as string | null,
      successStreak: 0, totalAttempts: 0,
      lastOutcome: null as typeof progress.$inferInsert.lastOutcome,
      easeFactor: 2.5, intervalDays: 0, repetitions: 0,
    };
    for (const attempt of remaining) {
      if (config?.scheduler === 'sm2') {
        Object.assign(state, sm2Schedule({ state, hasSolvedIndependently: state.solvedAt !== null }, attempt.outcome, attempt.studyDate));
        state.successStreak = attempt.outcome === 'fail' ? 0 : state.successStreak + 1;
      } else {
        const next = schedule({ currentStreak: state.successStreak, hasSolvedIndependently: state.solvedAt !== null, totalAttempts: state.totalAttempts }, attempt.outcome, attempt.studyDate);
        state.status = next.status; state.successStreak = next.successStreak; state.nextReviewDate = next.nextReviewDate;
      }
      state.totalAttempts++;
      state.lastOutcome = attempt.outcome;
      if (attempt.outcome === 'independent' && !state.solvedAt) state.solvedAt = attempt.attemptedAt;
    }
    await tx.insert(progress).values({ problemId, ...state }).onConflictDoUpdate({ target: progress.problemId, set: { ...state, updatedAt: new Date() } });
    return files.map(row => row.fileName);
  });
  if (result === null) return { ok: false, error: 'This attempt is no longer available. Refresh the page.' };
  // The committed deletion remains successful if disk cleanup needs retrying later.
  await deleteRecordingFiles(result).catch(error => console.error('Deleted attempt recording cleanup failed', error));
  return { ok: true };
}
