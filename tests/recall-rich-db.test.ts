import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Rich recall persistence', () => {
  it('creates independent reverse/cloze schedules atomically, keeps rich round trips and restores image references', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { recallCards, journalAssets } = await import('../lib/db/schema');
    const { createRecallCard, editRecallCard, loadRecallCards, gradeRecallCard } = await import('../app/recall/actions');
    const { previewRecallImport, importRecallText } = await import('../app/recall/text-actions');
    const { exportRecallText } = await import('../lib/recall-text-export');
    const { parseRecallText } = await import('../lib/recall-text');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { eq } = await import('drizzle-orm');
    const deck = 'Rich test ' + crypto.randomUUID();
    let assetId: number | null = null;
    try {
      const reverse = { id: crypto.randomUUID(), question: '**Paris**', answer: 'France', mode: 'reversed' as const, presentation: { format: 'markdown' as const, cloze: null }, source: {}, deck };
      expect(await createRecallCard(reverse)).toMatchObject({ ok: true }); expect(await createRecallCard(reverse)).toMatchObject({ ok: true });
      let cards = await loadRecallCards({ deck }); expect(cards).toHaveLength(2);
      const back = cards.find((card) => card.question === 'France')!;
      expect((await gradeRecallCard({ id: crypto.randomUUID(), cardId: reverse.id, version: 0, rating: 'easy' })).ok).toBe(true);
      expect((await loadRecallCards({ deck })).find((card) => card.id === back.id)?.schedule.reps).toBe(0);
      const cloze = { ...reverse, id: crypto.randomUUID(), question: '{{c1::Paris::city}} is in {{c2::France}} and {{c1::Europe}}.', answer: '', mode: 'cloze' as const };
      expect(await createRecallCard(cloze)).toMatchObject({ ok: true }); expect(await createRecallCard(cloze)).toMatchObject({ ok: true });
      cards = await loadRecallCards({ deck }); expect(cards).toHaveLength(4);
      const hidden = cards.find((card) => card.presentation.cloze === 1)!;
      expect((await editRecallCard({ id: hidden.id, version: hidden.version, question: 'Lost the marker', answer: '', suspended: false })).ok).toBe(false);
      expect((await editRecallCard({ id: hidden.id, version: hidden.version, question: hidden.question, answer: 'New explanation', suspended: false })).ok).toBe(true);
      cards = await loadRecallCards({ deck }); const text = exportRecallText(cards, 'tsv', 'http://localhost:3000'); const table = parseRecallText(text);
      const options = { delimiter: 'auto' as const, header: table.header, html: table.html, defaultDeck: deck, duplicates: 'update' as const, columns: table.columns };
      const preview = await previewRecallImport(text, options); if (!preview.ok) throw new Error(preview.error);
      expect(preview.rows).toHaveLength(4); expect(preview.rows.every((row) => row.status === 'update')).toBe(true);
      expect(await importRecallText(text, options, preview.fingerprint)).toMatchObject({ ok: true, updated: 4 });
      const after = await loadRecallCards({ deck }); expect(after.find((card) => card.id === hidden.id)?.presentation.cloze).toBe(1);
      expect(after.find((card) => card.id === reverse.id)?.schedule.reps).toBe(1);
      const nativeText = 'Front,Back,Deck\n"{{c1::One}} and {{c2::Two}}",Extra,' + deck;
      const nativeTable = parseRecallText(nativeText); const nativeOptions = { ...options, header: true, html: false, columns: nativeTable.columns };
      const native = await previewRecallImport(nativeText, nativeOptions); if (!native.ok) throw new Error(native.error);
      expect(native.rows.map((row) => row.presentation.cloze)).toEqual([1, 2]);
      expect(await importRecallText(nativeText, nativeOptions, native.fingerprint)).toMatchObject({ ok: true, added: 2 });
      const [asset] = await db.insert(journalAssets).values({ mimeType: 'image/png', bytes: Buffer.from('png-test') }).returning(); assetId = asset.id;
      const image = { ...reverse, id: crypto.randomUUID(), question: 'Diagram?', answer: `![image](/api/assets/${asset.id})`, mode: 'basic' as const };
      expect(await createRecallCard(image)).toMatchObject({ ok: true });
      const backup = JSON.parse(JSON.stringify(await getExportPayload()));
      // Without the stored image, the restore must add it and rewrite references to its new ID.
      await db.delete(journalAssets).where(eq(journalAssets.id, asset.id)); await applyImportPayload(backup);
      const restored = (await loadRecallCards({ deck })).find((card) => card.id === image.id)!;
      expect(restored.answer).not.toBe(image.answer);
      const restoredId = Number(restored.answer.match(/\/api\/assets\/(\d+)/)![1]);
      expect((await db.select().from(journalAssets).where(eq(journalAssets.id, restoredId)))[0].bytes.toString()).toBe('png-test');
      await db.delete(journalAssets).where(eq(journalAssets.id, restoredId));
    } finally {
      await db.delete(recallCards).where(eq(recallCards.deck, deck));
      if (assetId) await db.delete(journalAssets).where(eq(journalAssets.id, assetId));
      await closeDb();
    }
  });
});
