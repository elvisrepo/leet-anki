import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Study topic organization in an isolated database', () => {
  it('migrates collections, orders mixed materials, preserves notes/progress, and restores ownership from backups', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'leet-topic-test-')), previous = process.env.STUDY_PDF_DIR;
    process.env.STUDY_PDF_DIR = folder;
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources } = await import('../lib/db/schema');
    const { createStudyResource, getStudyResource, getStudyUnit, saveStudyBlocks, assignStudyMaterial, reorderStudyMaterial, completeStudyMaterial, listStudyResources, listStudyTopicUnits } = await import('../lib/study-queries');
    const { saveStudyPosition, updateStudyTopic } = await import('../app/study/actions');
    const { trashStudyResource, restoreStudyResource, permanentlyDeleteStudyResource } = await import('../lib/study-trash');
    const { saveStudyPdf } = await import('../lib/study-storage');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    try {
      const legacy = await createStudyResource({ title: 'Existing course', topic: 'Existing collection', kind: 'external', sourceUrl: 'https://example.com/old-course' });
      const blocks = [{ id: 'kept-note', type: 'text', text: 'Keep this note and its stable ID.' }];
      await saveStudyBlocks(legacy.unitId, { blocks, tags: ['existing'] });
      const migration = await readFile('drizzle/0027_solid_dreadnoughts.sql', 'utf8');
      // Exercise the real migration's data backfill after seeding legacy rows.
      await db.transaction(async (tx) => { for (const statement of migration.split('--> statement-breakpoint').filter((part) => part.trim() && !part.trim().startsWith('ALTER'))) await tx.execute((await import('drizzle-orm')).sql.raw(statement)); });
      const migrated = (await getStudyResource(legacy.id))!;
      expect(migrated.topicId).toBeTruthy();
      expect((await getStudyResource(migrated.topicId!))?.title).toBe('Existing collection');
      expect((await getStudyUnit(legacy.unitId))?.blocks).toEqual(blocks);

      const topic = await createStudyResource({ title: 'Distributed systems', description: 'Books and experiments', kind: 'topic' });
      expect((await getStudyUnit(topic.unitId))?.title).toBe('Topic notes');
      await saveStudyBlocks(topic.unitId, { blocks: [{ id: 'overview', type: 'text', text: 'Connect replication and consensus.' }], tags: ['systems'] });
      const video = await createStudyResource({ title: 'Replication', kind: 'youtube', topicId: topic.id, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      const bytes = Buffer.from('%PDF-1.4\nTopic test source\n%%EOF\n');
      const pdf = await saveStudyPdf(new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }));
      const book = await createStudyResource({ title: 'Book', kind: 'pdf', topicId: topic.id, ...pdf });
      const sheet = await createStudyResource({ title: 'Comparison', kind: 'google_sheets', topicId: topic.id, sourceUrl: 'https://docs.google.com/spreadsheets/d/private-sheet/edit' });
      await saveStudyPosition(video.unitId, { seconds: 75, videoId: 'dQw4w9WgXcQ' });
      await saveStudyPosition(book.unitId, { page: 2 });
      await saveStudyBlocks(book.unitId, { blocks, tags: ['replication'] });
      await completeStudyMaterial(book.id, true);
      await reorderStudyMaterial(book.id, -1);
      const ordered = (await listStudyResources()).filter((item) => item.topicId === topic.id).sort((a, b) => a.sortOrder! - b.sortOrder!);
      expect(ordered.map((item) => item.id)).toEqual([book.id, video.id, sheet.id]);
      expect(ordered[0].completed).toBe(true);
      const contents = await listStudyTopicUnits(topic.id);
      expect(contents.map((item) => item.id)).toEqual(expect.arrayContaining([topic.unitId, book.unitId, video.unitId, sheet.unitId]));
      expect(contents.every((item) => !('blocks' in item))).toBe(true);
      await expect(assignStudyMaterial(topic.id, migrated.topicId!)).rejects.toThrow('material');
      await expect(assignStudyMaterial(book.id, video.id)).rejects.toThrow('topic');
      await expect(createStudyResource({ title: 'Nested', kind: 'topic', topicId: topic.id })).rejects.toThrow('nested');
      await expect(trashStudyResource(topic.id)).rejects.toThrow('materials');

      await assignStudyMaterial(book.id, migrated.topicId!);
      expect((await getStudyUnit(book.unitId))?.blocks).toEqual(blocks);
      expect((await getStudyUnit(book.unitId))?.lastPage).toBe(2);
      await assignStudyMaterial(book.id, topic.id);
      await assignStudyMaterial(legacy.id, null);
      expect((await getStudyResource(legacy.id))?.topicId).toBeNull();
      expect((await updateStudyTopic(topic.id, 'Data systems', 'A revised description')).ok).toBe(true);

      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      // Force materials before parents to exercise FK-safe restore ordering.
      backup.study.resources.reverse();
      expect(validateExport(backup).ok).toBe(true);
      await applyImportPayload(backup);
      expect((await getStudyResource(topic.id))?.description).toBe('A revised description');
      expect((await getStudyResource(book.id))?.topicId).toBe(topic.id);
      expect((await getStudyResource(book.id))?.completed).toBe(true);
      expect((await getStudyUnit(book.unitId))?.blocks).toEqual(blocks);
      expect((await getStudyUnit(video.unitId))?.lastSeconds).toBe(75);
      const invalid = structuredClone(backup); invalid.study.resources.find((item: { id: string }) => item.id === book.id).topicId = book.id;
      expect(validateExport(invalid).ok).toBe(false);
      await trashStudyResource(migrated.topicId!);
      await expect(assignStudyMaterial(book.id, migrated.topicId!)).rejects.toThrow('topic');
      await restoreStudyResource(migrated.topicId!);
      await trashStudyResource(legacy.id); await permanentlyDeleteStudyResource(legacy.id);
      // Existing notes remain separately addressable throughout membership changes.
      expect((await getStudyUnit(book.unitId))?.id).toBe(book.unitId);
      await db.delete(studyResources);
    } finally {
      await closeDb();
      if (previous === undefined) delete process.env.STUDY_PDF_DIR; else process.env.STUDY_PDF_DIR = previous;
      await rm(folder, { recursive: true, force: true });
    }
  });
});
