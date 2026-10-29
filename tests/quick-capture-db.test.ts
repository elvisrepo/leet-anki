import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Quick capture in an isolated database', () => {
  it('atomically saves inbox images, safely appends topic captures, and deduplicates retries', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, journalAssets, studyResources, studyUnits } = await import('../lib/db/schema');
    const { saveQuickCapture, captureTopics } = await import('../lib/quick-capture');
    const { getStudyUnit, saveStudyBlocks } = await import('../lib/study-queries');
    const { eq } = await import('drizzle-orm');
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#332244' } }).png().toBuffer();
    const input = { id: randomUUID(), title: '', text: 'Remember this https://example.com', topicId: '', image: { mime: 'image/png', bytes: png } };
    try {
      await expect(saveQuickCapture({ ...input, text: '', image: undefined })).rejects.toThrow('Add some text');
      await expect(saveQuickCapture({ ...input, image: { mime: 'image/png', bytes: Buffer.from('invalid image') } })).rejects.toThrow('cannot be read');
      const href = await saveQuickCapture(input);
      expect(href).toBe(`/notes/${input.id}`);
      expect(await saveQuickCapture(input)).toBe(href);
      await expect(saveQuickCapture({ ...input, text: 'Changed after an interrupted response' })).rejects.toThrow('different content');
      const [note] = await db.select().from(knowledgeNotes).where(eq(knowledgeNotes.id, input.id));
      expect(note.folder).toBe('Inbox'); expect(note.blocks).toHaveLength(2);
      expect(note.blocks[0]).toMatchObject({ type: 'text', text: input.text });
      const assets = await db.select().from(journalAssets); expect(assets).toHaveLength(1); expect(assets[0].bytes.equals(png)).toBe(true);

      const topicId = randomUUID(), unitId = randomUUID();
      await db.insert(studyResources).values({ id: topicId, title: 'Distributed systems', kind: 'topic' });
      await db.insert(studyUnits).values({ id: unitId, resourceId: topicId, title: 'Topic notebook', blocks: [{ id: 'original', type: 'text', text: 'Keep this' }] });
      expect(await captureTopics()).toEqual([{ id: topicId, title: 'Distributed systems' }]);
      const before = await getStudyUnit(unitId);
      const topicCapture = { ...input, id: randomUUID(), topicId, image: undefined };
      const second = { ...topicCapture, id: randomUUID(), text: 'Second idea' };
      const links = await Promise.all([saveQuickCapture(topicCapture), saveQuickCapture(second), saveQuickCapture(topicCapture)]);
      expect(links[0]).toBe(links[2]);
      const saved = (await getStudyUnit(unitId))!;
      expect(saved.blocks).toHaveLength(3); expect(saved.blocks[0]).toMatchObject({ id: 'original', text: 'Keep this' });
      expect(saved.blocks.filter(block => block.id === `capture-${topicCapture.id}`)).toHaveLength(1);
      expect(await saveStudyBlocks(unitId, { blocks: before!.blocks, tags: [] }, before!.version)).toBeNull();
      await db.update(studyUnits).set({ blocks: Array.from({ length: 200 }, (_, i) => ({ id: `full-${i}`, type: 'text' as const, text: 'Full' })) }).where(eq(studyUnits.id, unitId));
      await expect(saveQuickCapture({ ...input, id: randomUUID(), topicId })).rejects.toThrow('Too many blocks');
      expect(await db.select().from(journalAssets)).toHaveLength(1); // Image insert rolled back with overflow.
      await db.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, topicId));
      expect(await captureTopics()).toEqual([]);
      await expect(saveQuickCapture({ ...topicCapture, id: randomUUID() })).rejects.toThrow('deleted');
    } finally { await closeDb(); }
  });
});
