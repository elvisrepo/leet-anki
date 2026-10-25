import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('journal optimistic concurrency in an isolated database', () => {
  it('rejects stale snapshots, preserves quick additions, and copies drafts idempotently with their organization', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { journalEntries } = await import('../lib/db/schema');
    const { createJournalEntry, getJournalEntry, organizeJournalEntry, appendQuickJournalText, deleteJournalEntry } = await import('../lib/queries');
    const { saveEntry, reserveJournalCopy, copyEntryDraft, loadLatestJournalEntry } = await import('../app/actions');
    const { eq } = await import('drizzle-orm');
    const ids: number[] = [];
    try {
      const id = await createJournalEntry({ entryDate: '2026-10-25', title: 'Original', blocks: [{ id: 'body', type: 'text', text: 'Initial' }] }); ids.push(id);
      const base = (await getJournalEntry(id))!;
      expect(await saveEntry({ ...base, version: undefined })).toMatchObject({ ok: false, conflict: true });
      const results = await Promise.all([saveEntry({ ...base, title: 'One', tags: ['one'], pinned: true }), saveEntry({ ...base, title: 'Two', tags: ['two'], pinned: false })]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok && result.conflict)).toHaveLength(1);
      const latest = (await getJournalEntry(id))!;
      expect(latest.version).not.toBe(base.version);
      expect(await saveEntry({ ...base, blocks: [] })).toMatchObject({ ok: false, conflict: true });
      expect((await getJournalEntry(id))?.blocks).toEqual(base.blocks);
      const continued = await saveEntry({ ...latest, title: 'Next save' }); expect(continued.ok).toBe(true);
      if (continued.ok) expect(continued.version).toBe((await getJournalEntry(id))?.version);
      const beforeOrganization = (await getJournalEntry(id))!;
      await organizeJournalEntry(id, { tags: ['organized'], pinned: true });
      expect(await saveEntry(beforeOrganization)).toMatchObject({ ok: false, conflict: true });
      const beforeAppend = (await getJournalEntry(id))!;
      expect(await appendQuickJournalText('2026-10-25', 'Quick addition')).toMatchObject({ id, created: false });
      expect(await saveEntry(beforeAppend)).toMatchObject({ ok: false, conflict: true });
      const appended = (await getJournalEntry(id))!;
      expect(appended.blocks).toHaveLength(2); expect(appended.tags).toEqual(['organized']); expect(appended.pinned).toBe(true);
      // Link pinning may alter blocks without changing the timestamp.
      await db.update(journalEntries).set({ blocks: [{ id: 'linked', type: 'text', text: 'External link update' }] }).where(eq(journalEntries.id, id));
      expect(await saveEntry(appended)).toMatchObject({ ok: false, conflict: true });
      const reserved = await reserveJournalCopy(); expect(reserved.ok).toBe(true); if (!reserved.ok) return; ids.push(reserved.id);
      const draft = { id: reserved.id, entryDate: base.entryDate, title: 'Recovered', blocks: base.blocks, tags: ['draft'], pinned: true };
      expect(await copyEntryDraft(draft)).toEqual({ ok: true, id: reserved.id });
      expect(await copyEntryDraft(draft)).toEqual({ ok: true, id: reserved.id });
      expect(await getJournalEntry(reserved.id)).toMatchObject({ entryDate: base.entryDate, title: 'Recovered (draft copy)', blocks: base.blocks, tags: ['draft'], pinned: true });
      expect((await loadLatestJournalEntry(id))?.blocks).toEqual([{ id: 'linked', type: 'text', text: 'External link update' }]);
      expect((await copyEntryDraft({ ...draft, id, title: 'Existing entry collision' })).ok).toBe(false);
      expect((await getJournalEntry(id))?.title).toBe('Next save');
      await deleteJournalEntry(id);
      expect(await saveEntry(appended)).toMatchObject({ ok: false, conflict: true });
      expect(await loadLatestJournalEntry(id)).toBeNull();
    } finally { for (const id of ids) await deleteJournalEntry(id); await closeDb(); }
  });
});
