import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('solution documents', () => {
  it('starts empty, saves blocks independently per problem, and protects referenced images from journal cleanup', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { problems, topics, journalAssets } = await import('../lib/db/schema');
    const { getSolutionNotes, saveSolutionNotes, createJournalAsset, getJournalAsset, deleteOrphanJournalAssets, getExportPayload } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');
    const [topic] = await db.insert(topics).values({ slug: `solution-notes-${crypto.randomUUID()}`, name: 'Solution test topic', sortOrder: 99999 }).returning({ id: topics.id });
    const [problem] = await db.insert(problems).values({ slug: `solution-notes-${Date.now()}`, title: 'Solution notes test', difficulty: 'easy', topicId: topic.id, orderInTopic: 9998, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    const assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
    try {
      expect(await getSolutionNotes(problem.id)).toEqual([]);
      const blocks = [{ id: 'text', type: 'text' as const, text: 'Use a hash map' }, { id: 'image', type: 'image' as const, assetId }];
      await saveSolutionNotes(problem.id, blocks);
      expect(await getSolutionNotes(problem.id)).toEqual(blocks);
      await deleteOrphanJournalAssets();
      expect(await getJournalAsset(assetId)).not.toBeNull();
      const backup = await getExportPayload();
      expect(backup.solutionNotes?.find((note) => note.problemSlug === problem.slug)?.blocks).toEqual(blocks);
      expect(backup.journalAssets?.[String(assetId)]?.bytes).toBe('AQID');
      await saveSolutionNotes(problem.id, []);
      expect(await getSolutionNotes(problem.id)).toEqual([]);
      await db.delete(problems).where(eq(problems.id, problem.id));
      expect(await getSolutionNotes(problem.id)).toEqual([]);
    } finally {
      await db.delete(problems).where(eq(problems.id, problem.id));
      await db.delete(journalAssets).where(eq(journalAssets.id, assetId));
      await db.delete(topics).where(eq(topics.id, topic.id));
      await closeDb();
    }
  });
});
