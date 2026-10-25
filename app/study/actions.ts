'use server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { studyResources, studyUnits, studyAnnotations } from '@/lib/db/schema';
import { createStudyResource, editStudyUnit, getStudyResource, getStudyUnit, initializeStudyPdf, listStudyUnits, saveStudyBlocks } from '@/lib/study-queries';
import { deleteStudyFile } from '@/lib/study-storage';
import { pinWikiReferences } from '@/lib/knowledge-queries';
import { flushKnowledgeIndex } from '@/lib/knowledge-index';
import { deleteOrphanJournalAssets } from '@/lib/queries';
import { validStudyAnnotationData, type StudyAnnotation } from '@/lib/study';
const failure = (error: unknown) => ({ ok: false as const, error: error instanceof Error ? error.message : 'Could not save. Try again.' });
export async function addStudyLink(input: { title: string; topic: string; kind: 'youtube' | 'external'; sourceUrl: string }) { try { if (!['youtube', 'external'].includes(input.kind)) throw new Error('Choose a video or course link'); return { ok: true as const, ...await createStudyResource(input) }; } catch (error) { return failure(error); } }
export async function loadLatestStudyNote(id: string) { return getStudyUnit(id); }
export async function saveStudyNote(input: { id: string; blocks: unknown; tags: string[]; version?: string }): Promise<import('@/lib/note-autosave').NoteSaveResult> {
  if (typeof input.version !== 'string' || !/^[a-f0-9]{32}$/.test(input.version)) return { ok: false, conflict: true, error: 'This draft has no current version. Load the latest notes or keep your draft as a copy.' };
  try {
    const version = await saveStudyBlocks(input.id, input, input.version);
    if (!version) return { ok: false, conflict: true, error: 'These notes changed elsewhere or were deleted. Your draft has been kept.' };
    return { ok: true, version };
  } catch (error) { return failure(error); }
}
export async function saveStudyUnit(resourceId: string, input: Parameters<typeof editStudyUnit>[1]) { try { return { ok: true as const, id: await editStudyUnit(resourceId, input) }; } catch (error) { return failure(error); } }
export async function initializePdf(resourceId: string, pageCount: number, outline: { title: string; page: number; parent: number | null }[]) { try { await initializeStudyPdf(resourceId, pageCount, outline); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function saveStudyPosition(id: string, input: { page?: number; seconds?: number; videoId?: string; completed?: boolean }) {
  try {
    const unit = await getStudyUnit(id); if (!unit) throw new Error('Lesson no longer exists');
    const resource = await getStudyResource(unit.resourceId);
    if (input.page !== undefined && (!Number.isSafeInteger(input.page) || input.page < 1 || (resource?.pageCount && input.page > resource.pageCount))) throw new Error('Invalid page');
    if (input.seconds !== undefined && (!Number.isSafeInteger(input.seconds) || input.seconds < 0 || input.seconds > 10000000)) throw new Error('Invalid playback position');
    if (input.videoId !== undefined && !/^[\w-]{11}$/.test(input.videoId)) throw new Error('Invalid video');
    if (input.completed !== undefined && typeof input.completed !== 'boolean') throw new Error('Invalid progress');
    const patch = { ...(input.page !== undefined ? { lastPage: input.page } : {}), ...(input.seconds !== undefined ? { lastSeconds: input.seconds } : {}), ...(input.videoId !== undefined ? { lastVideoId: input.videoId } : {}), ...(input.completed !== undefined ? { completed: input.completed } : {}) };
    await db.transaction(async (tx) => {
      const [present] = await tx.select({ id: studyUnits.id }).from(studyUnits).where(eq(studyUnits.id, id)).for('update');
      if (!present) throw new Error('Lesson no longer exists');
      // Opening a chapter also counts as recent study work. This column is not
      // in the body-index trigger, so reading does not reindex notes.
      await tx.update(studyUnits).set({ ...patch, updatedAt: new Date() }).where(eq(studyUnits.id, id));
      await tx.update(studyResources).set({ lastUnitId: unit.id }).where(eq(studyResources.id, unit.resourceId));
    });
    return { ok: true as const };
  } catch (error) { return failure(error); }
}
export async function saveStudyAnnotation(input: Omit<StudyAnnotation, 'createdAt'>) {
  try {
    const unit = await getStudyUnit(input.unitId, input.resourceId); if (!unit) throw new Error('Chapter no longer exists');
    const resource = await getStudyResource(input.resourceId);
    if (resource?.kind !== 'pdf' || !Number.isSafeInteger(input.page) || input.page < 1 || (resource.pageCount && input.page > resource.pageCount)) throw new Error('Invalid PDF page');
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(input.id) || !['bookmark', 'annotation'].includes(input.kind) || typeof input.text !== 'string' || input.text.length > 100000 || typeof input.comment !== 'string' || input.comment.length > 20000 || !/^#[a-f\d]{6}$/i.test(input.color) || typeof input.data !== 'object' || !input.data || Array.isArray(input.data) || JSON.stringify(input.data).length > 1000000) throw new Error('Invalid annotation');
    if (input.kind === 'annotation' && !validStudyAnnotationData(input.data, input.id, input.page)) throw new Error('Invalid annotation location');
    const [existing] = await db.select().from(studyAnnotations).where(eq(studyAnnotations.id, input.id));
    if (existing && (existing.resourceId !== input.resourceId || existing.unitId !== input.unitId)) throw new Error('Annotation belongs to another chapter');
    await db.insert(studyAnnotations).values({ id: input.id, resourceId: input.resourceId, unitId: input.unitId, page: input.page, text: input.text, comment: input.comment, color: input.color, kind: input.kind, data: input.data }).onConflictDoUpdate({ target: studyAnnotations.id, set: { text: input.text, comment: input.comment, color: input.color, data: input.data, page: input.page } });
    return { ok: true as const };
  } catch (error) { return failure(error); }
}
export async function removeStudyAnnotation(resourceId: string, id: string) { try { await db.delete(studyAnnotations).where(and(eq(studyAnnotations.id, id), eq(studyAnnotations.resourceId, resourceId))); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function renameStudyResource(id: string, title: string, topic: string) { try { if (!title.trim() || title.length > 200 || topic.length > 100) throw new Error('Choose a title up to 200 characters and a topic up to 100'); const before = await getStudyResource(id); if (before && before.title !== title.trim()) await pinWikiReferences((await listStudyUnits(id)).map((unit) => `${before.title} · ${unit.title}`)); await db.update(studyResources).set({ title: title.trim(), topic: topic.trim() }).where(eq(studyResources.id, id)); await flushKnowledgeIndex(); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function deleteStudyResource(id: string) { try { const resource = await getStudyResource(id); await db.delete(studyResources).where(eq(studyResources.id, id)); await flushKnowledgeIndex(); await deleteOrphanJournalAssets(); await deleteStudyFile(resource?.fileName ?? null); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function deleteStudyUnit(id: string) {
  try {
    const unit = await getStudyUnit(id); if (!unit) throw new Error('Lesson no longer exists');
    await db.transaction(async (tx) => {
      await tx.select({ id: studyUnits.id }).from(studyUnits).where(eq(studyUnits.id, id)).for('update');
      await tx.select({ id: studyResources.id }).from(studyResources).where(eq(studyResources.id, unit.resourceId)).for('update');
      const all = await tx.select({ id: studyUnits.id, parentId: studyUnits.parentId }).from(studyUnits).where(eq(studyUnits.resourceId, unit.resourceId));
      if (all.length <= 1) throw new Error('Keep at least one notes document');
      if (all.some((item) => item.parentId === id)) throw new Error('Move or delete the child lessons first');
      await tx.delete(studyUnits).where(eq(studyUnits.id, id));
      await tx.update(studyResources).set({ lastUnitId: all.find((item) => item.id !== id)!.id }).where(and(eq(studyResources.id, unit.resourceId), eq(studyResources.lastUnitId, id)));
    });
    await flushKnowledgeIndex(); await deleteOrphanJournalAssets(); return { ok: true as const };
  } catch (error) { return failure(error); }
}
export async function moveStudyUnit(id: string, direction: -1 | 1) { try { if (direction !== -1 && direction !== 1) throw new Error('Invalid direction'); const unit = await getStudyUnit(id); if (!unit) throw new Error('Lesson no longer exists'); const siblings = (await listStudyUnits(unit.resourceId)).filter((row) => row.parentId === unit.parentId).sort((a, b) => a.sortOrder - b.sortOrder); const index = siblings.findIndex((row) => row.id === id), other = siblings[index + direction]; if (other) await db.transaction(async (tx) => { await tx.update(studyUnits).set({ sortOrder: other.sortOrder }).where(eq(studyUnits.id, id)); await tx.update(studyUnits).set({ sortOrder: unit.sortOrder }).where(eq(studyUnits.id, other.id)); }); return { ok: true as const }; } catch (error) { return failure(error); } }
