import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Study Trash in an isolated database', () => {
  it('retains PDF/highlights/progress, respects independent chapter Trash, protects stale writes, and round-trips backups', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'study-trash-')), previous = process.env.STUDY_PDF_DIR; process.env.STUDY_PDF_DIR = directory;
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits, knowledgeNotes } = await import('../lib/db/schema');
    const { createStudyResource, initializeStudyPdf, getStudyResource, getStudyUnit, listStudyUnits, listStudyAnnotations, listStudyResources, getStudyResumeTargets, saveStudyBlocks } = await import('../lib/study-queries');
    const { saveStudyPdf, studyFilePath } = await import('../lib/study-storage');
    const { deleteStudyResource, deleteStudyUnit, restoreStudyItem, permanentlyDeleteStudyItem, saveStudyNote, saveStudyPosition, saveStudyAnnotation, removeStudyAnnotation, renameStudyResource } = await import('../app/study/actions');
    const { getStudyTrash } = await import('../lib/study-trash');
    const { getExportPayload, applyImportPayload } = await import('../lib/queries');
    const { getKnowledgeSnapshot } = await import('../lib/knowledge-queries');
    const { validateExport } = await import('../lib/backup');
    const { eq } = await import('drizzle-orm');
    const sourceId = crypto.randomUUID(); let resourceId: string | undefined;
    try {
      const bytes = Buffer.from('%PDF-1.4\nRetained source\n%%EOF\n');
      const stored = await saveStudyPdf(new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }));
      const book = await createStudyResource({ title: 'Trash recovery book', kind: 'pdf', ...stored }); resourceId = book.id;
      await initializeStudyPdf(book.id, 8, [{ title: 'Parent', page: 1, parent: null }, { title: 'Child', page: 2, parent: 0 }]);
      const all = await listStudyUnits(book.id), parent = all.find(row=>row.title==='Parent')!, child = all.find(row=>row.title==='Child')!;
      await saveStudyBlocks(child.id, { blocks: [{ id: 'body', type: 'text', text: 'Retained chapter explanation' }], tags: ['preserved'] });
      expect((await saveStudyPosition(child.id, { page: 3, completed: true })).ok).toBe(true);
      const annotation = { id: crypto.randomUUID(), resourceId: book.id, unitId: child.id, page: 3, kind: 'bookmark' as const, text: 'Keep this highlight', comment: 'Explanation', color: '#facc15', data: {} };
      expect((await saveStudyAnnotation(annotation)).ok).toBe(true);
      await db.insert(knowledgeNotes).values({ id: sourceId, title: 'Study reference', blocks: [{ id: 'link', type: 'text', text: `[Chapter](/study/${book.id}?unit=${child.id})` }] });
      const before = (await getStudyUnit(child.id))!, rootBefore = (await getStudyUnit(book.unitId))!;
      expect((await permanentlyDeleteStudyItem('material', book.id)).ok).toBe(false);
      expect((await permanentlyDeleteStudyItem('chapter', child.id)).ok).toBe(false);
      expect((await deleteStudyUnit(parent.id)).ok).toBe(false);
      expect((await deleteStudyUnit(child.id)).ok).toBe(true);
      expect(await getStudyUnit(child.id)).toBeNull(); expect(await listStudyAnnotations(book.id)).toEqual([]);
      expect(await saveStudyNote(before)).toMatchObject({ ok: false, conflict: true });
      expect((await saveStudyPosition(child.id, { page: 5 })).ok).toBe(false);
      expect((await saveStudyAnnotation(annotation)).ok).toBe(false); expect((await removeStudyAnnotation(book.id, annotation.id)).ok).toBe(false);
      expect((await deleteStudyUnit(parent.id)).ok).toBe(true);
      expect((await getStudyTrash()).chapters.find(row=>row.id===child.id)?.canRestore).toBe(false);
      expect((await restoreStudyItem('chapter', child.id)).ok).toBe(false);
      expect((await restoreStudyItem('chapter', parent.id)).ok).toBe(true); expect((await restoreStudyItem('chapter', child.id)).ok).toBe(true);
      expect(await getStudyUnit(child.id)).toMatchObject({ title: before.title, tags: before.tags, blocks: before.blocks, lastPage: 3, completed: true });
      expect(await listStudyAnnotations(book.id)).toEqual(expect.arrayContaining([expect.objectContaining(annotation)]));
      expect((await getKnowledgeSnapshot()).documents.find(doc=>doc.id===`note:${sourceId}`)?.outgoing).toContain(`study:${child.id}`);
      expect(await saveStudyNote(before)).toMatchObject({ ok: false, conflict: true });
      expect((await deleteStudyUnit(child.id)).ok).toBe(true);
      expect((await deleteStudyResource(book.id)).ok).toBe(true);
      expect(await getStudyResource(book.id)).toBeNull(); expect(await listStudyUnits(book.id)).toEqual([]);
      expect((await listStudyResources()).some(row=>row.id===book.id)).toBe(false); expect((await getStudyResumeTargets()).some(row=>row.resourceId===book.id)).toBe(false);
      expect(await readFile(studyFilePath(stored.fileName))).toEqual(bytes);
      expect((await getStudyTrash()).materials.some(row=>row.id===book.id)).toBe(true); expect((await getStudyTrash()).chapters).toEqual([]);
      expect(await saveStudyNote(rootBefore)).toMatchObject({ ok: false, conflict: true }); expect((await saveStudyPosition(book.unitId, {})).ok).toBe(false); expect((await renameStudyResource(book.id,'Changed','')).ok).toBe(false);
      const backup = JSON.parse(JSON.stringify(await getExportPayload())); expect(validateExport(backup).ok).toBe(true); expect(backup.study.pdfs[book.id]).toBe(bytes.toString('base64'));
      const invalid = structuredClone(backup); invalid.study.resources[0].deletedAt = 'invalid'; expect(validateExport(invalid).ok).toBe(false);
      await applyImportPayload(backup); expect(await getStudyResource(book.id)).toBeNull();
      expect((await restoreStudyItem('material', book.id)).ok).toBe(true);
      const restored = (await getStudyResource(book.id))!; expect(await readFile(studyFilePath(restored.fileName!))).toEqual(bytes);
      expect(await getStudyUnit(child.id)).toBeNull(); expect((await getStudyTrash()).chapters.some(row=>row.id===child.id)).toBe(true);
      expect((await restoreStudyItem('chapter', child.id)).ok).toBe(true); expect(await listStudyAnnotations(book.id)).toEqual(expect.arrayContaining([expect.objectContaining(annotation)]));
      expect(await saveStudyNote(rootBefore)).toMatchObject({ ok: false, conflict: true });
      expect((await deleteStudyUnit(child.id)).ok).toBe(true); expect((await deleteStudyUnit(parent.id)).ok).toBe(true);
      expect((await permanentlyDeleteStudyItem('chapter', parent.id)).ok).toBe(true);
      expect(await getStudyUnit(child.id)).toBeNull(); expect(await listStudyAnnotations(book.id)).toEqual([]);
      expect(await readFile(studyFilePath(restored.fileName!))).toEqual(bytes);
      expect((await deleteStudyResource(book.id)).ok).toBe(true); expect((await permanentlyDeleteStudyItem('material', book.id)).ok).toBe(true);
      await expect(readFile(studyFilePath(restored.fileName!))).rejects.toThrow();
      expect(await db.select().from(studyUnits).where(eq(studyUnits.resourceId,book.id))).toEqual([]);
      for (const row of backup.study.resources) delete row.deletedAt;
      for (const row of backup.study.units) { delete row.deletedAt; delete row.noteRevision; }
      expect(validateExport(backup).ok).toBe(true); await applyImportPayload(backup); expect(await getStudyUnit(child.id)).not.toBeNull();
    } finally {
      if (resourceId) { await deleteStudyResource(resourceId); await permanentlyDeleteStudyItem('material', resourceId); }
      await db.delete(knowledgeNotes).where(eq(knowledgeNotes.id, sourceId)); await closeDb();
      if(previous===undefined) delete process.env.STUDY_PDF_DIR; else process.env.STUDY_PDF_DIR=previous; await rm(directory,{recursive:true,force:true});
    }
  });
});
