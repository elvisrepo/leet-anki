import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('knowledge integration in an isolated database', () => {
  it('shares links across documents, keeps images, and round-trips stable identities and folders', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, knowledgeFolders, journalEntries, topics, problems, problemSolutionNotes } = await import('../lib/db/schema');
    const { getKnowledgeDocuments, canonicalizeDocumentBlocks, getKnowledgeNote, pinWikiReferences } = await import('../lib/knowledge-queries');
    const { createJournalAsset, getJournalAsset, deleteOrphanJournalAssets, getExportPayload, applyImportPayload, getJournalEntry } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    const { eq } = await import('drizzle-orm');
    try {
      const [topic] = await db.insert(topics).values({ slug: 'knowledge-test', name: 'Knowledge test', sortOrder: 1 }).returning();
      const [problem] = await db.insert(problems).values({ slug: 'two-sum', title: 'Two Sum', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, patternTags: ['hash-map'], leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
      const assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
      await db.insert(knowledgeFolders).values({ path: 'Algorithms/Patterns' });
      await db.insert(knowledgeNotes).values([{ id: 'target', title: 'Hash Map', folder: 'Algorithms/Patterns', tags: ['hash-map'] }, { id: 'source', title: 'Source', blocks: [{ id: 'image', type: 'image', assetId }] }]);
      const normalized = await canonicalizeDocumentBlocks([{ id: 'text', type: 'text', text: '[[Hash Map]]' }]);
      expect(normalized).toEqual([{ id: 'text', type: 'text', text: '[Hash Map](</notes/target>)' }]);
      const [journal] = await db.insert(journalEntries).values({ entryDate: '2026-10-23', title: 'Journal reference', blocks: normalized }).returning();
      await db.insert(problemSolutionNotes).values({ problemId: problem.id, blocks: normalized });
      await db.insert(knowledgeNotes).values({ id: 'raw-source', title: 'Previously unresolved source', blocks: [{ id: 'raw', type: 'text', text: '[[Hash Map]]' }] });
      await pinWikiReferences();
      expect((await getKnowledgeNote('raw-source'))?.blocks).toEqual(normalized.map((block) => ({ ...block, id: 'raw' })));
      await db.update(knowledgeNotes).set({ title: 'Dictionary' }).where(eq(knowledgeNotes.id, 'target'));
      let documents = await getKnowledgeDocuments();
      expect(documents.filter((doc) => doc.outgoing.includes('note:target')).map((doc) => doc.kind).sort()).toEqual(['journal', 'note', 'solution']);
      await deleteOrphanJournalAssets();
      expect(await getJournalAsset(assetId)).not.toBeNull();
      const backup = await getExportPayload();
      expect(validateExport(backup).ok).toBe(true);
      expect(backup.journalEntries?.[0].id).toBe(journal.id);
      expect(backup.knowledgeNotes?.find((note) => note.id === 'source')?.blocks).toEqual([{ id: 'image', type: 'image', assetId }]);
      const result = await applyImportPayload(backup);
      expect(result.knowledgeNotes).toBe(3);
      expect((await getKnowledgeNote('target'))?.title).toBe('Dictionary');
      expect((await getJournalEntry(journal.id))?.blocks).toEqual(normalized);
      const image = (await getKnowledgeNote('source'))!.blocks[0];
      expect(image.type).toBe('image');
      if (image.type === 'image') {
        expect(image.assetId).not.toBe(assetId);
        expect((await getJournalAsset(image.assetId))?.bytes).toEqual(Buffer.from([1, 2, 3]));
      }
      const exportedAgain = await getExportPayload();
      expect(exportedAgain.knowledgeFolders).toEqual(['Algorithms/Patterns']);
      const older = { ...exportedAgain, knowledgeNotes: undefined, knowledgeFolders: undefined };
      const beforeOlderImport = await getKnowledgeNote('source');
      await applyImportPayload(older);
      expect((await getKnowledgeNote('source'))?.blocks).toEqual(beforeOlderImport?.blocks);
      expect(await getKnowledgeNote('source')).not.toBeNull();
      if (image.type === 'image') expect(await getJournalAsset(image.assetId)).not.toBeNull();
      documents = await getKnowledgeDocuments();
      expect(documents.find((doc) => doc.id === `solution:${problem.id}`)?.outgoing).not.toContain(`problem:${problem.id}`);
      expect(documents.find((doc) => doc.id === `solution:${problem.id}`)?.tags).toEqual(['hash-map']);
      expect(documents.filter((doc) => doc.outgoing.includes('note:target'))).toHaveLength(3);
    } finally { await closeDb(); }
  });
});
