import { describe, expect, it } from 'vitest';

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)('journal db roundtrip', () => {
  it('creates, saves, loads, lists and deletes an entry', async () => {
    const { createJournalEntry, saveJournalEntry, getJournalEntry, listJournalEntries, deleteJournalEntry } =
      await import('../lib/queries');
    const { newTextBlock, newBoardBlock, newCodeBlock, newProblemBlock } = await import(
      '../lib/journal'
    );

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
        blocks: [newCodeBlock('python', 'print(1)'), newBoardBlock(), newProblemBlock(1)],
      });
      expect(saved).toBe(true);

      const updated = await getJournalEntry(id);
      expect(updated?.title).toBe('Updated');
      expect(updated?.blocks.map((b) => b.type)).toEqual(['code', 'board', 'problem']);
      expect(updated?.blocks[0]).toMatchObject({ language: 'python', code: 'print(1)' });
      expect(updated?.blocks[2]).toMatchObject({ problemId: 1 });

      const listed = await listJournalEntries();
      const listedEntry = listed.find((e) => e.id === id);
      expect(listedEntry).toBeTruthy();
      expect(listedEntry?.preview).toBe('Code snippet');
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

  it('loads problem cards for linked problems', async () => {
    const { db } = await import('../lib/db/client');
    const { problems } = await import('../lib/db/schema');
    const { getProblemCards } = await import('../lib/queries');

    const rows = await db.select({ id: problems.id }).from(problems).limit(2);
    const ids = rows.map((row) => row.id);
    const cards = await getProblemCards([...ids, ...ids, 0, -1]);

    expect(cards).toHaveLength(ids.length);
    const returned = new Set(cards.map((card) => card.id));
    for (const id of ids) expect(returned.has(id)).toBe(true);
    for (const card of cards) {
      expect(card.slug).toBeTruthy();
      expect(card.title).toBeTruthy();
      expect(['easy', 'medium', 'hard']).toContain(card.difficulty);
      expect(['not_started', 'attempted', 'solved', 'mastered']).toContain(card.status);
    }
    expect(await getProblemCards([])).toEqual([]);
    expect(await getProblemCards([99_999_999])).toEqual([]);
  });

  it('cleans up orphaned image assets when blocks or entries are removed', async () => {
    const {
      createJournalEntry,
      createJournalAsset,
      saveJournalEntry,
      deleteJournalEntry,
      getJournalAsset,
    } = await import('../lib/queries');
    const { db } = await import('../lib/db/client');
    const { journalAssets, journalEntries } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const { newTextBlock, newImageBlock } = await import('../lib/journal');

    const assetId = await createJournalAsset('image/png', Buffer.from([1, 2, 3]));
    const entryId = await createJournalEntry({
      entryDate: '2026-01-03',
      title: 'orphan test',
      blocks: [newTextBlock('x'), newImageBlock(assetId)],
    });
    let keepId: number | null = null;

    try {
      expect(await getJournalAsset(assetId)).toBeTruthy();
      // Only uploads older than the grace period are eligible for collection.
      const oldUpload = new Date(Date.now() - 25 * 60 * 60 * 1000);
      await db.update(journalAssets).set({ createdAt: oldUpload }).where(eq(journalAssets.id, assetId));

      // removing the image block triggers an orphan sweep
      const saved = await saveJournalEntry(entryId, {
        title: 'orphan test',
        blocks: [newTextBlock('x')],
      });
      expect(saved).toBe(true);
      expect(await getJournalAsset(assetId)).toBeNull();

      // a referenced asset survives; deleting its entry cleans it up
      keepId = await createJournalAsset('image/png', Buffer.from([4, 5, 6]));
      await db.update(journalAssets).set({ createdAt: oldUpload }).where(eq(journalAssets.id, keepId));
      await saveJournalEntry(entryId, { title: 'orphan test', blocks: [newImageBlock(keepId)] });
      expect(await getJournalAsset(keepId)).toBeTruthy();
      await deleteJournalEntry(entryId);
      expect(await getJournalAsset(keepId)).toBeNull();
    } finally {
      await db.delete(journalEntries).where(eq(journalEntries.id, entryId));
      await db.delete(journalAssets).where(eq(journalAssets.id, assetId));
      if (keepId !== null) {
        await db.delete(journalAssets).where(eq(journalAssets.id, keepId));
      }
    }
  });
});
