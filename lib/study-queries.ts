import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from './db/client';
import { studyResources, studyUnits, studyAnnotations } from './db/schema';
import { canonicalizeDocumentBlocks, pinWikiReferences } from './knowledge-queries';
import { flushKnowledgeIndex } from './knowledge-index';
import { normalizeTags } from './knowledge';
import { MAX_PDF_BYTES, orderedStudyUnits, safeSourceUrl, youtubeId, youtubePlaylistId, type StudyKind, type StudyResource, type StudyUnit, type StudyAnnotation } from './study';
import { validateBlocks } from './journal';
import { googleStudySource, isGoogleStudyKind } from './google-study';
const resourceDto = (row: typeof studyResources.$inferSelect): StudyResource => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null });
const unitDto = (row: typeof studyUnits.$inferSelect): StudyUnit => ({ ...row, updatedAt: row.updatedAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null });
export async function listStudyResources() { return (await db.select().from(studyResources).where(isNull(studyResources.deletedAt)).orderBy(asc(studyResources.topic), asc(studyResources.title))).map(resourceDto); }
/** One resume target per material, using saved chapter identity and small metadata only. */
export async function getStudyResumeTargets(limit?: number) {
  const targets = db.selectDistinctOn([studyUnits.resourceId], {
    resourceId: sql<string>`${studyResources.id}`.as('material_id'), title: sql<string>`${studyResources.title}`.as('material_title'), kind: studyResources.kind,
    unitId: sql<string>`${studyUnits.id}`.as('unit_id'), unitTitle: sql<string>`${studyUnits.title}`.as('unit_title'), lastPage: studyUnits.lastPage,
    lastSeconds: studyUnits.lastSeconds, lastVideoId: studyUnits.lastVideoId,
    completed: studyUnits.completed, pageCount: studyResources.pageCount,
    updatedAt: studyUnits.updatedAt,
    hasOpened: sql<boolean>`coalesce(${studyUnits.id} = ${studyResources.lastUnitId}, false)`.as('has_opened'),
  }).from(studyResources).innerJoin(studyUnits, eq(studyUnits.resourceId, studyResources.id))
    .where(and(isNull(studyResources.deletedAt), isNull(studyUnits.deletedAt)))
    .orderBy(asc(studyUnits.resourceId), sql`case when ${studyUnits.id} = ${studyResources.lastUnitId} then 0 else 1 end`, asc(studyUnits.sortOrder), asc(studyUnits.id)).as('resume_targets');
  const query = db.select().from(targets).orderBy(desc(targets.updatedAt), asc(targets.resourceId));
  const rows = await (limit === undefined ? query : query.limit(Math.max(0, Math.floor(limit))));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}
export async function getRecentStudyMaterials(limit = 3) { return getStudyResumeTargets(Math.max(0, Math.min(10, Math.floor(limit)))); }
export async function getStudyResource(id: string) { const [row] = await db.select().from(studyResources).where(and(eq(studyResources.id, id), isNull(studyResources.deletedAt))); return row ? resourceDto(row) : null; }
export async function listStudyUnits(resourceId: string) {
  const rows = await db.select({ id: studyUnits.id, resourceId: studyUnits.resourceId, parentId: studyUnits.parentId, title: studyUnits.title, sortOrder: studyUnits.sortOrder, pageStart: studyUnits.pageStart, pageEnd: studyUnits.pageEnd, sourceUrl: studyUnits.sourceUrl, lastPage: studyUnits.lastPage, lastSeconds: studyUnits.lastSeconds, lastVideoId: studyUnits.lastVideoId, completed: studyUnits.completed, tags: studyUnits.tags, updatedAt: studyUnits.updatedAt }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId)).where(and(eq(studyUnits.resourceId, resourceId), isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt))).orderBy(asc(studyUnits.sortOrder));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}
/** Reading position/completion touch updated_at; only editable note content participates. */
export const studyNoteVersion = sql<string>`md5(jsonb_build_array(${studyUnits.blocks}, ${studyUnits.tags}, ${studyUnits.noteRevision})::text)`;
export async function getStudyUnit(id: string, resourceId?: string): Promise<StudyUnit | null> {
  const [row] = await db.select({ unit: studyUnits, version: studyNoteVersion }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId)).where(and(eq(studyUnits.id, id), isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt), resourceId ? eq(studyUnits.resourceId, resourceId) : undefined));
  return row ? { ...unitDto(row.unit), version: row.version } : null;
}
export async function listStudyAnnotations(resourceId: string): Promise<StudyAnnotation[]> {
  const rows = await db.select({ annotation: studyAnnotations }).from(studyAnnotations).innerJoin(studyUnits, eq(studyUnits.id, studyAnnotations.unitId)).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId))
    .where(and(eq(studyAnnotations.resourceId, resourceId), isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt))).orderBy(asc(studyAnnotations.page), asc(studyAnnotations.createdAt));
  return rows.map(({ annotation }) => ({ ...annotation, createdAt: annotation.createdAt.toISOString() }));
}
type StudyTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Serialize material mutations with Trash/restore; always lock material before its chapters. */
export async function withActiveStudyResource<T>(id: string, action: (tx: StudyTransaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const [resource] = await tx.select({ id: studyResources.id }).from(studyResources).where(and(eq(studyResources.id, id), isNull(studyResources.deletedAt))).for('update');
    if (!resource) throw new Error('Material no longer exists');
    return action(tx);
  });
}

