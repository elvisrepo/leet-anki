import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Notes Trash in an isolated database', () => {
  it('hides trashed notes, protects their images, restores identity and pins, and round-trips Trash in backups', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, knowledgeFolders, journalAssets } = await import('../lib/db/schema');
    const { getKnowledgeNote, getTrashedNotes, getKnowledgeSnapshot, getPinnedKnowledgeNoteIds, setKnowledgeNotePinned } = await import('../lib/knowledge-queries');
    const { deleteNote, restoreNote, permanentlyDeleteNote, saveNote, deleteFolder } = await import('../app/notes/actions');
    const { createJournalAsset, deleteOrphanJournalAssets, getJournalAsset, getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { validateExport } = await import('../lib/backup');
    const { eq, sql } = await import('drizzle-orm');
    const { isMissingDocumentLink } = await import('../lib/document-link-state');
    const id = crypto.randomUUID(), sourceId = crypto.randomUUID(); let assetId: number | undefined;
    try {
      assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '2 days'` }).where(eq(journalAssets.id, assetId));
      await db.insert(knowledgeFolders).values({ path: 'Trash test folder' }).onConflictDoNothing();
      const blocks = [{ id: 'image', type: 'image' as const, assetId }];
      await db.insert(knowledgeNotes).values([{ id, title: 'Recover this note', folder: 'Trash test folder', tags: ['recoverable'], blocks }, { id: sourceId, title: 'Backlink', blocks: [{ id: 'link', type: 'text', text: `[Target](/notes/${id})` }] }]);
      await setKnowledgeNotePinned(id, true);
      const base = (await getKnowledgeNote(id))!;
      expect(await permanentlyDeleteNote(id)).toMatchObject({ ok: false });
      expect((await deleteNote(id, base.version)).ok).toBe(true);
      expect(await getKnowledgeNote(id)).toBeNull();
      expect(await getPinnedKnowledgeNoteIds()).not.toContain(id);
      expect(await getTrashedNotes()).toEqual(expect.arrayContaining([expect.objectContaining({ id, title: base.title, folder: base.folder, tags: base.tags, blockCount: 1 })]));
      let snapshot = await getKnowledgeSnapshot();
      expect(snapshot.documents.some((doc) => doc.id === `note:${id}`)).toBe(false);
      expect(isMissingDocumentLink(`/notes/${id}`, new Set(snapshot.documents.map((doc) => doc.id)), true)).toBe(true);
      expect(snapshot.documents.find((doc) => doc.id === `note:${sourceId}`)?.outgoing).not.toContain(`note:${id}`);
      expect(await saveNote({ ...base, title: 'Stale resurrection' })).toMatchObject({ ok: false, conflict: true });
      await deleteOrphanJournalAssets(); expect(await getJournalAsset(assetId)).not.toBeNull();
      expect((await deleteFolder('Trash test folder')).ok).toBe(true);
      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      expect(backup.knowledgeNotes.find((note: { id: string }) => note.id === id).deletedAt).toEqual(expect.any(String));
      expect(validateExport(backup).ok).toBe(true);
      const invalid = structuredClone(backup); invalid.knowledgeNotes.find((note: { id: string }) => note.id === id).deletedAt = 'invalid'; expect(validateExport(invalid).ok).toBe(false);
      await applyImportPayload(backup);
      expect(await getKnowledgeNote(id)).toBeNull();
      expect((await restoreNote(id)).ok).toBe(true);
      const restored = (await getKnowledgeNote(id))!;
      expect(restored).toMatchObject({ id, title: base.title, folder: base.folder, tags: base.tags });
      expect(restored.blocks[0].type).toBe('image');
      expect(await getPinnedKnowledgeNoteIds()).toContain(id);
      expect(await saveNote(base)).toMatchObject({ ok: false, conflict: true });
      snapshot = await getKnowledgeSnapshot();
      expect(snapshot.documents.find((doc) => doc.id === `note:${sourceId}`)?.outgoing).toContain(`note:${id}`);
      expect(isMissingDocumentLink(`/notes/${id}`, new Set(snapshot.documents.map((doc) => doc.id)), true)).toBe(false);
      expect(await permanentlyDeleteNote(id)).toMatchObject({ ok: false });
      expect((await deleteNote(id, restored.version)).ok).toBe(true);
      expect((await permanentlyDeleteNote(id)).ok).toBe(true);
      expect(await getTrashedNotes()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
      expect((await restoreNote(id)).ok).toBe(false);
      // Backups without the new field still import notes as active.
      delete backup.knowledgeNotes.find((note: { id: string }) => note.id === id).deletedAt;
      await applyImportPayload(backup); expect(await getKnowledgeNote(id)).not.toBeNull();
    } finally {
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, id)); await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, sourceId));
      await db.delete(knowledgeFolders).where(eq(knowledgeFolders.path, 'Trash test folder')); await closeDb();
    }
  });
});
