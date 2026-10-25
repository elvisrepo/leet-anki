import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('study note optimistic concurrency in an isolated database', () => {
  it('rejects stale bodies while allowing reading progress, and recovers deleted-material drafts as standalone notes', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits, knowledgeNotes } = await import('../lib/db/schema');
    const { createStudyResource, getStudyUnit } = await import('../lib/study-queries');
    const { saveStudyNote, saveStudyPosition, loadLatestStudyNote, deleteStudyResource, permanentlyDeleteStudyItem } = await import('../app/study/actions');
    const { copyNoteDraft } = await import('../app/notes/actions');
    const { getKnowledgeNote } = await import('../lib/knowledge-queries');
    const { eq } = await import('drizzle-orm');
    let resourceId: string | undefined;
    const copyId = crypto.randomUUID();
    try {
      const created = await createStudyResource({ title: 'Concurrent study', kind: 'external', sourceUrl: 'https://example.com/course' }); resourceId = created.id;
      const base = (await getStudyUnit(created.unitId))!;
      expect(await saveStudyNote({ ...base, version: undefined })).toMatchObject({ ok: false, conflict: true });
      expect((await saveStudyPosition(base.id, { page: 12, seconds: 45, completed: true })).ok).toBe(true);
      expect((await getStudyUnit(base.id))?.version).toBe(base.version);
      const blocks = [{ id: 'body', type: 'text' as const, text: 'Chapter explanation and source citation' }];
      const first = await saveStudyNote({ ...base, blocks, tags: ['reading'] }); expect(first.ok).toBe(true);
      const latest = (await getStudyUnit(base.id))!;
      if (first.ok) expect(first.version).toBe(latest.version);
      expect(latest).toMatchObject({ lastPage: 12, lastSeconds: 45, completed: true });
      const results = await Promise.all([saveStudyNote({ ...latest, tags: ['one'] }), saveStudyNote({ ...latest, tags: ['two'] })]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.conflict)).toHaveLength(1);
      expect(await saveStudyNote({ ...base, blocks: [] })).toMatchObject({ ok: false, conflict: true });
      expect((await loadLatestStudyNote(base.id))?.blocks).toEqual(blocks);
      const beforeLink = (await getStudyUnit(base.id))!;
      await db.update(studyUnits).set({ blocks: [{ id: 'external', type: 'text', text: 'Link rewrite elsewhere' }] }).where(eq(studyUnits.id, base.id));
      expect(await saveStudyNote(beforeLink)).toMatchObject({ ok: false, conflict: true });
      // Keep the draft independently of a removed chapter/material and its PDF/course progress.
      expect((await deleteStudyResource(resourceId)).ok).toBe(true);
      expect(await loadLatestStudyNote(base.id)).toBeNull();
      expect(await saveStudyNote(beforeLink)).toMatchObject({ ok: false, conflict: true });
      const draft = { id: copyId, title: 'Recovered chapter', folder: '', tags: ['draft'], blocks };
      expect(await copyNoteDraft(draft)).toMatchObject({ ok: true, id: copyId });
      expect(await copyNoteDraft(draft)).toMatchObject({ ok: true, id: copyId });
      expect(await getKnowledgeNote(copyId)).toMatchObject({ title: 'Recovered chapter (draft copy)', tags: ['draft'], blocks });
    } finally {
      if (resourceId) { await deleteStudyResource(resourceId); await permanentlyDeleteStudyItem('material', resourceId); }
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, copyId)); await closeDb();
    }
  });
});
