import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('practice catalogs in an isolated database', () => {
  it('separates coding and design by track while retaining filters, counts, and unscoped queries', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, progress } = await import('../lib/db/schema');
    const { getProblemsWithProgress, getTopicSummaries } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');
    let topicId: number | undefined;
    const today = '2026-10-24';
    try {
      const [topic] = await db.insert(topics).values({ slug: 'practice-scope', name: 'Shared topic', sortOrder: 99 }).returning();
      topicId = topic.id;
      // Sharing a topic verifies that track identity drives catalog selection.
      const [coding, design] = await db.insert(problems).values([
        { slug: 'practice-coding', title: 'Coding filter example', track: 'dsa', difficulty: 'easy', topicId, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' },
        { slug: 'practice-design', title: 'Design filter example', track: 'design', difficulty: 'hard', topicId, orderInTopic: 2, leetcodeUrl: '' },
      ]).returning();
      await db.insert(progress).values([
        { problemId: coding.id, status: 'solved', solvedAt: new Date(), nextReviewDate: '2026-10-23' },
        { problemId: design.id, status: 'attempted', nextReviewDate: '2026-10-25' },
      ]);
      const filters = { list: 'all' as const, topic: 'practice-scope' };
      expect((await getProblemsWithProgress(today, { ...filters, track: 'dsa' })).map((row) => row.id)).toEqual([coding.id]);
      expect((await getProblemsWithProgress(today, { ...filters, track: 'design', q: 'filter', difficulty: 'hard', status: 'attempted' })).map((row) => row.id)).toEqual([design.id]);
      expect(await getProblemsWithProgress(today, { ...filters, track: 'design', due: 'today' })).toEqual([]);
      expect((await getProblemsWithProgress(today, { ...filters, track: 'dsa', due: 'today' })).map((row) => row.id)).toEqual([coding.id]);
      expect((await getTopicSummaries(today, 'all', 'dsa')).find((row) => row.id === topicId)).toMatchObject({ total: 1, solved: 1, dueCount: 1 });
      expect((await getTopicSummaries(today, 'all', 'design')).find((row) => row.id === topicId)).toMatchObject({ total: 1, solved: 0, dueCount: 0 });
      expect((await getProblemsWithProgress(today, filters)).map((row) => row.id)).toEqual([coding.id, design.id]);
      expect((await getTopicSummaries(today)).find((row) => row.id === topicId)).toMatchObject({ total: 2, solved: 1 });
    } finally {
      if (topicId !== undefined) await db.delete(topics).where(eq(topics.id, topicId));
      await closeDb();
    }
  });
});
