import { describe, expect, it } from 'vitest';
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('global search using the persistent index', () => {
  it('ranks title matches, finds document bodies across types, limits payloads, and excludes Trash', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, journalEntries, studyResources, topics, problems } = await import('../lib/db/schema');
    const { searchKnowledgeResults, searchKnowledge } = await import('../lib/knowledge-index');
    const { createJournalEntry, deleteJournalEntry } = await import('../lib/queries');
    const { createStudyResource, saveStudyBlocks } = await import('../lib/study-queries');
    const { eq, inArray } = await import('drizzle-orm');
    const prefix = 'GlobalSearch' + crypto.randomUUID().replaceAll('-', '');
    const noteId = crypto.randomUUID(), bodyId = crypto.randomUUID(), bulk = Array.from({ length: 25 }, () => crypto.randomUUID());
    let journalId: number | undefined, resourceId: string | undefined, topicId: number | undefined;
    try {
      await db.insert(knowledgeNotes).values([{ id: noteId, title: prefix, folder: 'Systems', tags: ['search'], blocks: [] }, { id: bodyId, title: 'Body only match', blocks: [{ id: 'text', type: 'text', text: 'Intro '.repeat(100) + prefix + ' bodyneedle 100% a_b literal' }] }]);
      journalId = await createJournalEntry({ entryDate: '2026-10-25', title: prefix + ' Journal', blocks: [] });
      const study = await createStudyResource({ title: prefix + ' Book', kind: 'external', sourceUrl: 'https://example.com/course' }); resourceId = study.id;
      await saveStudyBlocks(study.unitId, { blocks: [{ id: 'text', type: 'text', text: 'bodyneedle study content' }], tags: [] });
      const [topic] = await db.insert(topics).values({ slug: prefix, name: prefix, sortOrder: 0 }).returning(); topicId = topic.id;
      const [problem] = await db.insert(problems).values({ slug: prefix, title: prefix + ' Problem', topicId, difficulty: 'easy', orderInTopic: 0, leetcodeUrl: '' }).returning();
      const results = await searchKnowledgeResults(prefix.toUpperCase());
      expect(results[0]).toMatchObject({ id: `note:${noteId}`, title: prefix, kind: 'note', folder: 'Systems', tags: ['search'], href: `/notes/${noteId}` });
      expect(results.map(row=>row.kind)).toEqual(expect.arrayContaining(['note', 'journal', 'study', 'problem']));
      expect(results.find(row=>row.id===`problem:${problem.id}`)?.href).toBe(`/problems/${prefix}`);
      expect((await searchKnowledgeResults('bodyneedle')).map(row=>row.kind)).toEqual(expect.arrayContaining(['note','study']));
      const body = (await searchKnowledgeResults('bodyneedle')).find(row=>row.id===`note:${bodyId}`)!;
      expect(body.snippet).toContain('bodyneedle'); expect(body.snippet.length).toBeLessThanOrEqual(200); expect(body).not.toHaveProperty('blocks');
      expect((await searchKnowledgeResults('100% a_b')).map(row=>row.id)).toContain(`note:${bodyId}`);
      expect(await searchKnowledge('100% a_b')).toContain(`note:${bodyId}`);
      await db.update(knowledgeNotes).set({ deletedAt: new Date() }).where(eq(knowledgeNotes.id, noteId));
      await db.update(journalEntries).set({ deletedAt: new Date() }).where(eq(journalEntries.id, journalId));
      await db.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, resourceId));
      const afterTrash = await searchKnowledgeResults(prefix); expect(afterTrash.map(row=>row.id)).not.toContain(`note:${noteId}`); expect(afterTrash.map(row=>row.kind)).not.toContain('journal'); expect(afterTrash.map(row=>row.kind)).not.toContain('study');
      await db.insert(knowledgeNotes).values(bulk.map((id,i)=>({id,title:prefix+' bulk '+i})));
      expect(await searchKnowledgeResults(prefix)).toHaveLength(20); expect((await searchKnowledgeResults('')).length).toBeLessThanOrEqual(8);
    } finally {
      await db.delete(knowledgeNotes).where(inArray(knowledgeNotes.id,[noteId,bodyId,...bulk])); if(journalId)await deleteJournalEntry(journalId);if(resourceId)await db.delete(studyResources).where(eq(studyResources.id,resourceId));if(topicId){await db.delete(problems).where(eq(problems.topicId,topicId));await db.delete(topics).where(eq(topics.id,topicId));} await closeDb();
    }
  });
});
