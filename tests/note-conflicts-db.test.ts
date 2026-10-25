import { describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('note optimistic concurrency in an isolated database', () => {
  it('rejects stale/missing versions, allows one racing writer, detects folder edits, and keeps an idempotent draft copy', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes } = await import('../lib/db/schema');
    const { getKnowledgeNote } = await import('../lib/knowledge-queries');
    const { saveNote, copyNoteDraft } = await import('../app/notes/actions');
    const { eq, inArray } = await import('drizzle-orm');
    const id = crypto.randomUUID(), copyId = crypto.randomUUID();
    try {
      await db.insert(knowledgeNotes).values({ id, title: 'Concurrent note' });
      const base = (await getKnowledgeNote(id))!;
      expect(base.version).toMatch(/^[a-f0-9]{32}$/);
      expect(await saveNote({ ...base, version: undefined })).toMatchObject({ ok: false, conflict: true });
      const results = await Promise.all([
        saveNote({ ...base, tags: ['one'] }), saveNote({ ...base, tags: ['two'] }),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok && result.conflict)).toHaveLength(1);
      const latest = (await getKnowledgeNote(id))!;
      expect(latest.version).not.toBe(base.version);
      expect(await saveNote({ ...base, title: 'Stale overwrite' })).toMatchObject({ ok: false, conflict: true });
      expect((await getKnowledgeNote(id))?.title).toBe('Concurrent note');
      const continued = await saveNote({ ...latest, blocks: [{ id: 'text', type: 'text', text: 'Next save' }] });
      expect(continued.ok).toBe(true);
      if (continued.ok) expect(continued.version).toBe((await getKnowledgeNote(id))?.version);
      const beforeRename = (await getKnowledgeNote(id))!;
      expect((await saveNote({ ...beforeRename, blocks: [{ id: 'self', type: 'text', text: '[[Concurrent note]]' }] })).ok).toBe(true);
      const selfLinked = (await getKnowledgeNote(id))!;
      expect((await saveNote({ ...selfLinked, title: 'Renamed note' })).ok).toBe(true);
      const beforeFolder = (await getKnowledgeNote(id))!;
      await db.update(knowledgeNotes).set({ folder: 'Moved' }).where(eq(knowledgeNotes.id, id));
      expect(await saveNote({ ...beforeFolder, title: 'Would undo move' })).toMatchObject({ ok: false, conflict: true });
      const copy = { ...base, id: copyId, title: 'My work', tags: ['draft'], blocks: [{ id: 'text', type: 'text' as const, text: 'Recover me' }] };
      expect(await copyNoteDraft(copy)).toMatchObject({ ok: true, id: copyId });
      expect(await copyNoteDraft(copy)).toMatchObject({ ok: true, id: copyId });
      expect(await getKnowledgeNote(copyId)).toMatchObject({ title: 'My work (draft copy)', tags: ['draft'], blocks: copy.blocks });
      expect((await getKnowledgeNote(id))?.folder).toBe('Moved');
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, id));
      expect(await saveNote(beforeFolder)).toMatchObject({ ok: false, conflict: true });
    } finally { await db.delete(knowledgeNotes).where(inArray(knowledgeNotes.id, [id, copyId])); await closeDb(); }
  });
});
