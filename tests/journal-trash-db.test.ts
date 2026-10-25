import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Journal Trash in an isolated database', () => {
  it('retains date/content/images, hides trash from quick additions and links, restores identity, and preserves backup state', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, journalAssets } = await import('../lib/db/schema');
    const { createJournalEntry, getJournalEntry, listJournalEntries, getJournalEntryByDate, getTrashedJournalEntries, organizeJournalEntry, appendQuickJournalText, createJournalAsset, getJournalAsset, deleteOrphanJournalAssets, getExportPayload, applyImportPayload, deleteJournalEntry } = await import('../lib/queries');
    const { deleteEntry, restoreEntry, permanentlyDeleteEntry, saveEntry } = await import('../app/actions');
    const { getKnowledgeSnapshot } = await import('../lib/knowledge-queries');
    const { validateExport } = await import('../lib/backup');
    const { eq, sql } = await import('drizzle-orm');
    const ids: number[] = [], sourceId = crypto.randomUUID();
    try {
      const assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '2 days'` }).where(eq(journalAssets.id, assetId));
      const id = await createJournalEntry({ entryDate: '2026-10-25', title: 'Recover journal', blocks: [{ id: 'image', type: 'image', assetId }, { id: 'body', type: 'text', text: 'Keep this reflection' }] }); ids.push(id);
      await organizeJournalEntry(id, { tags: ['recoverable'], pinned: true });
      await db.insert(knowledgeNotes).values({ id: sourceId, title: 'Linked journal', blocks: [{ id: 'link', type: 'text', text: `[Journal](/journal/${id})` }] });
      const base = (await getJournalEntry(id))!;
      expect((await permanentlyDeleteEntry(id)).ok).toBe(false);
      expect((await deleteEntry(id, base.version)).ok).toBe(true);
      expect(await getJournalEntry(id)).toBeNull(); expect(await getJournalEntryByDate(base.entryDate)).toBeNull();
      expect((await listJournalEntries()).some((row) => row.id === id)).toBe(false);
      expect(await getTrashedJournalEntries()).toEqual(expect.arrayContaining([expect.objectContaining({ id, entryDate: base.entryDate, title: base.title, tags: base.tags, pinned: true, blockCount: 2 })]));
      let snapshot = await getKnowledgeSnapshot();
      expect(snapshot.documents.some((doc) => doc.id === `journal:${id}`)).toBe(false);
      expect(snapshot.documents.find((doc) => doc.id === `note:${sourceId}`)?.outgoing).not.toContain(`journal:${id}`);
      expect(await saveEntry(base)).toMatchObject({ ok: false, conflict: true }); expect(await organizeJournalEntry(id, { pinned: false })).toBe(false);
      await deleteOrphanJournalAssets(); expect(await getJournalAsset(assetId)).not.toBeNull();
      const addition = (await appendQuickJournalText(base.entryDate, 'Fresh quick entry'))!; ids.push(addition.id); expect(addition.created).toBe(true); expect(addition.id).not.toBe(id);
      const backup = JSON.parse(JSON.stringify(await getExportPayload())); expect(validateExport(backup).ok).toBe(true);
      expect(backup.journalEntries.find((row: { id: number }) => row.id === id).deletedAt).toEqual(expect.any(String));
      const invalid = structuredClone(backup); invalid.journalEntries.find((row: { id: number }) => row.id === id).deletedAt = 'invalid'; expect(validateExport(invalid).ok).toBe(false);
      await applyImportPayload(backup); expect(await getJournalEntry(id)).toBeNull();
      expect((await restoreEntry(id)).ok).toBe(true);
      const restored = (await getJournalEntry(id))!; expect(restored).toMatchObject({ id, entryDate: base.entryDate, title: base.title, tags: base.tags, pinned: true });
      expect(await saveEntry(base)).toMatchObject({ ok: false, conflict: true });
      snapshot = await getKnowledgeSnapshot(); expect(snapshot.documents.find((doc) => doc.id === `note:${sourceId}`)?.outgoing).toContain(`journal:${id}`);
      expect((await permanentlyDeleteEntry(id)).ok).toBe(false);
      const image = restored.blocks.find((block) => block.type === 'image')!; if (image.type !== 'image') throw new Error('Missing recovered image');
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '2 days'` }).where(eq(journalAssets.id, image.assetId));
      expect((await deleteEntry(id, restored.version)).ok).toBe(true); expect((await permanentlyDeleteEntry(id)).ok).toBe(true);
      expect(await getJournalAsset(image.assetId)).toBeNull(); expect((await restoreEntry(id)).ok).toBe(false);
      delete backup.journalEntries.find((row: { id: number }) => row.id === id).deletedAt;
      await applyImportPayload(backup); expect(await getJournalEntry(id)).not.toBeNull();
    } finally { for (const id of ids) await deleteJournalEntry(id); await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, sourceId)); await closeDb(); }
  });
});
