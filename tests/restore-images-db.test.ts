import { afterAll, beforeEach, describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('images in repeated restores', async () => {
  // Skipped suites still run this callback, so only connect when a database was provided.
  if (!process.env.KNOWLEDGE_ISOLATED_DB) { it('needs an isolated database', () => {}); return; }
  const { db, closeDb } = await import('../lib/db/client');
  const { journalAssets, journalEntries, knowledgeNotes } = await import('../lib/db/schema');
  const { applyImportPayload, createJournalAsset, deleteOrphanJournalAssets, getExportPayload, getJournalAsset } = await import('../lib/queries');
  const { newImageBlock } = await import('../lib/journal');
  const { asc, sql } = await import('drizzle-orm');
  const images = () => db.select().from(journalAssets).orderBy(asc(journalAssets.id));
  const noteImage = async () => {
    const [note] = await db.select().from(knowledgeNotes);
    const block = note.blocks[0];
    return block.type === 'image' ? getJournalAsset(block.assetId) : null;
  };
  beforeEach(async () => { await db.delete(journalEntries); await db.delete(knowledgeNotes); await db.delete(journalAssets); });
  afterAll(closeDb);

  it('does not grow, and keeps every document pointing at its own image', async () => {
    const png = await createJournalAsset('image/png', Buffer.from('same bytes')), jpeg = await createJournalAsset('image/jpeg', Buffer.from('same bytes'));
    await db.insert(knowledgeNotes).values({ id: 'note', title: 'Note', blocks: [newImageBlock(png), { id: 'inline', type: 'text', text: `![x](/api/assets/${jpeg})` }] });
    const backup = await getExportPayload();
    for (let i = 0; i < 3; i++) await applyImportPayload(await getExportPayload());
    await applyImportPayload(backup);
    expect((await images()).map((row) => row.id)).toEqual([png, jpeg]);
    expect(await noteImage()).toMatchObject({ mimeType: 'image/png' });
    expect((await db.select().from(knowledgeNotes))[0].blocks[1]).toMatchObject({ text: `![x](/api/assets/${jpeg})` });
  });

  it('adds missing images, and never trusts an ID that now holds a different image', async () => {
    const id = await createJournalAsset('image/png', Buffer.from('original'));
    await db.insert(knowledgeNotes).values({ id: 'note', title: 'Note', blocks: [newImageBlock(id)] });
    const backup = await getExportPayload();
    await db.update(journalAssets).set({ bytes: Buffer.from('replaced') });
    await db.insert(journalEntries).values({ entryDate: '2026-12-24', blocks: [newImageBlock(id)] });
    // An older backup without a journal leaves entries and their images alone.
    await applyImportPayload({ ...backup, journalEntries: undefined });
    expect((await noteImage())?.bytes).toEqual(Buffer.from('original'));
    expect((await getJournalAsset(id))?.bytes).toEqual(Buffer.from('replaced'));
    expect(await images()).toHaveLength(2);
  });

  it('keeps a reused image when cleanup runs during or right after the restore', async () => {
    const id = await createJournalAsset('image/png', Buffer.from('old upload'));
    await db.insert(knowledgeNotes).values({ id: 'note', title: 'Note', blocks: [newImageBlock(id)] });
    const backup = await getExportPayload();
    for (let i = 0; i < 10; i++) {
      await db.delete(knowledgeNotes);
      await db.update(journalAssets).set({ createdAt: sql`now() - interval '2 days'` });
      await Promise.all([applyImportPayload(backup), deleteOrphanJournalAssets(), deleteOrphanJournalAssets()]);
      expect((await noteImage())?.bytes).toEqual(Buffer.from('old upload'));
      expect(await images()).toHaveLength(1);
    }
  });
});
