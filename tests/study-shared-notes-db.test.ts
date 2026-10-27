import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Shared topic notebooks in an isolated database', () => {
  it('shares one versioned notebook across sources, preserves earlier notes/images, and safely migrates/restores them', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources } = await import('../lib/db/schema');
    const { createStudyResource, getStudyResource, getStudyUnit, getStudyNotesUnit, saveStudyBlocks, editStudyUnit, assignStudyMaterial } = await import('../lib/study-queries');
    const { saveStudyPosition, deleteStudyResource, permanentlyDeleteStudyItem } = await import('../app/study/actions');
    const { getExportPayload, applyImportPayload, createJournalAsset, getJournalAsset } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    const { sql } = await import('drizzle-orm');
    const { knowledgeSnapshot } = await import('../lib/knowledge-index');
    try {
      const topic = await createStudyResource({ title: 'Topic notebook', kind: 'topic' });
      const otherTopic = await createStudyResource({ title: 'Separate topic', kind: 'topic' });
      const a = await createStudyResource({ title: 'Video', kind: 'youtube', topicId: topic.id, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      const b = await createStudyResource({ title: 'Course', kind: 'external', topicId: topic.id, sourceUrl: 'https://example.com/course' });
      const chapter = await editStudyUnit(b.id, { title: 'Another section', parentId: null, pageStart: null, pageEnd: null, sourceUrl: null });
      const c = await createStudyResource({ title: 'Other source', kind: 'external', topicId: otherTopic.id, sourceUrl: 'https://example.com/other' });
      const unfiled = await createStudyResource({ title: 'Unfiled source', kind: 'external', sourceUrl: 'https://example.com/unfiled' });
      const assetId = await createJournalAsset('image/png', Buffer.from([7, 8, 9]));
      const scene = { elements: [{ id: 'picture', type: 'image', fileId: 'file' }], files: { file: { id: 'file', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 } } };
      const earlierA = [{ id: 'same-id', type: 'text', text: 'Earlier video notes' }, { id: 'image', type: 'image', assetId }, { id: 'drawing', type: 'board', scene }];
      const earlierB = [{ id: 'same-id', type: 'text', text: 'Earlier course notes' }];
      await saveStudyBlocks(topic.unitId, { blocks: [{ id: 'existing-topic', type: 'text', text: 'Existing topic explanation' }], tags: ['topic'] });
      await saveStudyBlocks(a.unitId, { blocks: earlierA, tags: ['video'] });
      await saveStudyBlocks(b.unitId, { blocks: earlierB, tags: [] });

      const largeTopic = await createStudyResource({ title: 'Large notebook', kind: 'topic' });
      const largeSource = await createStudyResource({ title: 'Large source', kind: 'external', topicId: largeTopic.id, sourceUrl: 'https://example.com/large' });
      const textBlocks = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `block-${i}`, type: 'text', text: `Text ${i}` }));
      await saveStudyBlocks(largeTopic.unitId, { blocks: textBlocks(180), tags: [] });
      await saveStudyBlocks(largeSource.unitId, { blocks: textBlocks(30), tags: [] });
      const migration = await readFile('drizzle/0028_shared_topic_notes.sql', 'utf8');
      await db.transaction(async (tx) => { for (const statement of migration.split('--> statement-breakpoint')) if (statement.trim()) await tx.execute(sql.raw(statement)); });

      const resolve = async (resourceId: string, unitId: string) => getStudyNotesUnit((await getStudyResource(resourceId))!, (await getStudyUnit(unitId))!);
      const sharedA = await resolve(a.id, a.unitId), sharedB = await resolve(b.id, b.unitId);
      expect(sharedA.id).toBe(topic.unitId); expect(sharedB.id).toBe(sharedA.id);
      expect((await resolve(b.id, chapter)).id).toBe(topic.unitId);
      expect((await resolve(c.id, c.unitId)).id).toBe(otherTopic.unitId);
      expect((await resolve(unfiled.id, unfiled.unitId)).id).toBe(unfiled.unitId);
      expect(sharedA.blocks).toHaveLength(7);
      expect(sharedA.blocks[0]).toMatchObject({ id: 'existing-topic', text: 'Existing topic explanation' });
      expect(new Set(sharedA.blocks.map((block) => block.id)).size).toBe(sharedA.blocks.length);
      expect(sharedA.blocks.find((block) => block.type === 'board')).toMatchObject({ scene });
      expect(sharedA.blocks.find((block) => block.type === 'image')).toMatchObject({ assetId });
      expect((await getStudyUnit(a.unitId))?.blocks).toEqual(earlierA);
      expect((await getStudyUnit(b.unitId))?.blocks).toEqual(earlierB);
      expect((await getStudyUnit(largeTopic.unitId))?.blocks).toHaveLength(180);
      expect((await getStudyUnit(largeSource.unitId))?.blocks).toHaveLength(30);
      const index = await knowledgeSnapshot();
      expect(index.documents.find((doc) => doc.id === `study:${a.unitId}`)?.href).toContain('notes=material');

      const appended = [...sharedA.blocks, { id: 'shared-conclusion', type: 'text', text: 'A conclusion combining both sources' }];
      expect(await saveStudyBlocks(sharedA.id, { blocks: appended, tags: ['topic'] }, sharedA.version)).toBeTruthy();
      expect(await saveStudyBlocks(sharedB.id, { blocks: [], tags: [] }, sharedB.version)).toBeNull();
      const updated = await resolve(b.id, b.unitId);
      expect(updated.blocks).toEqual(appended);
      await saveStudyPosition(a.unitId, { seconds: 85, videoId: 'dQw4w9WgXcQ' });
      expect((await resolve(a.id, a.unitId)).version).toBe(updated.version);
      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      expect(validateExport(backup).ok).toBe(true);
      await applyImportPayload(backup);
      const restored = await resolve(a.id, a.unitId);
      expect(restored.id).toBe(topic.unitId);
      expect(restored.blocks.some((block) => block.id === 'shared-conclusion')).toBe(true);
      const restoredImage = restored.blocks.find((block) => block.type === 'image');
      expect(restoredImage?.type === 'image' && await getJournalAsset(restoredImage.assetId)).toBeTruthy();
      expect((await getStudyUnit(a.unitId))?.lastSeconds).toBe(85);
      expect((await deleteStudyResource(a.id)).ok).toBe(true);
      expect((await permanentlyDeleteStudyItem('material', a.id)).ok).toBe(true);
      expect((await resolve(b.id, b.unitId)).blocks.some((block) => block.id === 'shared-conclusion')).toBe(true);
      expect(restoredImage?.type === 'image' && await getJournalAsset(restoredImage.assetId)).toBeTruthy();
      await assignStudyMaterial(b.id, otherTopic.id);
      expect((await resolve(b.id, b.unitId)).id).toBe(otherTopic.unitId);
      expect((await getStudyUnit(topic.unitId))?.blocks.some((block) => block.id === 'shared-conclusion')).toBe(true);
      await db.delete(studyResources);
    } finally { await closeDb(); }
  });
});
