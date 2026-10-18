import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('journal db roundtrip', () => {
  it('creates, saves, loads, lists and deletes an entry', async () => {
    const { createJournalEntry, saveJournalEntry, getJournalEntry, listJournalEntries, deleteJournalEntry } =
      await import('../lib/queries');
    const { newTextBlock, newBoardBlock } = await import('../lib/journal');

    const id = await createJournalEntry({
      entryDate: '2026-01-02',
      title: 'Test entry',
      blocks: [newTextBlock('hello journal')],
    });

    try {
      const entry = await getJournalEntry(id);
      expect(entry?.title).toBe('Test entry');
      expect(entry?.blocks).toHaveLength(1);
      expect(entry?.blocks[0]).toMatchObject({ type: 'text', text: 'hello journal' });

      const saved = await saveJournalEntry(id, {
        title: 'Updated',
        blocks: [newBoardBlock()],
      });
      expect(saved).toBe(true);

      const updated = await getJournalEntry(id);
      expect(updated?.title).toBe('Updated');
      expect(updated?.blocks[0]?.type).toBe('board');

      const listed = await listJournalEntries();
      expect(listed.some((e) => e.id === id)).toBe(true);
    } finally {
      await deleteJournalEntry(id);
    }

    expect(await getJournalEntry(id)).toBeNull();
  });

  it('stores and loads image assets byte-exact', async () => {
    const { db } = await import('../lib/db/client');
    const { journalAssets } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const { createJournalAsset, getJournalAsset } = await import('../lib/queries');

    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 1, 2, 3]);
    const id = await createJournalAsset('image/png', bytes);

    try {
      const asset = await getJournalAsset(id);
      expect(asset?.mimeType).toBe('image/png');
      expect(Buffer.from(asset!.bytes).equals(bytes)).toBe(true);
    } finally {
      await db.delete(journalAssets).where(eq(journalAssets.id, id));
    }

    expect(await getJournalAsset(id)).toBeNull();
  });
});