export async function createStudyResource(input: { title: string; topic?: string; kind: StudyKind; sourceUrl?: string; previewUrl?: string; fileName?: string; byteSize?: number }) {
  const title = input.title.trim(); if (!title || title.length > 200) throw new Error('Choose a title up to 200 characters');
  if (!['pdf', 'youtube', 'external', 'google_docs', 'google_sheets'].includes(input.kind)) throw new Error('Invalid material type');
  if (input.kind === 'pdf' && (!input.fileName || !/^[a-f0-9-]{36}\.pdf$/i.test(input.fileName) || !Number.isSafeInteger(input.byteSize) || !input.byteSize || input.byteSize > MAX_PDF_BYTES)) throw new Error('Upload a PDF before creating a book');
  const sourceUrl = input.sourceUrl ? safeSourceUrl(input.sourceUrl) : null;
  if (input.kind !== 'pdf' && !sourceUrl) throw new Error('Enter an http or https course URL');
  if (input.kind === 'youtube' && !youtubeId(sourceUrl!) && !youtubePlaylistId(sourceUrl!)) throw new Error('Enter a YouTube video or playlist URL');
  if (isGoogleStudyKind(input.kind) && googleStudySource(sourceUrl!)?.kind !== input.kind) throw new Error('Enter a matching Google Docs or Google Sheets URL');
  const preview = input.previewUrl?.trim() ? googleStudySource(input.previewUrl.trim()) : null;
  if (input.previewUrl?.trim() && (!isGoogleStudyKind(input.kind) || !preview?.published || preview.kind !== input.kind)) throw new Error('Use the published preview URL from Google’s File → Share → Publish to web');
  const id = randomUUID(), unitId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(studyResources).values({ id, title, topic: input.topic?.trim().slice(0, 100) ?? '', kind: input.kind, sourceUrl, fileName: input.fileName ?? null, byteSize: input.byteSize ?? 0 });
    await tx.insert(studyUnits).values({ id: unitId, resourceId: id, title: input.kind === 'pdf' ? 'Book notes' : isGoogleStudyKind(input.kind) ? 'Document notes' : 'Course notes', sourceUrl: preview?.openUrl ?? null, sortOrder: -1 });
  });
  await flushKnowledgeIndex(); return { id, unitId };
}
export async function saveStudyBlocks(id: string, input: { blocks: unknown; tags: string[] }, version?: string): Promise<string | null> {
  const valid = validateBlocks(input.blocks); if (!valid.ok) throw new Error(valid.error);
  if (!Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string')) throw new Error('Invalid tags');
  const blocks = await canonicalizeDocumentBlocks(valid.blocks);
  const unit = await getStudyUnit(id);
  if (!unit) { if (version !== undefined) return null; throw new Error('Study notes no longer exist'); }
  let rows;
  try {
    rows = await withActiveStudyResource(unit.resourceId, async (tx) => await tx.update(studyUnits).set({ blocks, tags: normalizeTags(input.tags), updatedAt: new Date() }).where(and(eq(studyUnits.id, id), isNull(studyUnits.deletedAt), version === undefined ? undefined : eq(studyNoteVersion, version))).returning({ version: studyNoteVersion }));
  } catch (error) { if (version !== undefined && error instanceof Error && error.message === 'Material no longer exists') return null; throw error; }
  if (!rows.length) { if (version !== undefined) return null; throw new Error('Study notes no longer exist'); }
  await flushKnowledgeIndex(); return rows[0].version;
}
export async function editStudyUnit(resourceId: string, input: { id?: string; title: string; parentId: string | null; pageStart: number | null; pageEnd: number | null; sourceUrl: string | null }) {
  const resource = await getStudyResource(resourceId); if (!resource) throw new Error('Material no longer exists');
  const units = await listStudyUnits(resourceId), title = input.title.trim();
  if (!title || title.length > 200) throw new Error('Choose a title up to 200 characters');
  if (input.id && !units.some((unit) => unit.id === input.id)) throw new Error('Chapter or lesson no longer exists');
  if (input.parentId && !units.some((unit) => unit.id === input.parentId)) throw new Error('Choose a module in this material');
  const seen = new Set(input.id ? [input.id] : []); let parent = input.parentId;
  while (parent) { if (seen.has(parent)) throw new Error('A chapter cannot be placed inside itself'); seen.add(parent); if (seen.size > 33) throw new Error('Keep the hierarchy under 32 levels'); parent = units.find((unit) => unit.id === parent)?.parentId ?? null; }
  for (const page of [input.pageStart, input.pageEnd]) if (page !== null && (!Number.isSafeInteger(page) || page < 1 || (resource.pageCount && page > resource.pageCount))) throw new Error('Choose a page within the PDF');
  if (input.pageStart && input.pageEnd && input.pageStart > input.pageEnd) throw new Error('End page must follow the start page');
  const sourceUrl = input.sourceUrl ? safeSourceUrl(input.sourceUrl) : null;
  if (input.sourceUrl && !sourceUrl) throw new Error('Enter an http or https lesson URL');
  if (resource.kind === 'youtube' && sourceUrl && !youtubeId(sourceUrl) && !youtubePlaylistId(sourceUrl)) throw new Error('Enter a YouTube video or playlist URL');
  if (isGoogleStudyKind(resource.kind) && sourceUrl && googleStudySource(sourceUrl)?.kind !== resource.kind) throw new Error('Enter a matching Google document or published preview URL');
  const candidate = units.map((unit) => ({ ...unit, parentId: unit.id === input.id ? input.parentId : unit.parentId }));
  const tree = input.id ? candidate : [...candidate, { id: 'pending', parentId: input.parentId, sortOrder: 0 }];
  if (orderedStudyUnits(tree).length !== tree.length) throw new Error('Keep the hierarchy under 32 levels');
  const before = units.find((unit) => unit.id === input.id);
  if (before && before.title !== title) await pinWikiReferences([`${resource.title} · ${before.title}`]);
  const values = { title, parentId: input.parentId, pageStart: input.pageStart, pageEnd: input.pageEnd, sourceUrl, updatedAt: new Date() };
  const id = input.id ?? randomUUID();
  await withActiveStudyResource(resourceId, async (tx) => {
    if (input.parentId) { const [parent] = await tx.select({ id: studyUnits.id }).from(studyUnits).where(and(eq(studyUnits.id, input.parentId), eq(studyUnits.resourceId, resourceId), isNull(studyUnits.deletedAt))); if (!parent) throw new Error('Restore the parent chapter first'); }
    if (input.id) { const rows = await tx.update(studyUnits).set(values).where(and(eq(studyUnits.id, id), eq(studyUnits.resourceId, resourceId), isNull(studyUnits.deletedAt))).returning({ id: studyUnits.id }); if (!rows.length) throw new Error('Chapter no longer exists'); }
    else await tx.insert(studyUnits).values({ ...values, id, resourceId, sortOrder: Math.max(0, ...units.map((unit) => unit.sortOrder)) + 1 });
  });
  await flushKnowledgeIndex(); return id;
}
export async function initializeStudyPdf(resourceId: string, pageCount: number, outline: { title: string; page: number; parent: number | null }[]) {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1 || pageCount > 100000 || !Array.isArray(outline) || outline.length > 1000) throw new Error('Invalid PDF outline');
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${resourceId}, 1))`);
    const [resource] = await tx.select().from(studyResources).where(and(eq(studyResources.id, resourceId), isNull(studyResources.deletedAt))).for('update');
    if (!resource || resource.kind !== 'pdf') throw new Error('PDF not found');
    if (resource.outlineImported) return;
    const existing = await tx.select({ id: studyUnits.id }).from(studyUnits).where(eq(studyUnits.resourceId, resourceId));
    for (const [index, entry] of outline.entries()) if (typeof entry.title !== 'string' || !entry.title.trim() || !Number.isSafeInteger(entry.page) || entry.page < 1 || entry.page > pageCount || (entry.parent !== null && (!Number.isSafeInteger(entry.parent) || entry.parent < 0 || entry.parent >= index))) throw new Error('Invalid PDF outline entry');
    const depths: number[] = []; for (const item of outline) { const depth = item.parent === null ? 0 : depths[item.parent] + 1; if (depth > 32) throw new Error('Keep the hierarchy under 32 levels'); depths.push(depth); }
    const ids = outline.map(() => randomUUID());
    // Preserve manual organization if chapters were already created before the PDF finished loading.
    if (existing.length <= 1) for (const [index, item] of outline.entries()) {
      if (typeof item.title !== 'string' || !item.title.trim() || !Number.isSafeInteger(item.page) || item.page < 1 || item.page > pageCount || (item.parent !== null && (!Number.isInteger(item.parent) || item.parent < 0 || item.parent >= index))) throw new Error('Invalid PDF outline entry');
      const depth = (at: number): number => depths[at];
      const next = outline.find((entry, at) => at > index && depth(at) <= depth(index) && entry.page > item.page);
      await tx.insert(studyUnits).values({ id: ids[index], resourceId, title: item.title.trim().slice(0, 200), parentId: item.parent === null ? null : ids[item.parent], sortOrder: index, pageStart: item.page, pageEnd: next ? next.page - 1 : pageCount });
    }
    await tx.update(studyResources).set({ pageCount, outlineImported: true }).where(eq(studyResources.id, resourceId));
  });
  await flushKnowledgeIndex();
}
