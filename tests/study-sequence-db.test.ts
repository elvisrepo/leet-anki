import { describe, expect, it } from 'vitest';
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Study sequence storage', () => {
  it('reorders only siblings, rejects stale drags, and preserves notebooks and reading progress', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, placeStudyMaterial, listStudyResources, getStudyUnit, getStudyResumeTargets } = await import('../lib/study-queries');
    const { eq, inArray } = await import('drizzle-orm');
    const resourceIds: string[] = [];
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Course' }), other = await createStudyResource({ kind: 'topic', title: 'Other' });
      resourceIds.push(topic.id, other.id);
      const a = await createStudyResource({ kind: 'external', title: 'A', sourceUrl: 'https://example.com/a', topicId: topic.id }), b = await createStudyResource({ kind: 'external', title: 'B', sourceUrl: 'https://example.com/b', topicId: topic.id }), c = await createStudyResource({ kind: 'external', title: 'C', sourceUrl: 'https://example.com/c', topicId: topic.id });
      const outside = await createStudyResource({ kind: 'external', title: 'Outside', sourceUrl: 'https://example.com', topicId: other.id });
      resourceIds.push(a.id, b.id, c.id, outside.id);
      await db.update(studyUnits).set({ blocks: [{ id: 'keep', type: 'text', text: 'Keep my notes' }], tags: ['keep'] }).where(eq(studyUnits.id, topic.unitId));
      await db.update(studyUnits).set({ lastPage: 17, lastSeconds: 264, lastVideoId: 'dQw4w9WgXcQ' }).where(eq(studyUnits.id, a.unitId));
      await db.update(studyResources).set({ lastUnitId: a.unitId, completed: true }).where(eq(studyResources.id, a.id));
      const before = await getStudyUnit(topic.unitId);
      const order = async () => (await listStudyResources()).filter(item => item.topicId === topic.id).sort((x, y) => x.sortOrder! - y.sortOrder!).map(item => item.id);
      await placeStudyMaterial({ id: c.id, target: a.id, edge: 'before', expectedOrder: [a.id, b.id, c.id] });
      expect(await order()).toEqual([c.id, a.id, b.id]);
      expect(await getStudyUnit(topic.unitId)).toEqual(before);
      expect(await getStudyUnit(a.unitId)).toMatchObject({ lastPage: 17, lastSeconds: 264, lastVideoId: 'dQw4w9WgXcQ' });
      expect((await listStudyResources()).find(item => item.id === a.id)?.completed).toBe(true);
      await expect(placeStudyMaterial({ id: a.id, target: c.id, edge: 'before', expectedOrder: [a.id, b.id, c.id] })).rejects.toThrow('changed elsewhere');
      await expect(placeStudyMaterial({ id: a.id, target: outside.id, edge: 'before', expectedOrder: [c.id, a.id, b.id] })).rejects.toThrow('same topic');
      const changes = await Promise.allSettled([
        placeStudyMaterial({ id: a.id, target: c.id, edge: 'before', expectedOrder: [c.id, a.id, b.id] }),
        placeStudyMaterial({ id: c.id, target: a.id, edge: 'after', expectedOrder: [c.id, a.id, b.id] }),
      ]);
      expect(changes.filter(item => item.status === 'fulfilled')).toHaveLength(1);
      expect(changes.filter(item => item.status === 'rejected')).toHaveLength(1);
      expect((await getStudyResumeTargets()).find(item => item.resourceId === a.id)).toMatchObject({ unitId: a.unitId, lastPage: 17, lastSeconds: 264 });
      expect((await getStudyResumeTargets()).some(item => item.resourceId === topic.id || item.resourceId === other.id)).toBe(false);
      await db.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, topic.id));
      await expect(placeStudyMaterial({ id: a.id, target: c.id, edge: 'before', expectedOrder: await order() })).rejects.toThrow('no longer exists');
      expect((await getStudyResumeTargets()).some(item => item.resourceId === a.id)).toBe(false);
    } finally { if (resourceIds.length) await db.delete(studyResources).where(inArray(studyResources.id, resourceIds)); await closeDb(); }
  });
});
