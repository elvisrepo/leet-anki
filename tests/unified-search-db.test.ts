import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('unified search in a disposable database', () => {
  it('finds all saved types with filters, stable targets, literal matching, bounded payloads, and Trash exclusion', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const s = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const { searchEverything } = await import('../lib/global-search-storage');
    const { searchKnowledgeResults } = await import('../lib/knowledge-index');
    const { newRecallSchedule } = await import('../lib/recall-scheduler');
    const prefix = 'Unified' + randomUUID().replaceAll('-', ''), note = randomUUID(), unit = randomUUID(), material = randomUUID(), topicId = randomUUID(), topicUnit = randomUUID(), videoId = randomUUID(), videoUnit = randomUUID(), cardId = randomUUID(), mistakeId = randomUUID(), annotationId = randomUUID();
    try {
      await db.insert(s.knowledgeNotes).values({ id: note, title: prefix, blocks: [{ id: 'emoji', type: 'text', text: '🌍 Intro' }, { id: 'target', type: 'code', language: 'python', code: `${prefix} needle 100% a_b` }] });
      const [topic] = await db.insert(s.topics).values({ slug: prefix, name: prefix, sortOrder: 0 }).returning();
      const [problem] = await db.insert(s.problems).values({ slug: prefix, title: prefix + ' Problem', difficulty: 'easy', topicId: topic.id, orderInTopic: 0, leetcodeUrl: 'https://example.com' }).returning();
      await db.insert(s.problemCode).values({ problemId: problem.id, code: 'needle 100% a_b <int>' });
      await db.insert(s.problemSolutionNotes).values({ problemId: problem.id, blocks: [{ id: 'solution-target', type: 'text', text: prefix + ' solution needle' }] });
      await db.insert(s.journalEntries).values({ entryDate: '2026-10-29', title: prefix + ' Journal', blocks: [{ id: 'journal-target', type: 'text', text: prefix + ' needle' }] });
      await db.insert(s.studyResources).values([{ id: topicId, title: prefix + ' Topic', kind: 'topic' }, { id: material, title: prefix + ' Book', kind: 'pdf', description: 'needle 100% a_b', topicId }, { id: videoId, title: prefix + ' Video', kind: 'youtube', sourceUrl: 'https://youtube.com/watch?v=abcdefghijk' }]);
      await db.insert(s.studyUnits).values([{ id: unit, resourceId: material, title: 'Chapter', blocks: [{ id: 'study-target', type: 'text', text: prefix + ' study needle' }] }, { id: topicUnit, resourceId: topicId, title: 'Shared notes' }, { id: videoUnit, resourceId: videoId, title: 'Lesson', lastSeconds: 264, lastVideoId: 'abcdefghijk' }]);
      await db.update(s.studyResources).set({ lastUnitId: videoUnit }).where(eq(s.studyResources.id, videoId));
      await db.insert(s.studyAnnotations).values({ id: annotationId, resourceId: material, unitId: unit, page: 7, text: prefix + ' highlight needle', comment: '100% a_b' });
      await db.insert(s.recallCards).values({ id: cardId, question: prefix + ' card', answer: 'needle 100% a_b', deck: 'Distributed systems', sourceTitle: 'Fixture', schedule: newRecallSchedule(new Date()), dueAt: new Date() });
      await db.insert(s.learningMistakes).values({ id: mistakeId, problemId: problem.id, category: 'testing', description: prefix + ' mistake', followUp: 'needle 100% a_b', source: 'manual', resolvedAt: new Date() });
      const rows = await searchEverything(prefix);
      expect(rows[0]).toMatchObject({ id: `note:${note}`, kind: 'note' });
      expect(rows.map(row => row.kind)).toEqual(expect.arrayContaining(['note', 'journal', 'solution', 'study', 'problem', 'topic', 'material', 'highlight', 'card', 'mistake', 'code']));
      for (const kind of ['note','card','mistake','code','material','topic','highlight','study'] as const) {
        const results = await searchEverything(kind === 'code' ? 'needle' : prefix, kind);
        expect(results.length).toBeGreaterThan(0); expect(results.every(row => row.kind === kind)).toBe(true);
        expect(results.every(row => row.snippet.length <= 200 && !('blocks' in row))).toBe(true);
      }
      const noteResult = (await searchEverything('needle', 'note')).find(row => row.id === `note:${note}`)!;
      expect(new URL(noteResult.href, 'http://localhost').searchParams.get('focus')).toBe('block:target');
      expect((await searchKnowledgeResults('needle', 'solution'))[0].href).toContain('focus=block%3Asolution-target');
      expect((await searchEverything('100% a_b', 'code'))[0].snippet).toContain('<int>');
      const highlight = (await searchEverything(prefix, 'highlight'))[0];
      expect(highlight.href).toContain('page=7'); expect(highlight.href).toContain(`highlight=${annotationId}`);
      expect((await searchEverything(prefix, 'card'))[0].href).toContain(`card=${cardId}`);
      expect((await searchEverything(prefix, 'mistake'))[0].href).toContain('focus=mistake');
      expect((await searchEverything(prefix + ' Video', 'material'))[0].href).toContain('t=264');
      await db.update(s.knowledgeNotes).set({ blocks: [{ id: 'new-target', type: 'text', text: 'needle new location' }] }).where(eq(s.knowledgeNotes.id, note));
      expect(new URL((await searchEverything('needle', 'note'))[0].href, 'http://localhost').searchParams.get('focus')).toBe('block:new-target');
      await db.update(s.knowledgeNotes).set({ deletedAt: new Date() }).where(eq(s.knowledgeNotes.id, note));
      await db.update(s.studyResources).set({ deletedAt: new Date() }).where(eq(s.studyResources.id, material));
      expect((await searchEverything('needle', 'note')).map(row => row.id)).not.toContain(`note:${note}`);
      expect(await searchEverything(prefix, 'highlight')).toEqual([]);
      expect((await searchEverything(prefix, 'material')).map(row => row.id)).not.toContain(`material:${material}`);
      expect((await searchEverything('')).length).toBeLessThanOrEqual(8);
    } finally { await closeDb(); }
  }, 30000);
});
