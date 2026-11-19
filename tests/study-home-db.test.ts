import { describe, expect, it } from 'vitest';
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Study home aggregate metadata', () => {
  it('counts active source sections and shared notebook blocks without double counting joins', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits, recallCards } = await import('../lib/db/schema');
    const { createStudyResource, editStudyUnit } = await import('../lib/study-queries');
    const { newRecallSchedule } = await import('../lib/recall-scheduler');
    const { getStudyHomeStats } = await import('../lib/study-home-queries');
    const { eq, inArray, sql } = await import('drizzle-orm');
    const ids: string[] = [], cardIds: string[] = [];
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Study home topic' }); ids.push(topic.id);
      const source = await createStudyResource({ kind: 'external', title: 'Source', sourceUrl: 'https://example.com', topicId: topic.id }); ids.push(source.id);
      const extra = await editStudyUnit(source.id, { title: 'Chapter 2', parentId: null, pageStart: null, pageEnd: null, sourceUrl: null });
      await db.update(studyUnits).set({ blocks: [{ id: 'one', type: 'text', text: 'Shared notes' }, { id: 'two', type: 'code', code: '', language: 'python' }] }).where(eq(studyUnits.id, topic.unitId));
      await db.update(studyUnits).set({ completed: true }).where(eq(studyUnits.id, extra));
      await db.update(studyResources).set({ lastUnitId: extra }).where(eq(studyResources.id, source.id));
      const rows = [topic.unitId, source.unitId, extra].map((unit, index) => ({ id: crypto.randomUUID(), question: 'Question', answer: 'Answer', sourceTitle: 'Study home fixture', studyUnitId: unit, schedule: newRecallSchedule(new Date('2020-01-01')), dueAt: new Date('2020-01-01'), suspended: index === 2 }));
      cardIds.push(...rows.map(row => row.id));
      // Schedule contents are irrelevant to the aggregate; insert a minimal valid JSON fixture.
      await db.insert(recallCards).values(rows);
      const stats = await getStudyHomeStats();
      expect(stats.summaries.find(row => row.id === topic.id)).toMatchObject({ sections: 2, completed: 1, noteBlocks: 2, cards: 3 });
      expect(stats.readyCards).toBe(2);
      await db.update(studyUnits).set({ deletedAt: sql`now()` }).where(eq(studyUnits.id, extra));
      expect((await getStudyHomeStats()).summaries.find(row => row.id === topic.id)).toMatchObject({ sections: 1, completed: 0, cards: 2 });
      await db.update(studyResources).set({ deletedAt: sql`now()` }).where(eq(studyResources.id, topic.id));
      expect((await getStudyHomeStats()).summaries.some(row => row.id === topic.id)).toBe(false);
    } finally { if (cardIds.length) await db.delete(recallCards).where(inArray(recallCards.id, cardIds)); if (ids.length) await db.delete(studyResources).where(inArray(studyResources.id, ids)); await closeDb(); }
  });
});
