import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('image cleanup in an isolated database', () => {
  it('protects uploads before autosave and collects only old images without document references', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { journalAssets, journalEntries, knowledgeNotes, problemSolutionNotes, topics, problems, studyResources, studyUnits } = await import('../lib/db/schema');
    const { createJournalAsset, deleteOrphanJournalAssets, getJournalAsset } = await import('../lib/queries');
    const { eq, inArray, sql } = await import('drizzle-orm');
    const { newImageBlock } = await import('../lib/journal');
    const ids: number[] = [];
    let topicId: number | undefined;
    let journalId: number | undefined;
    try {
      for (let i = 0; i < 6; i++) ids.push(await createJournalAsset('image/png', Buffer.from([i])));
      const [fresh, abandoned, journal, note, solution, study] = ids;
      // Simulate uploads from yesterday; leave the in-flight upload fresh.
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '25 hours'` }).where(inArray(journalAssets.id, ids.slice(1)));
      const [topic] = await db.insert(topics).values({ slug: 'asset-cleanup', name: 'Asset cleanup', sortOrder: 1 }).returning();
      topicId = topic.id;
      const [problem] = await db.insert(problems).values({ slug: 'asset-cleanup', title: 'Asset cleanup', difficulty: 'easy', topicId, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
      const [entry] = await db.insert(journalEntries).values({ entryDate: '2026-10-24', blocks: [newImageBlock(journal)] }).returning();
      journalId = entry.id;
      await db.insert(knowledgeNotes).values({ id: 'asset-cleanup', title: 'Asset cleanup', blocks: [newImageBlock(note)] });
      await db.insert(problemSolutionNotes).values({ problemId: problem.id, blocks: [newImageBlock(solution)] });
      await db.insert(studyResources).values({ id: 'asset-cleanup', title: 'Asset cleanup', kind: 'pdf' });
      await db.insert(studyUnits).values({ id: 'asset-cleanup', resourceId: 'asset-cleanup', title: 'Chapter', blocks: [newImageBlock(study)] });

      expect(await deleteOrphanJournalAssets()).toBe(1);
      expect(await getJournalAsset(abandoned)).toBeNull();
      for (const id of [fresh, journal, note, solution, study]) expect(await getJournalAsset(id)).not.toBeNull();

      // Autosave attaches the fresh image after an unrelated cleanup has run.
      await db.update(knowledgeNotes).set({ blocks: [newImageBlock(note), newImageBlock(fresh)] }).where(eq(knowledgeNotes.id, 'asset-cleanup'));
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '25 hours'` }).where(eq(journalAssets.id, fresh));
      expect(await deleteOrphanJournalAssets()).toBe(0);
      expect((await getJournalAsset(fresh))?.bytes).toEqual(Buffer.from([0]));

      await db.update(knowledgeNotes).set({ blocks: [] }).where(eq(knowledgeNotes.id, 'asset-cleanup'));
      expect(await deleteOrphanJournalAssets()).toBe(2);
      expect(await getJournalAsset(fresh)).toBeNull();
      expect(await getJournalAsset(note)).toBeNull();
    } finally {
      if (journalId !== undefined) await db.delete(journalEntries).where(eq(journalEntries.id, journalId));
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, 'asset-cleanup'));
      await db.delete(studyResources).where(eq(studyResources.id, 'asset-cleanup'));
      if (topicId !== undefined) {
        await db.delete(problems).where(eq(problems.topicId, topicId));
        await db.delete(topics).where(eq(topics.id, topicId));
      }
      if (ids.length) await db.delete(journalAssets).where(inArray(journalAssets.id, ids));
      await closeDb();
    }
  });
});
