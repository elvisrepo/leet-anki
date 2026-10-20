import { describe, expect, it } from 'vitest';

/**
 * DB-backed round-trip test (T304 acceptance).
 * Skips automatically when DATABASE_URL is not set (CI), so run it with:
 *   DATABASE_URL=postgres://leet:leet@localhost:5433/leet_anki pnpm vitest run tests/backup-roundtrip.test.ts
 *
 * The test restores the original state in a finally block, so it is safe to re-run.
 */
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('export → wipe → import round trip', () => {
  it('reproduces identical state', async () => {
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');

    const first = await getExportPayload();

    try {
      const { db } = await import('../lib/db/client');
      const { attempts, progress } = await import('../lib/db/schema');
      await db.delete(attempts);
      await db.delete(progress);

      const wiped = await getExportPayload();
      expect(wiped.progress).toHaveLength(0);
      expect(wiped.attempts).toHaveLength(0);

      const result = await applyImportPayload(first);
      expect(result.progress).toBe(first.progress.length);
      expect(result.attempts).toBe(first.attempts.length);
      expect(result.skippedSlugs).toEqual([]);

      const second = await getExportPayload();
      expect(second.progress).toEqual(first.progress);
      expect(second.attempts).toEqual(first.attempts);
      expect(second.settings).toEqual(first.settings);
    } finally {
      await applyImportPayload(first);
    }
  });

  it('restores design boards when the backup contains them', async () => {
    const { getExportPayload, applyImportPayload, saveDesignBoard, getProblemDetail } = await import(
      '../lib/queries'
    );
    const { db } = await import('../lib/db/client');
    const { designBoards, problems } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');

    const first = await getExportPayload();
    const boardsBefore = first.designBoards ?? [];
    const scene = {
      type: 'excalidraw',
      version: 2,
      source: 'test',
      elements: [{ id: 'rect-roundtrip', type: 'rectangle' }],
    };

    const [designProblem] = await db
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .where(eq(problems.track, 'design'))
      .limit(1);
    expect(designProblem).toBeTruthy();
    const hadBoard = boardsBefore.some((b) => b.problemSlug === designProblem.slug);

    try {
      await saveDesignBoard(designProblem.id, scene);

      const withBoard = await getExportPayload();
      const boards = withBoard.designBoards ?? [];
      expect(boards).toHaveLength(boardsBefore.length + (hadBoard ? 0 : 1));
      const savedBoard = boards.find((b) => b.problemSlug === designProblem.slug);
      expect(savedBoard?.scene).toEqual(scene);

      await db.delete(designBoards);
      const wiped = await getProblemDetail(designProblem.slug);
      expect(wiped?.boardScene ?? null).toBeNull();

      const result = await applyImportPayload(withBoard);
      expect(result.boards).toBe(boards.length);
      expect(result.skippedSlugs).toEqual([]);

      const restored = await getProblemDetail(designProblem.slug);
      expect(restored?.boardScene).toEqual(scene);
    } finally {
      await db.delete(designBoards);
      await applyImportPayload(first);
    }
  });

  it('leaves existing boards untouched when the backup predates them', async () => {
    const { getExportPayload, applyImportPayload, saveDesignBoard, getProblemDetail } = await import(
      '../lib/queries'
    );
    const { db } = await import('../lib/db/client');
    const { problems, designBoards } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');

    const first = await getExportPayload();
    const legacy = { ...first };
    delete (legacy as { designBoards?: unknown }).designBoards;

    const [designProblem] = await db
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .where(eq(problems.track, 'design'))
      .limit(1);

    try {
      const scene = {
        type: 'excalidraw',
        version: 2,
        elements: [{ id: 'rect-legacy', type: 'rectangle' }],
      };
      await saveDesignBoard(designProblem.id, scene);

      const result = await applyImportPayload(legacy);
      expect(result.boards).toBeUndefined();

      const stillThere = await getProblemDetail(designProblem.slug);
      expect(stillThere?.boardScene).toEqual(scene);
    } finally {
      await db.delete(designBoards);
      await applyImportPayload(first);
    }
  });

  it('round-trips audio attached to an attempt', async () => {
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { db } = await import('../lib/db/client');
    const { attemptRecordings, attempts, problems } = await import('../lib/db/schema');

    const first = await getExportPayload();
    const [problem] = await db
      .select({ id: problems.id })
      .from(problems)
      .orderBy(problems.id)
      .limit(1);
    const bytes = Buffer.from('round-trip-audio-bytes');
    const attemptedAt = new Date('2026-01-03T04:05:06.000Z');

    try {
      const [attempt] = await db
        .insert(attempts)
        .values({
          problemId: problem.id,
          attemptedAt,
          studyDate: '2026-01-03',
          outcome: 'independent',
          notes: 'audio-roundtrip-test',
        })
        .returning({ id: attempts.id });
      await db.insert(attemptRecordings).values({
        problemId: problem.id,
        attemptId: attempt.id,
        mimeType: 'audio/webm;codecs=opus',
        durationSeconds: 45,
        bytes,
      });

      const withAudio = await getExportPayload();
      const exported = withAudio.attempts.find((row) => row.notes === 'audio-roundtrip-test');
      expect(exported?.audio).toMatchObject({
        mimeType: 'audio/webm;codecs=opus',
        durationSeconds: 45,
      });
      expect(Buffer.from(exported!.audio!.bytes, 'base64').equals(bytes)).toBe(true);

      const result = await applyImportPayload(withAudio);
      expect(result.attempts).toBe(withAudio.attempts.length);

      const second = await getExportPayload();
      const restored = second.attempts.find((row) => row.notes === 'audio-roundtrip-test');
      expect(restored?.audio).toMatchObject({
        mimeType: 'audio/webm;codecs=opus',
        durationSeconds: 45,
      });
      expect(Buffer.from(restored!.audio!.bytes, 'base64').equals(bytes)).toBe(true);
    } finally {
      await applyImportPayload(first);
    }
  });

  it('removes local video files when a backup is imported', async () => {
    const { randomUUID } = await import('node:crypto');
    const { existsSync } = await import('node:fs');
    const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { db } = await import('../lib/db/client');
    const { attemptRecordings, problems } = await import('../lib/db/schema');

    const first = await getExportPayload();
    const directory = await mkdtemp(join(tmpdir(), 'leet-anki-import-'));
    const previousDirectory = process.env.ATTEMPT_RECORDING_DIR;
    process.env.ATTEMPT_RECORDING_DIR = directory;
    const fileName = `${randomUUID()}.webm`;
    const filePath = join(directory, fileName);

    try {
      await writeFile(filePath, Buffer.from('local-video'));
      const [problem] = await db
        .select({ id: problems.id })
        .from(problems)
        .orderBy(problems.id)
        .limit(1);
      await db.insert(attemptRecordings).values({
        problemId: problem.id,
        mimeType: 'video/webm;codecs=vp9,opus',
        durationSeconds: 4,
        fileName,
        byteSize: 10,
      });

      await applyImportPayload(first);
      expect(existsSync(filePath)).toBe(false);
      const remaining = await db
        .select({ fileName: attemptRecordings.fileName })
        .from(attemptRecordings);
      expect(remaining.some((row) => row.fileName === fileName)).toBe(false);
    } finally {
      await applyImportPayload(first);
      if (previousDirectory === undefined) delete process.env.ATTEMPT_RECORDING_DIR;
      else process.env.ATTEMPT_RECORDING_DIR = previousDirectory;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('round-trips journal entries and image assets with remapped asset ids', async () => {
    const {
      getExportPayload,
      applyImportPayload,
      createJournalEntry,
      createJournalAsset,
      getJournalEntry,
      listJournalEntries,
      getJournalAsset,
    } = await import('../lib/queries');
    const { newTextBlock, newImageBlock } = await import('../lib/journal');
    const { db } = await import('../lib/db/client');
    const { journalEntries, journalAssets } = await import('../lib/db/schema');

    const first = await getExportPayload();
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x10]);
    const assetId = await createJournalAsset('image/png', bytes);
    await createJournalEntry({
      entryDate: '2026-10-18',
      title: 'backup roundtrip test',
      blocks: [newTextBlock('hello backup'), newImageBlock(assetId)],
    });

    try {
      const withJournal = await getExportPayload();
      expect(withJournal.journalEntries?.some((e) => e.title === 'backup roundtrip test')).toBe(
        true,
      );
      expect(withJournal.journalAssets?.[String(assetId)]?.mimeType).toBe('image/png');

      await db.delete(journalEntries);
      await db.delete(journalAssets);

      const result = await applyImportPayload(withJournal);
      expect(result.journalEntries).toBe(withJournal.journalEntries?.length);

      const imported = (await listJournalEntries()).find(
        (e) => e.title === 'backup roundtrip test',
      );
      expect(imported).toBeTruthy();
      const full = await getJournalEntry(imported!.id);
      expect(full?.blocks[0]).toMatchObject({ type: 'text', text: 'hello backup' });
      const imageBlock = full!.blocks[1];
      expect(imageBlock.type).toBe('image');
      if (imageBlock.type === 'image') {
        expect(imageBlock.assetId).not.toBe(assetId);
        const asset = await getJournalAsset(imageBlock.assetId);
        expect(asset?.mimeType).toBe('image/png');
        expect(Buffer.from(asset!.bytes).equals(bytes)).toBe(true);
      }
    } finally {
      await db.delete(journalEntries);
      await db.delete(journalAssets);
      await applyImportPayload(first);
    }
  });
});
