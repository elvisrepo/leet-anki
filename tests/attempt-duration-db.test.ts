import { expect, it } from 'vitest';
import { validAttemptDuration } from '../lib/attempt-duration';
it('rejects invalid duration edits', () => {
  const input = { attemptId: 1, problemId: 1, durationSeconds: 60, expectedDurationSeconds: null };
  expect(validAttemptDuration(input)).toBe(true);
  for (const durationSeconds of [-1, 86401, 1.5, NaN, Infinity, '60', undefined]) expect(validAttemptDuration({ ...input, durationSeconds })).toBe(false);
  expect(validAttemptDuration({ ...input, durationSeconds: null })).toBe(true);
  expect(validAttemptDuration({ ...input, attemptId: -1 })).toBe(false);
});
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('corrects time without changing scheduling, recording, or attempt snapshots and rejects stale edits', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, attempts, progress, attemptRecordings } = await import('../lib/db/schema');
  const { updateAttemptDuration } = await import('../lib/attempt-duration-storage');
  const { eq } = await import('drizzle-orm');
  try {
    const [topic] = await db.insert(topics).values({ slug: 'duration-test', name: 'Time', sortOrder: 1 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'duration-test', title: 'Time', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, leetcodeUrl: 'https://example.com' }).returning();
    const [schedule] = await db.insert(progress).values({ problemId: problem.id, totalAttempts: 2, keyInsight: 'Keep me' }).returning();
    const [original] = await db.insert(attempts).values({ problemId: problem.id, outcome: 'hints', studyDate: '2026-11-04', durationSeconds: 1091, code: 'print(1)', notes: 'Snapshot', scene: { elements: [] } }).returning();
    const [recording] = await db.insert(attemptRecordings).values({ problemId: problem.id, attemptId: original.id, mimeType: 'video/webm', durationSeconds: 1091 }).returning();
    const base = { attemptId: original.id, problemId: problem.id };
    expect(await updateAttemptDuration({ ...base, expectedDurationSeconds: 1091, durationSeconds: 2291 })).toEqual({ ok: true, durationSeconds: 2291 });
    expect((await db.select().from(attempts).where(eq(attempts.id, original.id)))[0]).toEqual({ ...original, durationSeconds: 2291 });
    expect((await db.select().from(progress).where(eq(progress.problemId, problem.id)))[0]).toEqual(schedule);
    expect((await db.select().from(attemptRecordings).where(eq(attemptRecordings.id, recording.id)))[0]).toEqual(recording);
    expect(await updateAttemptDuration({ ...base, expectedDurationSeconds: 1091, durationSeconds: 2291 })).toEqual({ ok: true, durationSeconds: 2291 });
    expect(await updateAttemptDuration({ ...base, expectedDurationSeconds: 1091, durationSeconds: 100 })).toMatchObject({ ok: false });
    expect(await updateAttemptDuration({ ...base, problemId: problem.id + 1, expectedDurationSeconds: 2291, durationSeconds: 100 })).toMatchObject({ ok: false });
    expect(await updateAttemptDuration({ ...base, expectedDurationSeconds: 2291, durationSeconds: null })).toEqual({ ok: true, durationSeconds: null });
    expect(await updateAttemptDuration({ ...base, expectedDurationSeconds: null, durationSeconds: 0 })).toEqual({ ok: true, durationSeconds: 0 });
  } finally { await closeDb(); }
});
