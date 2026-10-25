import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('journal snapshot saves in an isolated database', () => {
  it('saves body and organization together, rejects invalid metadata, and preserves older callers', async () => {
    const { closeDb } = await import('../lib/db/client');
    const { createJournalEntry, deleteJournalEntry, getJournalEntry, saveJournalEntry } = await import('../lib/queries');
    const { saveEntry } = await import('../app/actions');
    const { newTextBlock } = await import('../lib/journal');
    let id: number | undefined;
    try {
      id = await createJournalEntry({ entryDate: '2026-10-24', title: 'Before', blocks: [] });
      const blocks = [newTextBlock('Recovered entry body')];
      expect(await saveEntry({ id, title: 'Recovered', blocks, tags: ['reflection'], pinned: true, version: (await getJournalEntry(id))!.version })).toMatchObject({ ok: true, version: expect.any(String) });
      expect(await getJournalEntry(id)).toMatchObject({ title: 'Recovered', blocks, tags: ['reflection'], pinned: true });
      expect((await saveEntry({ id, title: 'Invalid', blocks, tags: ['x'.repeat(51)], pinned: false })).ok).toBe(false);
      expect(await getJournalEntry(id)).toMatchObject({ title: 'Recovered', tags: ['reflection'], pinned: true });
      await saveJournalEntry(id, { title: 'Body-only caller', blocks });
      expect(await getJournalEntry(id)).toMatchObject({ title: 'Body-only caller', tags: ['reflection'], pinned: true });
    } finally { if (id !== undefined) await deleteJournalEntry(id); await closeDb(); }
  });
});
