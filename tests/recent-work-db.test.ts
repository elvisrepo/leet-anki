import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Continue work in an isolated database', () => {
  it('returns one saved item per area, resumes sources, and excludes Trash and empty journals', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, problemCode, designBoards, knowledgeNotes, journalEntries, studyResources, studyUnits } = await import('../lib/db/schema');
    const { getRecentWork } = await import('../lib/recent-work');
    const { eq } = await import('drizzle-orm');
    try {
      expect(await getRecentWork()).toEqual([]);
      const [topic] = await db.insert(topics).values({ slug: 'resume', name: 'Resume', sortOrder: 0 }).returning();
      const [coding, design] = await db.insert(problems).values([
        { slug: 'resume-code', title: 'Coding', difficulty: 'easy', topicId: topic.id, orderInTopic: 0, leetcodeUrl: '' },
        { slug: 'resume-design', title: 'Design', difficulty: 'medium', topicId: topic.id, orderInTopic: 1, leetcodeUrl: '', track: 'design' },
      ]).returning();
      await db.insert(problemCode).values({ problemId: coding.id, code: 'print(1)', updatedAt: new Date('2025-01-01') });
      await db.insert(designBoards).values({ problemId: design.id, scene: { elements: [] }, updatedAt: new Date('2026-01-01') });
      expect((await getRecentWork())[0]).toMatchObject({ href: '/problems/resume-code/solve' });
      await db.update(designBoards).set({ scene: { elements: [{ id: 'shape' }] } }).where(eq(designBoards.problemId, design.id));
      expect((await getRecentWork())[0]).toMatchObject({ href: '/problems/resume-design/design' });

      await db.insert(knowledgeNotes).values({ id: 'note', title: 'My notes', updatedAt: new Date('2025-01-01') });
      const [journal] = await db.insert(journalEntries).values({ entryDate: '2026-10-29', blocks: [] }).returning();
      expect((await getRecentWork()).find(row => row.kind === 'writing')?.href).toBe('/notes/note');
      await db.update(journalEntries).set({ blocks: [{ id: 'text', type: 'text', text: 'Reflection' }] }).where(eq(journalEntries.id, journal.id));
      expect((await getRecentWork()).find(row => row.kind === 'writing')).toMatchObject({ href: `/journal/${journal.id}`, detail: '2026-10-29' });
      await db.update(journalEntries).set({ deletedAt: new Date() }).where(eq(journalEntries.id, journal.id));
      expect((await getRecentWork()).find(row => row.kind === 'writing')?.href).toBe('/notes/note');

      await db.insert(studyResources).values([{ id: 'book', title: 'Book', kind: 'pdf' }, { id: 'course', title: 'Course', kind: 'youtube' }, { id: 'parent', title: 'Topic', kind: 'topic' }]);
      await db.insert(studyUnits).values([
        { id: 'chapter', resourceId: 'book', title: 'Chapter', lastPage: 17, updatedAt: new Date('2025-01-01') },
        { id: 'video', resourceId: 'course', title: 'Lesson', lastSeconds: 264, lastVideoId: 'dQw4w9WgXcQ' },
      ]);
      expect((await getRecentWork()).some(row => row.kind === 'study')).toBe(false);
      await db.update(studyResources).set({ lastUnitId: 'chapter' }).where(eq(studyResources.id, 'book'));
      expect((await getRecentWork()).find(row => row.kind === 'study')).toMatchObject({ href: '/study/book?unit=chapter&page=17', detail: 'Page 17' });
      await db.update(studyResources).set({ lastUnitId: 'video', topicId: 'parent' }).where(eq(studyResources.id, 'course'));
      const result = await getRecentWork();
      expect(result).toHaveLength(3);
      expect(result[0].kind).toBe('study');
      expect(result.find(row => row.kind === 'study')).toMatchObject({ href: '/study/course?unit=video&t=264&video=dQw4w9WgXcQ', detail: '4:24' });
      await db.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, 'parent'));
      expect((await getRecentWork()).find(row => row.kind === 'study')?.title).toBe('Book');
      await db.update(studyUnits).set({ deletedAt: new Date() }).where(eq(studyUnits.id, 'chapter'));
      expect((await getRecentWork()).some(row => row.kind === 'study')).toBe(false);
    } finally { await closeDb(); }
  });
});
