import { expect, it } from 'vitest';

it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('indexes problem notes, insights and mistakes with a live problem backlink', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, progress, knowledgeIndexDirty, knowledgeIndexState } = await import('../lib/db/schema');
  const { knowledgeSnapshot, searchKnowledge, searchKnowledgeResults } = await import('../lib/knowledge-index');
  const { searchEverything } = await import('../lib/global-search-storage');
  const { eq } = await import('drizzle-orm');
  let topicId: number | undefined;
  try {
    const [topic] = await db.insert(topics).values({ slug: 'problem-notes-search', name: 'Search', sortOrder: 999 }).returning(); topicId = topic.id;
    const [problem] = await db.insert(problems).values({ slug: 'search-window', title: 'Search Window', difficulty: 'medium', topicId, orderInTopic: 1, leetcodeUrl: '' }).returning();
    const id = `problem-note:${problem.id}`;
    const { getProblemNote } = await import('../lib/knowledge-queries');
    await db.insert(progress).values({ problemId: problem.id, notes: 'Amortized analysis of the window', keyInsight: 'Forward pointers only', commonMistake: 'Resetting the left boundary' });
    // Simulate an older app consuming IDs queued by the migration. The first
    // compatible reader must recover existing content without another save.
    await db.delete(knowledgeIndexDirty).where(eq(knowledgeIndexDirty.documentId, id));
    await db.update(knowledgeIndexState).set({ searchLocationsVersion: 1 }).where(eq(knowledgeIndexState.id, 1));
    expect(await getProblemNote(problem.id)).toMatchObject({ notes: 'Amortized analysis of the window', keyInsight: 'Forward pointers only', commonMistake: 'Resetting the left boundary' });
    expect(await getProblemNote(-1)).toBeNull();
    const snapshot = await knowledgeSnapshot();
    expect(snapshot.documents.find(doc => doc.id === id)).toMatchObject({ kind: 'problem-note', title: 'Search Window · Problem notes', href: `/notes/problem/${problem.id}`, outgoing: [`problem:${problem.id}`] });
    for (const query of ['Amortized analysis', 'Forward pointers', 'Resetting', 'Search Window']) expect(await searchKnowledge(query)).toContain(id);
    expect((await searchKnowledgeResults('Amortized', 'problem-note'))[0]).toMatchObject({ id, href: `/notes/problem/${problem.id}`, kind: 'problem-note' });
    expect((await searchEverything('Amortized', 'problem-note')).some(row => row.id === id)).toBe(true);
    await db.update(problems).set({ slug: 'renamed-window', title: 'Renamed Window' }).where(eq(problems.id, problem.id));
    expect((await searchKnowledgeResults('Amortized'))[0]).toMatchObject({ title: 'Renamed Window · Problem notes', href: `/notes/problem/${problem.id}` });
    await db.update(progress).set({ notes: 'Replacement explanation', keyInsight: null, commonMistake: null }).where(eq(progress.problemId, problem.id));
    expect(await searchKnowledge('Amortized')).not.toContain(id);
    expect(await searchKnowledge('Replacement')).toContain(id);
    expect((await getProblemNote(problem.id))?.notes).toBe('Replacement explanation');
    await db.update(progress).set({ notes: '  ' }).where(eq(progress.problemId, problem.id));
    expect((await knowledgeSnapshot(snapshot.cursor)).removed).toContain(id);
    await db.update(progress).set({ keyInsight: 'Recreated insight' }).where(eq(progress.problemId, problem.id));
    expect(await searchKnowledge('Recreated')).toContain(id);
    await db.delete(problems).where(eq(problems.id, problem.id));
    expect(await searchKnowledge('Recreated')).not.toContain(id);
    expect(await getProblemNote(problem.id)).toBeNull();
  } finally {
    if (topicId) await db.delete(topics).where(eq(topics.id, topicId));
    await closeDb();
  }
});
