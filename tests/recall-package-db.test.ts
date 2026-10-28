import { expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !existsSync('.venv-anki/bin/python'))('round-trips native packages, media, cloze identity, duplicate updates and undo in an isolated DB', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { recallCards, journalAssets, recallReviews } = await import('../lib/db/schema');
  const { createRecallCard, loadRecallCards, gradeRecallCard, undoRecallRating } = await import('../app/recall/actions');
  const { exportAnkiPackage, previewAnkiPackage, commitAnkiPackage } = await import('../lib/anki-package');
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { eq, inArray } = await import('drizzle-orm');
  const deck = 'Native::' + crypto.randomUUID(), assetIds: number[] = [];
  try {
    const [asset] = await db.insert(journalAssets).values({ mimeType: 'image/png', bytes: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=', 'base64') }).returning(); assetIds.push(asset.id);
    const id = crypto.randomUUID();
    expect(await createRecallCard({ id, question: '**Diagram?**', answer: `![diagram](/api/assets/${asset.id})`, deck, source: {}, presentation: { format: 'markdown', cloze: null } })).toMatchObject({ ok: true });
    expect(await createRecallCard({ id: crypto.randomUUID(), question: '{{c2::Paris}} is in France', answer: '', deck, source: {}, mode: 'cloze', presentation: { format: 'markdown', cloze: null } })).toMatchObject({ ok: true });
    const request = { id: crypto.randomUUID(), cardId: id, version: 0, rating: 'easy' as const };
    expect(await gradeRecallCard(request)).toMatchObject({ ok: true });
    expect(await undoRecallRating({ reviewId: request.id, cardId: id })).toMatchObject({ ok: true, version: 2 });
    expect(await undoRecallRating({ reviewId: request.id, cardId: id })).toMatchObject({ ok: true, version: null });
    expect((await db.select().from(recallReviews).where(eq(recallReviews.cardId, id)))).toHaveLength(0);
    const [card] = (await loadRecallCards({ deck })).filter((c) => c.id === id); expect(card.schedule.reps).toBe(0); expect(card.version).toBe(2);
    const another = { ...request, id: crypto.randomUUID(), version: 2 }; expect(await gradeRecallCard(another)).toMatchObject({ ok: true });
    const before = (await loadRecallCards({ deck })).find((c) => c.id === id)!;
    const bytes = await exportAnkiPackage(deck, 'http://localhost:3000'); const file = new File([new Uint8Array(bytes)], 'native.apkg');
    const preview = await previewAnkiPackage(file, 'skip'); expect(preview.rows.map((r) => r.status)).toEqual(['skip', 'skip']);
    const update = await previewAnkiPackage(file, 'update'); expect(update.rows.every((r) => r.status === 'update')).toBe(true);
    expect(await commitAnkiPackage(update.token, update.fingerprint, 'update')).toMatchObject({ ok: true, updated: 2 });
    const updated = (await loadRecallCards({ deck })).find((c) => c.id === id)!; expect(updated.schedule).toEqual(before.schedule);
    const updatedAsset = Number(updated.answer.match(/\/api\/assets\/(\d+)/)![1]); assetIds.push(updatedAsset);
    expect((await db.select().from(journalAssets).where(eq(journalAssets.id, updatedAsset)))[0].bytes).toEqual(asset.bytes);
    expect((await loadRecallCards({ deck })).find((c) => c.presentation.cloze)?.presentation.cloze).toBe(2);
    const editFolder = mkdtempSync(path.join(tmpdir(), 'leetanki-edited-'));
    try {
      const { writeFileSync } = await import('node:fs'); writeFileSync(path.join(editFolder,'original.apkg'),bytes);
      execFileSync('.venv-anki/bin/python',['-c',`
import os,sys
from anki.collection import Collection, ImportAnkiPackageRequest, ExportAnkiPackageOptions
c=Collection(os.path.join(sys.argv[1],'collection.anki2'))
c.import_anki_package(ImportAnkiPackageRequest(package_path=os.path.join(sys.argv[1],'original.apkg')))
for nid in c.find_notes(''):
 n=c.get_note(nid)
 if n.note_type()['type']==1:n['Text']=n['Text'].replace('Paris','Lyon')
 else:n['Front']='Updated front from Anki'
 c.update_note(n)
c.export_anki_package(out_path=os.path.join(sys.argv[1],'edited.apkg'),options=ExportAnkiPackageOptions(with_media=True),limit=None)
c.close()
`,editFolder],{timeout:30000});
      const edited = await previewAnkiPackage(new File([readFileSync(path.join(editFolder,'edited.apkg'))],'edited.apkg'),'update');
      expect(edited.rows.every((row)=>row.status==='update')).toBe(true);
      expect(edited.rows.find((row)=>!row.presentation.cloze)?.targetId).toBe(id);
      expect(edited.rows.find((row)=>row.presentation.cloze)?.question).toContain('{{c2::Lyon}}');
    } finally { rmSync(editFolder,{recursive:true,force:true}); }
    // A fresh instance receives both cards and stores bundled image bytes locally.
    await db.delete(recallCards).where(eq(recallCards.deck, deck));
    const fresh = await previewAnkiPackage(file, 'skip'); expect(fresh.rows.every((r) => r.status === 'new')).toBe(true);
    expect(await commitAnkiPackage(fresh.token, fresh.fingerprint, 'skip')).toMatchObject({ ok: true, added: 2 });
    const restored = await loadRecallCards({ deck }); expect(restored.every((c) => c.schedule.reps === 0)).toBe(true);
    const image = restored.find((c) => !c.presentation.cloze)!; assetIds.push(Number(image.answer.match(/\/api\/assets\/(\d+)/)![1]));
    const repeated = await previewAnkiPackage(file, 'skip'); expect(repeated.rows.every((r) => r.status === 'skip')).toBe(true);
    const folder = mkdtempSync(path.join(tmpdir(), 'leetanki-external-'));
    try {
      execFileSync('.venv-anki/bin/python', ['-c', `
import os,sys
from anki.collection import Collection, ExportAnkiPackageOptions
c=Collection(os.path.join(sys.argv[1], 'collection.anki2'))
n=c.new_note(c.models.by_name('Basic (and reversed card)')); n['Front']='External front'; n['Back']='External back'; c.add_note(n,c.decks.id(sys.argv[2]))
n=c.new_note(c.models.by_name('Cloze')); n['Text']='{{c1::One}} and {{c2::Two}}'; n['Back Extra']='Extra'; c.add_note(n,c.decks.id(sys.argv[2]))
c.export_anki_package(out_path=os.path.join(sys.argv[1],'external.apkg'), options=ExportAnkiPackageOptions(with_media=True,legacy=False),limit=None)
c.close()
`, folder, deck], { timeout: 30000 });
      const native = await previewAnkiPackage(new File([readFileSync(path.join(folder,'external.apkg'))], 'external.apkg'), 'skip');
      expect(native.rows).toHaveLength(4); expect(native.rows.every((row) => row.status === 'new')).toBe(true);
      expect(native.rows.filter((row) => row.presentation.cloze).map((row) => row.presentation.cloze).sort()).toEqual([1,2]);
      expect(native.rows.some((row) => row.question === 'External back' && row.answer === 'External front')).toBe(true);
      expect(await commitAnkiPackage(native.token,native.fingerprint,'skip')).toMatchObject({ok:true,added:4});
    } finally { rmSync(folder,{recursive:true,force:true}); }

  } finally {
    await db.delete(recallCards).where(eq(recallCards.deck, deck)); if (assetIds.length) await db.delete(journalAssets).where(inArray(journalAssets.id, assetIds)); await closeDb();
  }
}, 45000);
