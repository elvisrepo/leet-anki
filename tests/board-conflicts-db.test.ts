import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('workspace drawing concurrency in an isolated database', () => {
  it('allows one initial/racing save, rejects stale clear/history writes, and preserves images in a copy', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, knowledgeNotes, designBoards } = await import('../lib/db/schema');
    const { saveBoard, loadLatestBoard, copyBoardDraft } = await import('../app/actions');
    const { getProblemDetail } = await import('../lib/queries');
    const { getKnowledgeNote } = await import('../lib/knowledge-queries');
    const { drawingScene, readDrawingScene } = await import('../lib/excalidraw-scene');
    const { eq } = await import('drizzle-orm');
    const copyId = crypto.randomUUID(); let topicId: number | undefined;
    try {
      const [topic] = await db.insert(topics).values({ slug: 'concurrent-boards', name: 'Concurrent boards', sortOrder: 0 }).returning(); topicId = topic.id;
      const [problem] = await db.insert(problems).values({ slug: 'concurrent-board', title: 'Concurrent board', topicId, difficulty: 'easy', orderInTopic: 1, leetcodeUrl: '' }).returning();
      expect(await loadLatestBoard(problem.id)).toEqual({ scene: null, version: 'absent' });
      expect((await getProblemDetail(problem.slug))?.boardVersion).toBe('absent');
      const scene = readDrawingScene({ elements: [{ id: 'image', fileId: 'file' }], files: { file: { id: 'file', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 } } });
      expect(await saveBoard({ problemId: problem.id, scene })).toMatchObject({ ok: false, conflict: true });
      const initial = await Promise.all([saveBoard({ problemId: problem.id, scene, version: 'absent' }), saveBoard({ problemId: problem.id, scene: drawingScene([{ id: 'other' }]), version: 'absent' })]);
      expect(initial.filter(r=>r.ok)).toHaveLength(1); expect(initial.filter(r=>!r.ok && r.conflict)).toHaveLength(1);
      const base = await loadLatestBoard(problem.id);
      const updates = await Promise.all([saveBoard({ problemId: problem.id, scene, version: base.version }), saveBoard({ problemId: problem.id, scene: drawingScene([{ id: 'new' }]), version: base.version })]);
      expect(updates.filter(r=>r.ok)).toHaveLength(1);
      expect(updates.filter(r=>!r.ok && r.conflict)).toHaveLength(1);
      const latest = await loadLatestBoard(problem.id);
      expect((await getProblemDetail(problem.slug))?.boardVersion).toBe(latest.version);
      expect(await saveBoard({ problemId: problem.id, scene: drawingScene([]), version: base.version })).toMatchObject({ ok: false, conflict: true });
      expect(await loadLatestBoard(problem.id)).toEqual(latest);
      expect(await copyBoardDraft({ id: copyId, problemId: problem.id, scene })).toMatchObject({ ok: true, id: copyId });
      expect(await copyBoardDraft({ id: copyId, problemId: problem.id, scene })).toMatchObject({ ok: true, id: copyId });
      expect((await getKnowledgeNote(copyId))?.blocks).toEqual([{ id: 'drawing', type: 'board', scene }]);
      expect(await loadLatestBoard(problem.id)).toEqual(latest);
      await db.delete(designBoards).where(eq(designBoards.problemId, problem.id));
      expect(await saveBoard({ problemId: problem.id, scene, version: latest.version })).toMatchObject({ ok: false, conflict: true });
    } finally {
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, copyId));
      if (topicId !== undefined) { await db.delete(problems).where(eq(problems.topicId, topicId)); await db.delete(topics).where(eq(topics.id, topicId)); }
      await closeDb();
    }
  });
});
