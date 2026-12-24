'use server';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { studyResources, studyUnits, studyAnnotations } from '@/lib/db/schema';
import { createStudyResource, editStudyUnit, getStudyResource, getStudyUnit, initializeStudyPdf, listStudyUnits, saveStudyBlocks, withActiveStudyResource } from '@/lib/study-queries';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { studySelectionBlocks } from '@/lib/study-selection-blocks';
import { trashStudyResource, trashStudyUnit, restoreStudyResource, restoreStudyUnit, permanentlyDeleteStudyResource, permanentlyDeleteStudyUnit } from '@/lib/study-trash';
import { pinWikiReferences } from '@/lib/knowledge-queries';
import { flushKnowledgeIndex } from '@/lib/knowledge-index';
import { studyTopicId, validStudyAnnotationData, type StudyAnnotation } from '@/lib/study';
import { assignStudyMaterial, reorderStudyMaterial, completeStudyMaterial } from '@/lib/study-queries';
import { placeStudyMaterial } from '@/lib/study-queries';
import { requireAppAccess } from '@/lib/require-app-access';
const failure = (error: unknown) => ({ ok: false as const, error: error instanceof Error ? error.message : 'Could not save. Try again.' });
export async function studyDestinations() {
  if (process.env.APP_PASSCODE && (await cookies()).get('leet_anki_pass')?.value !== process.env.APP_PASSCODE) return { ok: false as const, error: 'Sign in to the workspace before sending a page to Study.' };
  try {
    const { asc } = await import('drizzle-orm');
    const topics = await db.select({ id: studyResources.id, title: studyResources.title }).from(studyResources).where(and(eq(studyResources.kind, 'topic'), isNull(studyResources.deletedAt))).orderBy(asc(studyResources.title), asc(studyResources.id));
    return { ok: true as const, topics };
  } catch { return { ok: false as const, error: 'Could not load Study topics. Try again.' }; }
}
export async function addStudyLink(input: { title: string; topic: string; topicId?: string | null; kind: 'youtube' | 'external' | 'google_docs' | 'google_sheets'; sourceUrl: string; previewUrl?: string; selection?: unknown }) {
  if (process.env.APP_PASSCODE && (await cookies()).get('leet_anki_pass')?.value !== process.env.APP_PASSCODE) return { ok: false as const, error: 'Sign in to the workspace before adding material.' };
  try {
    if (!['youtube', 'external', 'google_docs', 'google_sheets'].includes(input.kind)) throw new Error('Choose a video, course, or Google document');
    const initialBlocks = studySelectionBlocks(input.selection, input.sourceUrl);
    return { ok: true as const, ...await createStudyResource({ ...input, initialBlocks }) };
  } catch (error) { return failure(error); }
}
export async function addStudyTopic(input: { title: string; description: string }) { await requireAppAccess(); try { const result = await createStudyResource({ ...input, kind: 'topic' }); revalidatePath('/study'); return { ok: true as const, ...result }; } catch (error) { return failure(error); } }
export async function updateStudyTopic(id: string, title: string, description: string) { await requireAppAccess(); try { if (typeof description !== 'string' || description.length > 4000) throw new Error('Use a description up to 4000 characters'); const current = await getStudyResource(id); if (current?.kind !== 'topic') throw new Error('Study topic no longer exists'); const result = await renameStudyResource(id, title, current.topic); if (!result.ok) throw new Error(result.error); await withActiveStudyResource(id, async (tx) => { await tx.update(studyResources).set({ description: description.trim() }).where(eq(studyResources.id, id)); }); revalidatePath('/study', 'layout'); return { ok: true as const, id }; } catch (error) { return failure(error); } }
export async function moveMaterialToTopic(id: string, topicId: string | null) { await requireAppAccess(); try { await assignStudyMaterial(id, topicId); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function moveStudyMaterial(id: string, direction: -1 | 1) { await requireAppAccess(); try { await reorderStudyMaterial(id, direction); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function dropStudyMaterial(input: Parameters<typeof placeStudyMaterial>[0]) {
  if (process.env.APP_PASSCODE && (await cookies()).get('leet_anki_pass')?.value !== process.env.APP_PASSCODE) return { ok: false as const, error: 'Sign in before reordering materials.' };
  try { await placeStudyMaterial(input); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function setStudyMaterialCompleted(id: string, completed: boolean) { await requireAppAccess(); try { await completeStudyMaterial(id, completed); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function loadLatestStudyNote(id: string) { await requireAppAccess(); return getStudyUnit(id); }
export async function saveStudyNote(input: { id: string; blocks: unknown; tags: string[]; version?: string }): Promise<import('@/lib/note-autosave').NoteSaveResult> {
  await requireAppAccess();
  if (typeof input.version !== 'string' || !/^[a-f0-9]{32}$/.test(input.version)) return { ok: false, conflict: true, error: 'This draft has no current version. Load the latest notes or keep your draft as a copy.' };
  try {
    const version = await saveStudyBlocks(input.id, input, input.version);
    if (!version) return { ok: false, conflict: true, error: 'These notes changed elsewhere or were deleted. Your draft has been kept.' };
    return { ok: true, version };
  } catch (error) { return failure(error); }
}
export async function saveStudyUnit(resourceId: string, input: Parameters<typeof editStudyUnit>[1]) { await requireAppAccess(); try { return { ok: true as const, id: await editStudyUnit(resourceId, input) }; } catch (error) { return failure(error); } }
export async function initializePdf(resourceId: string, pageCount: number, outline: { title: string; page: number; parent: number | null }[]) { await requireAppAccess(); try { await initializeStudyPdf(resourceId, pageCount, outline); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function saveStudyPosition(id: string, input: { page?: number; seconds?: number; videoId?: string; completed?: boolean }) {
  await requireAppAccess();
  try {
    const unit = await getStudyUnit(id); if (!unit) throw new Error('Lesson no longer exists');
    const resource = await getStudyResource(unit.resourceId);
    if (input.page !== undefined && (!Number.isSafeInteger(input.page) || input.page < 1 || (resource?.pageCount && input.page > resource.pageCount))) throw new Error('Invalid page');
    if (input.seconds !== undefined && (!Number.isSafeInteger(input.seconds) || input.seconds < 0 || input.seconds > 10000000)) throw new Error('Invalid playback position');
    if (input.videoId !== undefined && !/^[\w-]{11}$/.test(input.videoId)) throw new Error('Invalid video');
    if (input.completed !== undefined && typeof input.completed !== 'boolean') throw new Error('Invalid progress');
    const patch = { ...(input.page !== undefined ? { lastPage: input.page } : {}), ...(input.seconds !== undefined ? { lastSeconds: input.seconds } : {}), ...(input.videoId !== undefined ? { lastVideoId: input.videoId } : {}), ...(input.completed !== undefined ? { completed: input.completed } : {}) };
    await withActiveStudyResource(unit.resourceId, async (tx) => {
      const [present] = await tx.select({ id: studyUnits.id }).from(studyUnits).where(and(eq(studyUnits.id, id), isNull(studyUnits.deletedAt))).for('update');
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
  await requireAppAccess();
  try {
    const unit = await getStudyUnit(input.unitId, input.resourceId); if (!unit) throw new Error('Chapter no longer exists');
    const resource = await getStudyResource(input.resourceId);
    if (resource?.kind !== 'pdf' || !Number.isSafeInteger(input.page) || input.page < 1 || (resource.pageCount && input.page > resource.pageCount)) throw new Error('Invalid PDF page');
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(input.id) || !['bookmark', 'annotation'].includes(input.kind) || typeof input.text !== 'string' || input.text.length > 100000 || typeof input.comment !== 'string' || input.comment.length > 20000 || !/^#[a-f\d]{6}$/i.test(input.color) || typeof input.data !== 'object' || !input.data || Array.isArray(input.data) || JSON.stringify(input.data).length > 1000000) throw new Error('Invalid annotation');
    if (input.kind === 'annotation' && !validStudyAnnotationData(input.data, input.id, input.page)) throw new Error('Invalid annotation location');
    const [existing] = await db.select().from(studyAnnotations).where(eq(studyAnnotations.id, input.id));
    if (existing && (existing.resourceId !== input.resourceId || existing.unitId !== input.unitId)) throw new Error('Annotation belongs to another chapter');
    await withActiveStudyResource(input.resourceId, async (tx) => {
      const [present] = await tx.select({ id: studyUnits.id }).from(studyUnits).where(and(eq(studyUnits.id, input.unitId), isNull(studyUnits.deletedAt)));
      if (!present) throw new Error('Restore the chapter first');
      await tx.insert(studyAnnotations).values({ id: input.id, resourceId: input.resourceId, unitId: input.unitId, page: input.page, text: input.text, comment: input.comment, color: input.color, kind: input.kind, data: input.data }).onConflictDoUpdate({ target: studyAnnotations.id, set: { text: input.text, comment: input.comment, color: input.color, data: input.data, page: input.page } });
    });
    return { ok: true as const };
  } catch (error) { return failure(error); }
}
export async function removeStudyAnnotation(resourceId: string, id: string) {
  await requireAppAccess();
  try { await withActiveStudyResource(resourceId, async (tx) => {
    const [row] = await tx.select({ deletedAt: studyUnits.deletedAt }).from(studyAnnotations).innerJoin(studyUnits, eq(studyUnits.id, studyAnnotations.unitId)).where(and(eq(studyAnnotations.id, id), eq(studyAnnotations.resourceId, resourceId)));
    if (row?.deletedAt) throw new Error('Restore the chapter before changing its highlights');
    await tx.delete(studyAnnotations).where(and(eq(studyAnnotations.id, id), eq(studyAnnotations.resourceId, resourceId)));
  }); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function renameStudyResource(id: string, title: string, topic: string) { await requireAppAccess(); try { if (!title.trim() || title.length > 200 || topic.length > 100) throw new Error('Choose a title up to 200 characters and a topic up to 100'); const before = await getStudyResource(id); if (!before) throw new Error('Restore the material first'); if (before && before.title !== title.trim()) await pinWikiReferences((await listStudyUnits(id)).map((unit) => `${before.title} · ${unit.title}`)); await withActiveStudyResource(id, async (tx) => await tx.update(studyResources).set({ title: title.trim(), topic: topic.trim() }).where(eq(studyResources.id, id))); await flushKnowledgeIndex(); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function deleteStudyResource(id: string) { await requireAppAccess(); try { await trashStudyResource(id); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function deleteStudyUnit(id: string) { await requireAppAccess(); try { await trashStudyUnit(id); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); } }
export async function restoreStudyItem(kind: 'material' | 'chapter', id: string) {
  await requireAppAccess();
  try { if (!['material', 'chapter'].includes(kind)) throw new Error('Invalid Trash item'); const resourceId = kind === 'material' ? (await restoreStudyResource(id), id) : await restoreStudyUnit(id); revalidatePath('/study', 'layout'); return { ok: true as const, resourceId }; } catch (error) { return failure(error); }
}
export async function permanentlyDeleteStudyItem(kind: 'material' | 'chapter', id: string) {
  await requireAppAccess();
  try { if (!['material', 'chapter'].includes(kind)) throw new Error('Invalid Trash item'); if (kind === 'material') await permanentlyDeleteStudyResource(id); else await permanentlyDeleteStudyUnit(id); revalidatePath('/study', 'layout'); return { ok: true as const }; } catch (error) { return failure(error); }
}
export async function moveStudyUnit(id: string, direction: -1 | 1) { await requireAppAccess(); try { if (direction !== -1 && direction !== 1) throw new Error('Invalid direction'); const unit = await getStudyUnit(id); if (!unit) throw new Error('Lesson no longer exists'); const siblings = (await listStudyUnits(unit.resourceId)).filter((row) => row.parentId === unit.parentId).sort((a, b) => a.sortOrder - b.sortOrder); const index = siblings.findIndex((row) => row.id === id), other = siblings[index + direction]; if (other) await withActiveStudyResource(unit.resourceId, async (tx) => { await tx.update(studyUnits).set({ sortOrder: other.sortOrder }).where(and(eq(studyUnits.id, id), isNull(studyUnits.deletedAt))); await tx.update(studyUnits).set({ sortOrder: unit.sortOrder }).where(and(eq(studyUnits.id, other.id), isNull(studyUnits.deletedAt))); }); return { ok: true as const }; } catch (error) { return failure(error); } }

export async function studyRecallCount(resourceId: string) {
  await requireAppAccess();
  if (typeof resourceId !== 'string' || !resourceId || resourceId.length > 80) return 0;
  return (await import('@/lib/study-home-queries')).getStudyRecallCount(resourceId);
}

export async function studyVideoMarkers(resourceId: string) {
  await requireAppAccess();
  if (typeof resourceId !== 'string' || resourceId.length > 80) throw new Error('Invalid study resource');
  return (await import('@/lib/study-home-queries')).getStudyVideoMarkers(resourceId);
}

/** Read a companion source without loading its notebook body or altering the active workspace. */
export async function loadStudyCompanion(primaryId: string, resourceId: string) {
  await requireAppAccess();
  if (![primaryId, resourceId].every(value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value))) throw new Error('Invalid study material');
  const [primary, resource] = await Promise.all([getStudyResource(primaryId), getStudyResource(resourceId)]);
  if (!primary || !resource || resource.kind === 'topic' || primary.id === resource.id || studyTopicId(primary) !== studyTopicId(resource)) throw new Error('Choose an active material from this topic.');
  const { listStudyAnnotations } = await import('@/lib/study-queries');
  const [units, annotations] = await Promise.all([listStudyUnits(resource.id), listStudyAnnotations(resource.id)]);
  return { resource, units, annotations };
}
