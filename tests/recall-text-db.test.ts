import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Decks and Anki text imports in an isolated database', () => {
  it('previews, imports, deduplicates, updates without changing schedules/sources, filters decks and restores metadata', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { knowledgeNotes, recallCards, recallDecks } = await import('../lib/db/schema');
    const { createRecallCard, createRecallDeck, deleteRecallCard, loadRecallCards, recallDeckOptions, renameRecallDeck, gradeRecallCard } = await import('../app/recall/actions');
    const { previewRecallImport, importRecallText } = await import('../app/recall/text-actions');
    const { parseRecallText } = await import('../lib/recall-text');
    const { exportRecallText } = await import('../lib/recall-text-export');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { inArray, eq } = await import('drizzle-orm');
    const initialIds = new Set((await db.select({ id: recallCards.id }).from(recallCards)).map((r) => r.id));
    const noteId = crypto.randomUUID();
    const newDeck = 'Operating systems';
    try {
      expect(await createRecallDeck('   ')).toMatchObject({ ok: false });
      expect(await createRecallDeck('General')).toMatchObject({ ok: false });
      const attempts = await Promise.all([createRecallDeck(' Operating  systems '), createRecallDeck(newDeck)]);
      expect(attempts.filter(({ ok }) => ok)).toHaveLength(1);
      expect((await recallDeckOptions()).decks.find(({ name }) => name === newDeck)).toEqual({
        name: newDeck, total: 0, due: 0, new: 0, learning: 0, review: 0,
      });
      const deckCardId = crypto.randomUUID();
      expect(await createRecallCard({ id: deckCardId, question: 'What is a process?', answer: 'An instance of a running program.', source: {}, deck: newDeck })).toMatchObject({ ok: true });
      expect((await recallDeckOptions()).decks.filter(({ name }) => name === newDeck)).toEqual([
        { name: newDeck, total: 1, due: 1, new: 1, learning: 0, review: 0 },
      ]);
      expect(await deleteRecallCard(deckCardId)).toMatchObject({ ok: true });
      const id = crypto.randomUUID();
      await db.insert(knowledgeNotes).values({ id: noteId, title: 'Replication' });
      expect((await createRecallCard({ id, question: 'Why replicate?', answer: 'Availability', source: { noteId }, deck: 'DDIA', tags: ['Replication'] })).ok).toBe(true);
      expect((await createRecallCard({ id: crypto.randomUUID(), question: 'Python?', answer: 'Language', source: {}, deck: 'Python' })).ok).toBe(true);
      expect(await loadRecallCards({ deck: 'DDIA' })).toHaveLength(1); expect(await loadRecallCards({ tag: 'replication' })).toHaveLength(1);
      expect((await recallDeckOptions()).decks.some((deck) => deck.name === 'DDIA')).toBe(true);
      expect(await createRecallDeck('DDIA')).toMatchObject({ ok: false });
      expect((await gradeRecallCard({ id: crypto.randomUUID(), cardId: id, version: 0, rating: 'easy' })).ok).toBe(true);
      const [before] = await loadRecallCards({ deck: 'DDIA' });
      const text = exportRecallText([{ ...before, answer: 'Fault tolerance and availability.' }], 'tsv', 'http://localhost:3000');
      const table = parseRecallText(text);
      const options = { delimiter: 'auto' as const, header: table.header, html: table.html, defaultDeck: 'General', duplicates: 'skip' as 'skip' | 'update', columns: table.columns };
      let preview = await previewRecallImport(text, options); if (!preview.ok) throw new Error(preview.error);
      expect(preview.rows[0].status).toBe('skip'); options.duplicates = 'update';
      preview = await previewRecallImport(text, options); if (!preview.ok) throw new Error(preview.error);
      expect(preview.rows[0].status).toBe('update'); expect(preview.rows[0].answer).toBe('Fault tolerance and availability.');
      expect((await importRecallText(text, options, preview.fingerprint)).ok).toBe(true);
      const [updated] = await loadRecallCards({ deck: 'DDIA' });
      expect(updated.answer).toBe('Fault tolerance and availability.'); expect(updated.schedule).toEqual(before.schedule); expect(updated.source).toEqual(before.source);
      expect((await importRecallText(text, options, preview.fingerprint)).ok).toBe(false);
      const fresh = 'Front,Back,Deck,Tags\n"Question, one",Answer,Networks,tcp\nCloze,{{c1::hidden}},Networks,\nImage,<img src="x">,Networks,';
      const parsed = parseRecallText(fresh), opts = { ...options, html: true, header: true, columns: parsed.columns, duplicates: 'skip' as const };
      const newPreview = await previewRecallImport(fresh, opts); if (!newPreview.ok) throw new Error(newPreview.error);
      expect(newPreview.rows.map((r) => r.status)).toEqual(['new', 'invalid', 'invalid']);
      expect(await importRecallText(fresh, opts, newPreview.fingerprint)).toMatchObject({ ok: true, added: 1, invalid: 2 });
      const repeated = await previewRecallImport(fresh, opts); if (!repeated.ok) throw new Error(repeated.error); expect(repeated.rows[0].status).toBe('skip');
      expect((await renameRecallDeck('DDIA', 'Books')).ok).toBe(true);
      const [moved] = await loadRecallCards({ deck: 'Books' }); expect(moved.schedule).toEqual(before.schedule); expect(moved.source.noteId).toBe(noteId);
      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      expect(backup.recall.decks).toContain(newDeck);
      await db.delete(recallDecks).where(eq(recallDecks.name, newDeck));
      await applyImportPayload(backup);
      expect((await recallDeckOptions()).decks).toContainEqual(expect.objectContaining({ name: newDeck, total: 0 }));
      expect((await loadRecallCards({ deck: 'Books' }))[0].tags).toEqual(['replication']);
      delete backup.recall.decks;
      for (const card of backup.recall.cards) { delete card.deck; delete card.tags; delete card.sourceUrl; delete card.importKey; }
      await applyImportPayload(backup); expect((await db.select().from(recallCards)).every((card) => card.deck === 'General')).toBe(true);
    } finally {
      const own = (await db.select({ id: recallCards.id }).from(recallCards)).map((r) => r.id).filter((id) => !initialIds.has(id));
      if (own.length) await db.delete(recallCards).where(inArray(recallCards.id, own));
      await db.delete(recallDecks).where(eq(recallDecks.name, newDeck));
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, noteId)); await closeDb();
    }
  });
});
