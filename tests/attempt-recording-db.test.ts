import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('attempt recordings', () => {
  it('creates, reads, and deletes an unattached recording draft', async () => {
    const { db } = await import('../lib/db/client');
    const { problems } = await import('../lib/db/schema');
    const {
      createAttemptRecording,
      deleteAttemptRecordingDraft,
      getAttemptRecording,
    } = await import('../lib/queries');

    const [problem] = await db
      .select({ id: problems.id })
      .from(problems)
      .orderBy(problems.id)
      .limit(1);
    const bytes = Buffer.from('fake-opus-bytes');
    const id = await createAttemptRecording({
      problemId: problem.id,
      mimeType: 'audio/webm;codecs=opus',
      durationSeconds: 123,
      bytes,
    });

    try {
      const recording = await getAttemptRecording(id);
      expect(recording?.mimeType).toBe('audio/webm;codecs=opus');
      expect(recording?.durationSeconds).toBe(123);
      expect(Buffer.from(recording!.bytes!).equals(bytes)).toBe(true);

      expect(await deleteAttemptRecordingDraft(id)).toMatchObject({ id, fileName: null });
      expect(await getAttemptRecording(id)).toBeNull();
      expect(await deleteAttemptRecordingDraft(id)).toBeNull();
    } finally {
      await deleteAttemptRecordingDraft(id);
    }
  });

  it('links a recording to an attempt, exposes it in history and export, and cascades deletes', async () => {
    const { db } = await import('../lib/db/client');
    const {
      attemptRecordings,
      attempts,
      problems,
    } = await import('../lib/db/schema');
    const { getAttemptRecording, getProblemDetail, getExportPayload } = await import(
      '../lib/queries'
    );
    const { eq } = await import('drizzle-orm');

    const [problem] = await db
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .orderBy(problems.id)
      .limit(1);
    const bytes = Buffer.from('attached-audio-bytes');
    const attemptedAt = new Date('2026-01-02T03:04:05.000Z');
    let attemptId: number | null = null;
    let recordingId: number | null = null;

    try {
      const [attempt] = await db
        .insert(attempts)
        .values({
          problemId: problem.id,
          attemptedAt,
          studyDate: '2026-01-02',
          outcome: 'hints',
          notes: 'attempt-recording-test',
        })
        .returning({ id: attempts.id });
      attemptId = attempt.id;

      const [recording] = await db
        .insert(attemptRecordings)
        .values({
          problemId: problem.id,
          attemptId: attempt.id,
          mimeType: 'audio/webm;codecs=opus',
          durationSeconds: 321,
          bytes,
        })
        .returning({ id: attemptRecordings.id });
      recordingId = recording.id;

      const detail = await getProblemDetail(problem.slug);
      const entry = detail?.history.find((row) => row.id === attemptId);
      expect(entry).toMatchObject({
        recordingId,
        recordingDurationSeconds: 321,
        recordingMimeType: 'audio/webm;codecs=opus',
      });

      const exported = await getExportPayload();
      const exportedAttempt = exported.attempts.find(
        (row) => Math.abs(Date.parse(row.attemptedAt) - attemptedAt.getTime()) < 1000,
      );
      expect(exportedAttempt?.audio).toMatchObject({
        mimeType: 'audio/webm;codecs=opus',
        durationSeconds: 321,
      });
      expect(Buffer.from(exportedAttempt!.audio!.bytes, 'base64').equals(bytes)).toBe(true);

      await db.delete(attempts).where(eq(attempts.id, attemptId));
      attemptId = null;
      expect(await getAttemptRecording(recordingId)).toBeNull();
    } finally {
      if (attemptId !== null) await db.delete(attempts).where(eq(attempts.id, attemptId));
      if (recordingId !== null) {
        await db.delete(attemptRecordings).where(eq(attemptRecordings.id, recordingId));
      }
    }
  });

  it('stores video metadata without inline bytes and keeps it out of JSON export', async () => {
    const { randomUUID } = await import('node:crypto');
    const { db } = await import('../lib/db/client');
    const { attemptRecordings, attempts, problems } = await import('../lib/db/schema');
    const {
      createStoredAttemptRecording,
      getAttemptRecording,
      getProblemDetail,
      getExportPayload,
    } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');

    const [problem] = await db
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .orderBy(problems.id)
      .limit(1);
    const attemptedAt = new Date('2026-02-03T04:05:06.000Z');
    const fileName = `${randomUUID()}.webm`;
    let attemptId: number | null = null;

    try {
      const [attempt] = await db
        .insert(attempts)
        .values({
          problemId: problem.id,
          attemptedAt,
          studyDate: '2026-02-03',
          outcome: 'independent',
          notes: 'attempt-video-test',
        })
        .returning({ id: attempts.id });
      attemptId = attempt.id;

      const recordingId = await createStoredAttemptRecording({
        problemId: problem.id,
        mimeType: 'video/webm;codecs=vp9,opus',
        durationSeconds: 456,
        fileName,
        byteSize: 1_234_567,
      });
      await db
        .update(attemptRecordings)
        .set({ attemptId: attempt.id })
        .where(eq(attemptRecordings.id, recordingId));

      const recording = await getAttemptRecording(recordingId);
      expect(recording).toMatchObject({
        mimeType: 'video/webm;codecs=vp9,opus',
        durationSeconds: 456,
        fileName,
        byteSize: 1_234_567,
        bytes: null,
      });

      const detail = await getProblemDetail(problem.slug);
      const entry = detail?.history.find((row) => row.id === attemptId);
      expect(entry).toMatchObject({
        recordingId,
        recordingDurationSeconds: 456,
        recordingMimeType: 'video/webm;codecs=vp9,opus',
      });

      const exported = await getExportPayload();
      const exportedAttempt = exported.attempts.find(
        (row) => Math.abs(Date.parse(row.attemptedAt) - attemptedAt.getTime()) < 1000,
      );
      expect(exportedAttempt?.audio).toBeNull();
    } finally {
      if (attemptId !== null) await db.delete(attempts).where(eq(attempts.id, attemptId));
    }
  });
});
