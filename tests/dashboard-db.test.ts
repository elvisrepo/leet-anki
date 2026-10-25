import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Study resume targets in an isolated database', () => {
  it('resumes the saved chapter, tracks reading recency, and falls back within its own material', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, editStudyUnit, getRecentStudyMaterials, getStudyResumeTargets } = await import('../lib/study-queries');
    const { saveStudyPosition, deleteStudyResource } = await import('../app/study/actions');
    const { getTodayQueue } = await import('../lib/queries');
    const { knowledgeSnapshot } = await import('../lib/knowledge-index');
    const { eq, inArray } = await import('drizzle-orm');
    const ids: string[] = [];
    try {
      expect(await getRecentStudyMaterials()).toEqual([]);
      const book = await createStudyResource({ title: 'Resume book', kind: 'pdf', fileName: `${randomUUID()}.pdf`, byteSize: 20 });
      ids.push(book.id);
      const chapter = await editStudyUnit(book.id, { title: 'Chapter two', parentId: null, pageStart: 12, pageEnd: 20, sourceUrl: null });
      const course = await createStudyResource({ title: 'Resume course', kind: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      ids.push(course.id);
      const untouched = await createStudyResource({ title: 'New material', kind: 'external', sourceUrl: 'https://example.com/course' });
      ids.push(untouched.id);
      expect(await getStudyResumeTargets()).toHaveLength(3);
      expect(await getStudyResumeTargets(2)).toHaveLength(2);
      await db.update(studyUnits).set({ updatedAt: new Date('2020-01-01') }).where(inArray(studyUnits.resourceId, ids));
      expect((await getRecentStudyMaterials()).find((row) => row.resourceId === untouched.id)).toMatchObject({ unitId: untouched.unitId, hasOpened: false });

      const cursor = (await knowledgeSnapshot()).cursor;
      expect((await saveStudyPosition(chapter, { page: 17 })).ok).toBe(true);
      const first = (await getRecentStudyMaterials(1))[0];
      expect(first).toMatchObject({ resourceId: book.id, unitId: chapter, lastPage: 17, hasOpened: true });
      expect(new Date(first.updatedAt).getTime()).toBeGreaterThan(new Date('2020-01-01').getTime());
      expect((await knowledgeSnapshot(cursor)).documents).toEqual([]);
      await db.update(studyUnits).set({ updatedAt: new Date('2021-01-01') }).where(eq(studyUnits.id, chapter));
      expect((await saveStudyPosition(course.unitId, { seconds: 125, videoId: 'dQw4w9WgXcQ' })).ok).toBe(true);
      expect((await getRecentStudyMaterials(1))[0]).toMatchObject({ resourceId: course.id, unitId: course.unitId, lastSeconds: 125, lastVideoId: 'dQw4w9WgXcQ' });

      // A stale/cross-material saved chapter never sends resume to another book.
      await db.update(studyResources).set({ lastUnitId: course.unitId }).where(eq(studyResources.id, book.id));
      expect((await getRecentStudyMaterials()).find((row) => row.resourceId === book.id)).toMatchObject({ unitId: book.unitId, hasOpened: false });
      expect(await getRecentStudyMaterials(0)).toEqual([]);
      const pausedQueue = await getTodayQueue('2026-10-24', 0, 0, 'neetcode-150');
      expect(pausedQueue.newProblems).toEqual([]);
      expect(pausedQueue.reviews).toEqual([]);
      await deleteStudyResource(course.id);
      expect((await getRecentStudyMaterials()).some((row) => row.resourceId === course.id)).toBe(false);
    } finally {
      if (ids.length) await db.delete(studyResources).where(inArray(studyResources.id, ids));
      await closeDb();
    }
  });
});
