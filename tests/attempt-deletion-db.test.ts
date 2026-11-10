import { expect, it } from 'vitest';

it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('deletes attempts, replays scheduling, cleans recordings, and preserves independent work', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, attempts, progress, settings, attemptRecordings, learningMistakes, attemptInsights } = await import('../lib/db/schema');
  const { deleteStoredAttempt } = await import('../lib/attempt-deletion');
  const { newRecordingFileName, saveRecordingStream, openRecordingFile } = await import('../lib/recording-storage');
  const { eq } = await import('drizzle-orm');
  try {
    const [topic] = await db.insert(topics).values({ slug: 'deletion-test', name: 'Deletion', sortOrder: 1 }).returning();
    const [problem, other] = await db.insert(problems).values(['delete-attempt', 'other-attempt'].map((slug, i) => ({ slug, title: slug, difficulty: 'easy' as const, topicId: topic.id, orderInTopic: i, leetcodeUrl: 'https://example.com' }))).returning();
    await db.insert(settings).values({ id: 1, scheduler: 'ladder' }).onConflictDoUpdate({ target: settings.id, set: { scheduler: 'ladder' } });
    const [first, duplicate, hints, fail] = await db.insert(attempts).values((['independent', 'independent', 'hints', 'fail'] as const).map((outcome, i) => ({ problemId: problem.id, outcome, studyDate: `2026-11-0${3 + i}`, attemptedAt: new Date(`2026-11-0${3 + i}T12:00:00Z`), code: `snapshot ${i}` }))).returning();
    const [unrelated] = await db.insert(attempts).values({ problemId: other.id, outcome: 'hints', studyDate: '2026-11-03' }).returning();
    await db.insert(progress).values({ problemId: problem.id, totalAttempts: 4, keyInsight: 'Keep insight', commonMistake: 'Keep mistake', notes: 'Keep notes', notesFormat: 'markdown' });
    const fileName = newRecordingFileName('video/webm');
    const bytes = new Uint8Array([1, 2, 3]);
    await saveRecordingStream(new Blob([bytes]).stream(), fileName, bytes.length);
    const [recording] = await db.insert(attemptRecordings).values({ problemId: problem.id, attemptId: duplicate.id, fileName, mimeType: 'video/webm', durationSeconds: 10 }).returning();
    const mistakeId = crypto.randomUUID();
    await db.insert(learningMistakes).values({ id: mistakeId, problemId: problem.id, attemptId: duplicate.id, category: 'implementation', description: 'Keep captured mistake', followUp: '' });
    await db.insert(attemptInsights).values({ id: crypto.randomUUID(), attemptId: duplicate.id, model: 'test', fingerprint: 'test', input: {} as never });
    const remove = (attemptId: number) => deleteStoredAttempt({ attemptId, problemId: problem.id });
    expect(await deleteStoredAttempt({ attemptId: -1, problemId: problem.id })).toMatchObject({ ok: false });
    expect(await deleteStoredAttempt({ attemptId: duplicate.id, problemId: other.id })).toMatchObject({ ok: false });
    expect(await remove(duplicate.id)).toEqual({ ok: true });
    expect(await remove(duplicate.id)).toMatchObject({ ok: false });
    expect(await openRecordingFile(fileName)).toBeNull();
    expect(await db.select().from(attemptRecordings).where(eq(attemptRecordings.id, recording.id))).toHaveLength(0);
    expect(await db.select().from(attemptInsights).where(eq(attemptInsights.attemptId, duplicate.id))).toHaveLength(0);
    expect((await db.select().from(learningMistakes).where(eq(learningMistakes.id, mistakeId)))[0]).toMatchObject({ attemptId: null, description: 'Keep captured mistake' });
    const read = async () => (await db.select().from(progress).where(eq(progress.problemId, problem.id)))[0];
    expect(await read()).toMatchObject({ totalAttempts: 3, successStreak: 0, status: 'solved', solvedAt: first.attemptedAt, firstAttemptAt: first.attemptedAt, lastAttemptAt: fail.attemptedAt, nextReviewDate: '2026-11-07', lastOutcome: 'fail', notes: 'Keep notes', notesFormat: 'markdown', keyInsight: 'Keep insight', commonMistake: 'Keep mistake' });
    expect(await remove(fail.id)).toEqual({ ok: true });
    expect(await read()).toMatchObject({ totalAttempts: 2, successStreak: 2, nextReviewDate: '2026-11-12', lastOutcome: 'hints' });
    expect(await remove(first.id)).toEqual({ ok: true });
    expect(await read()).toMatchObject({ totalAttempts: 1, successStreak: 1, status: 'attempted', solvedAt: null, nextReviewDate: '2026-11-07' });
    expect(await remove(hints.id)).toEqual({ ok: true });
    expect(await read()).toMatchObject({ totalAttempts: 0, successStreak: 0, status: 'not_started', firstAttemptAt: null, lastAttemptAt: null, solvedAt: null, nextReviewDate: null, lastOutcome: null, notes: 'Keep notes' });
    expect((await db.select().from(attempts).where(eq(attempts.id, unrelated.id)))[0]).toEqual(unrelated);

    await db.update(settings).set({ scheduler: 'sm2' }).where(eq(settings.id, 1));
    const sm2Attempts = await db.insert(attempts).values([3, 4, 5].map(day => ({ problemId: problem.id, outcome: 'independent' as const, studyDate: `2026-11-0${day}`, attemptedAt: new Date(`2026-11-0${day}T12:00:00Z`) }))).returning();
    expect(await remove(sm2Attempts[1].id)).toEqual({ ok: true });
    expect(await read()).toMatchObject({ totalAttempts: 2, status: 'solved', successStreak: 2, easeFactor: expect.closeTo(2.7), intervalDays: 6, repetitions: 2, nextReviewDate: '2026-11-11' });
  } finally { await closeDb(); }
});
