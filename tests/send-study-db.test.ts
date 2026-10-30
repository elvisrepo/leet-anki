import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Browser sources use ordinary Study storage', () => {
  it('adds detected sources to a topic and shares its existing notebook without overwriting notes', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, getStudyResource, getStudyUnit, getStudyNotesUnit, saveStudyBlocks } = await import('../lib/study-queries');
    const { studySource } = await import('../lib/study-source');
    const { studySelectionBlocks } = await import('../lib/study-selection-blocks');
    const { eq } = await import('drizzle-orm');
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Distributed systems' });
      await saveStudyBlocks(topic.unitId, { blocks: [{ id: 'existing', type: 'text', text: 'Keep these notes' }], tags: ['replication'] });
      for (const url of ['https://example.com/article', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://docs.google.com/document/d/abc123/edit']) {
        const source = studySource(url, 'Browser source')!;
        const material = await createStudyResource({ kind: source.kind, title: source.title, sourceUrl: source.url, topicId: topic.id });
        const resource = (await getStudyResource(material.id))!, unit = (await getStudyUnit(material.unitId))!;
        expect(resource).toMatchObject({ kind: source.kind, topicId: topic.id });
        const notebook = await getStudyNotesUnit(resource, unit);
        expect(notebook.id).toBe(topic.unitId); expect(notebook.blocks).toEqual([{ id: 'existing', type: 'text', text: 'Keep these notes' }]);
      }
      const selection = studySelectionBlocks({ text: 'Lookup and code', html: '<h2>Lookup</h2><pre><code class="language-python">print(1)</code></pre>' }, 'https://example.com/chat');
      const captured = await createStudyResource({ title: 'Captured chat', kind: 'external', sourceUrl: 'https://example.com/chat', initialBlocks: selection });
      expect((await getStudyUnit(captured.unitId))!.blocks).toEqual(selection);
      const shared = await createStudyResource({ title: 'Shared capture', kind: 'external', sourceUrl: 'https://example.com/chat', topicId: topic.id, initialBlocks: selection });
      const sharedNotes = await getStudyNotesUnit((await getStudyResource(shared.id))!, (await getStudyUnit(shared.unitId))!);
      expect(sharedNotes.blocks).toEqual([{ id: 'existing', type: 'text', text: 'Keep these notes' }, ...selection]);
      await db.update(studyUnits).set({ blocks: Array.from({ length: 200 }, (_, index) => ({ id: `full-${index}`, type: 'text' as const, text: 'Full' })) }).where(eq(studyUnits.id, topic.unitId));
      const before = (await db.select({ id: studyResources.id }).from(studyResources)).length;
      await expect(createStudyResource({ title: 'Overflow', kind: 'external', sourceUrl: 'https://example.com/chat', topicId: topic.id, initialBlocks: selection })).rejects.toThrow('Too many blocks');
      expect((await db.select({ id: studyResources.id }).from(studyResources)).length).toBe(before);
      await db.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, topic.id));
      await expect(createStudyResource({ kind: 'external', title: 'Later page', sourceUrl: 'https://example.com/later', topicId: topic.id })).rejects.toThrow();
    } finally { await closeDb(); }
  });
});
