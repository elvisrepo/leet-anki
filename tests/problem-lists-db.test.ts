import { describe, expect, it } from 'vitest';
import type { ProblemListSlug } from '../lib/problem-lists';

// Fixtures use their own lists/problems. No existing user progress is changed.
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('shared problem lists', () => {
  it('shares progress, scopes topic completion/recommendations, and keeps due reviews global', async () => {
    const { db } = await import('../lib/db/client');
    const { problems, problemLists, problemListMemberships, progress, topics } = await import('../lib/db/schema');
    const { getProblemsWithProgress, getTopicSummaries, getRoadmap, getDashboardSummary, getTodayQueue } = await import('../lib/queries');
    const { eq, inArray } = await import('drizzle-orm');
    const suffix = crypto.randomUUID();
    const a = `test-a-${suffix}` as ProblemListSlug;
    const b = `test-b-${suffix}` as ProblemListSlug;
    const today = '2026-10-23';
    const [existingTopic] = await db.select().from(topics).where(eq(topics.slug, 'arrays-hashing'));
    const topic = existingTopic ?? (await db.insert(topics).values({ slug: 'arrays-hashing', name: 'Arrays & Hashing', sortOrder: 1 }).returning())[0];
    const listRows = await db.insert(problemLists).values([
      { slug: a, name: 'Fixture A' }, { slug: b, name: 'Fixture B' },
    ]).returning();
    const ids: number[] = [];
    try {
      const [highest] = await db.select({ order: problems.orderInTopic }).from(problems)
        .where(eq(problems.topicId, topic.id)).orderBy((await import('drizzle-orm')).desc(problems.orderInTopic)).limit(1);
      const fixtures = await db.insert(problems).values(['shared', 'only-a', 'only-b'].map((name, i) => ({
        slug: `${name}-${suffix}`, title: name, difficulty: 'easy' as const,
        topicId: topic.id, orderInTopic: (highest?.order ?? 0) + i + 1, leetcodeUrl: '',
      }))).returning();
      ids.push(...fixtures.map((p) => p.id));
      const [shared, onlyA, onlyB] = fixtures;
      await db.insert(problemListMemberships).values([
        { listId: listRows[0].id, problemId: shared.id, position: 1 },
        { listId: listRows[0].id, problemId: onlyA.id, position: 2 },
        { listId: listRows[1].id, problemId: shared.id, position: 1 },
        { listId: listRows[1].id, problemId: onlyB.id, position: 2 },
      ]);
      expect((await getDashboardSummary(today, a)).totalProblems).toBe(2);
      expect((await getProblemsWithProgress(today, { list: b })).map((p) => p.slug)).toEqual([shared.slug, onlyB.slug]);
      await db.insert(progress).values({ problemId: shared.id, status: 'solved', solvedAt: new Date(), nextReviewDate: today });
      for (const list of [a, b]) {
        expect((await getDashboardSummary(today, list)).solved.total).toBe(1);
        const rows = await getProblemsWithProgress(today, { list });
        expect(rows.find((row) => row.id === shared.id)?.status).toBe('solved');
      }
      await db.insert(progress).values({ problemId: onlyB.id, status: 'mastered', solvedAt: new Date() });
      const topicA = (await getTopicSummaries(today, a)).find((t) => t.id === topic.id)!;
      const topicB = (await getTopicSummaries(today, b)).find((t) => t.id === topic.id)!;
      expect([topicA.solved, topicA.total]).toEqual([1, 2]);
      expect([topicB.solved, topicB.total]).toEqual([2, 2]);
      const roadmapA = await getRoadmap(today, a);
      const roadmapB = await getRoadmap(today, b);
      expect(roadmapA.nodes.find((n) => n.id === topic.slug)).toMatchObject({ state: 'in_progress', nextProblem: { slug: onlyA.slug } });
      expect(roadmapB.nodes.find((n) => n.id === topic.slug)).toMatchObject({
        state: 'complete', solved: 2, mastered: 1, solvedWithoutMastery: 1, nextProblem: null,
      });
      expect(roadmapB.nodes.find((n) => n.id === 'trees')).toMatchObject({ total: 0, nextProblem: null });
      const queueA = await getTodayQueue(today, 10000, 10000, a);
      expect(queueA.newProblems.map((p) => p.slug)).toEqual([onlyA.slug]);
      expect((await getTodayQueue(today, 10000, 10000, b)).newProblems).toEqual([]);
      // A problem outside B still appears in the global due queue when viewing B.
      await db.insert(progress).values({ problemId: onlyA.id, status: 'mastered', nextReviewDate: today });
      expect((await getTodayQueue(today, 10000, 10000, b)).reviews.map((p) => p.slug)).toContain(onlyA.slug);
      expect((await getRoadmap(today, a)).nodes.find((n) => n.id === topic.slug)).toMatchObject({
        state: 'in_progress', solved: 1, mastered: 1, solvedWithoutMastery: 1, nextProblem: { slug: onlyA.slug },
      });
    } finally {
      if (ids.length) await db.delete(problems).where(inArray(problems.id, ids));
      await db.delete(problemLists).where(inArray(problemLists.id, listRows.map((row) => row.id)));
      if (!existingTopic) await db.delete(topics).where(eq(topics.id, topic.id));
    }
  });
});
