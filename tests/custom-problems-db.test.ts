import { expect, it } from 'vitest';
import base from '../seed/problems.json';

it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('adds custom problems and preserves them across list reseeds without changing progress', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, progress, problemLists, problemListMemberships, problemDescriptions } = await import('../lib/db/schema');
  const { seedProblemLists } = await import('../lib/db/seed-problem-lists');
  const { seedCustomProblems } = await import('../lib/db/seed-custom-problems');
  const { eq, and } = await import('drizzle-orm');
  try {
    await db.insert(topics).values(base.topics);
    const topicRows = await db.select().from(topics), bySlug = new Map(topicRows.map(t => [t.slug, t.id]));
    const originals = await db.insert(problems).values(base.problems.filter(p => !('track' in p) || p.track !== 'design').map(p => ({ slug: p.slug, title: p.title, difficulty: p.difficulty as 'easy' | 'medium' | 'hard', topicId: bySlug.get(p.topic)!, orderInTopic: p.order, leetcodeUrl: p.leetcodeUrl, neetcodeUrl: p.neetcodeUrl }))).returning();
    await db.insert(progress).values({ problemId: originals[0].id, status: 'solved', totalAttempts: 3, notes: 'Keep my notes' });
    const before = await db.select().from(progress);
    await seedProblemLists(db);
    const first = await seedCustomProblems(db);
    expect(await seedCustomProblems(db)).toEqual(first);
    await seedProblemLists(db);
    const [list] = await db.select().from(problemLists).where(eq(problemLists.slug, 'neetcode-150'));
    expect(await db.select().from(problemListMemberships).where(eq(problemListMemberships.listId, list.id))).toHaveLength(155);
    const [added] = await db.select().from(problems).where(eq(problems.slug, 'ransom-note'));
    expect(added).toMatchObject({ difficulty: 'easy', topicId: bySlug.get('arrays-hashing'), orderInTopic: 10 });
    expect(await db.select().from(problemListMemberships).where(and(eq(problemListMemberships.problemId, added.id), eq(problemListMemberships.listId, list.id)))).toHaveLength(1);
    expect((await db.select().from(problemDescriptions).where(eq(problemDescriptions.problemId, added.id)))[0].python3).toContain('def canConstruct(');
    const [combinations] = await db.select().from(problems).where(eq(problems.slug, 'combinations'));
    expect(combinations).toMatchObject({ difficulty: 'medium', topicId: bySlug.get('backtracking'), orderInTopic: 11 });
    expect(await db.select().from(problemListMemberships).where(and(eq(problemListMemberships.problemId, combinations.id), eq(problemListMemberships.listId, list.id)))).toHaveLength(1);
    expect((await db.select().from(problemDescriptions).where(eq(problemDescriptions.problemId, combinations.id)))[0].python3).toContain('def combine(');
    expect(await db.select().from(progress)).toEqual(before);
  } finally { await closeDb(); }
});
