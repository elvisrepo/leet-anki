import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from './db/client';
import { studyResources, studyUnits } from './db/schema';
import { flushKnowledgeIndex } from './knowledge-index';
import { deleteOrphanJournalAssets } from './queries';
import { deleteStudyFile } from './study-storage';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function materialMutation<T>(id: string, trashed: boolean, action: (tx: Transaction) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(847216394)`);
    const [resource] = await tx.select({ id: studyResources.id }).from(studyResources).where(and(eq(studyResources.id, id), trashed ? isNotNull(studyResources.deletedAt) : isNull(studyResources.deletedAt))).for('update');
    if (!resource) throw new Error(trashed ? 'Material is no longer in Trash. Refresh and try again.' : 'Restore the material first, or refresh if it was deleted.');
    return action(tx);
  });
}
async function unitResource(id: string) {
  const [row] = await db.select({ resourceId: studyUnits.resourceId }).from(studyUnits).where(eq(studyUnits.id, id));
  if (!row) throw new Error('Chapter or lesson no longer exists');
  return row.resourceId;
}
export async function getStudyTrash() {
  const [materials, chapters] = await Promise.all([
    db.select({ id: studyResources.id, title: studyResources.title, kind: studyResources.kind, deletedAt: studyResources.deletedAt, count: sql<number>`(select count(*)::int from study_units where resource_id = ${studyResources.id})` }).from(studyResources).where(isNotNull(studyResources.deletedAt)).orderBy(desc(studyResources.deletedAt)),
    db.select({ id: studyUnits.id, resourceId: studyUnits.resourceId, title: studyUnits.title, resourceTitle: studyResources.title, deletedAt: studyUnits.deletedAt, canRestore: sql<boolean>`not exists (select 1 from study_units parent where parent.id = ${studyUnits.parentId} and parent.deleted_at is not null)` }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId)).where(and(isNotNull(studyUnits.deletedAt), isNull(studyResources.deletedAt))).orderBy(desc(studyUnits.deletedAt), asc(studyUnits.sortOrder)),
  ]);
  return { materials: materials.map((row) => ({ ...row, deletedAt: row.deletedAt!.toISOString() })), chapters: chapters.map((row) => ({ ...row, deletedAt: row.deletedAt!.toISOString() })) };
}
export async function trashStudyResource(id: string) {
  await materialMutation(id, false, async (tx) => {
    const [child] = await tx.select({ id: studyResources.id }).from(studyResources).where(and(eq(studyResources.topicId, id), isNull(studyResources.deletedAt))).limit(1);
    if (child) throw new Error('Move or trash the topic’s materials before moving the topic to Trash.');
    await tx.update(studyResources).set({ deletedAt: new Date() }).where(eq(studyResources.id, id));
    await tx.update(studyUnits).set({ noteRevision: sql`${studyUnits.noteRevision} + 1` }).where(eq(studyUnits.resourceId, id));
  });
  await flushKnowledgeIndex();
}
export async function restoreStudyResource(id: string) {
  await materialMutation(id, true, async (tx) => {
    await tx.update(studyResources).set({ deletedAt: null }).where(eq(studyResources.id, id));
    await tx.update(studyUnits).set({ noteRevision: sql`${studyUnits.noteRevision} + 1` }).where(eq(studyUnits.resourceId, id));
  });
  await flushKnowledgeIndex();
}
export async function permanentlyDeleteStudyResource(id: string) {
  const file = await materialMutation(id, true, async (tx) => {
    const [row] = await tx.delete(studyResources).where(eq(studyResources.id, id)).returning({ fileName: studyResources.fileName }); return row.fileName;
  });
  await flushKnowledgeIndex(); await deleteOrphanJournalAssets(); await deleteStudyFile(file);
}
export async function trashStudyUnit(id: string) {
  const resourceId = await unitResource(id);
  await materialMutation(resourceId, false, async (tx) => {
    const rows = await tx.select({ id: studyUnits.id, parentId: studyUnits.parentId, deletedAt: studyUnits.deletedAt }).from(studyUnits).where(eq(studyUnits.resourceId, resourceId));
    if (!rows.some((row) => row.id === id && !row.deletedAt)) throw new Error('Chapter is already in Trash');
    if (rows.filter((row) => !row.deletedAt).length <= 1) throw new Error('Keep at least one notes document, or move the whole material to Trash.');
    if (rows.some((row) => row.parentId === id && !row.deletedAt)) throw new Error('Move or trash the child lessons first.');
    await tx.update(studyUnits).set({ deletedAt: new Date(), noteRevision: sql`${studyUnits.noteRevision} + 1`, updatedAt: new Date() }).where(eq(studyUnits.id, id));
    await tx.update(studyResources).set({ lastUnitId: rows.find((row) => row.id !== id && !row.deletedAt)!.id }).where(and(eq(studyResources.id, resourceId), eq(studyResources.lastUnitId, id)));
  });
  await flushKnowledgeIndex();
}
export async function restoreStudyUnit(id: string) {
  const resourceId = await unitResource(id);
  await materialMutation(resourceId, false, async (tx) => {
    const [unit] = await tx.select().from(studyUnits).where(and(eq(studyUnits.id, id), isNotNull(studyUnits.deletedAt)));
    if (!unit) throw new Error('Chapter is no longer in Trash');
    if (unit.parentId) { const [parent] = await tx.select({ id: studyUnits.id }).from(studyUnits).where(and(eq(studyUnits.id, unit.parentId), isNull(studyUnits.deletedAt))); if (!parent) throw new Error('Restore the parent chapter first.'); }
    await tx.update(studyUnits).set({ deletedAt: null, noteRevision: sql`${studyUnits.noteRevision} + 1`, updatedAt: new Date() }).where(eq(studyUnits.id, id));
  });
  await flushKnowledgeIndex(); return resourceId;
}
export async function permanentlyDeleteStudyUnit(id: string) {
  const resourceId = await unitResource(id);
  await materialMutation(resourceId, false, async (tx) => {
    const rows = await tx.select({ id: studyUnits.id, parentId: studyUnits.parentId, deletedAt: studyUnits.deletedAt }).from(studyUnits).where(eq(studyUnits.resourceId, resourceId));
    if (!rows.some((row) => row.id === id && row.deletedAt)) throw new Error('Only chapters in Trash can be permanently deleted.');
    const ids = new Set([id]); let previous = 0;
    while (ids.size !== previous) { previous = ids.size; for (const row of rows) if (row.parentId && ids.has(row.parentId)) ids.add(row.id); }
    if (rows.some((row) => ids.has(row.id) && !row.deletedAt)) throw new Error('A child chapter was restored. Refresh and try again.');
    await tx.delete(studyUnits).where(inArray(studyUnits.id, [...ids]));
  });
  await flushKnowledgeIndex(); await deleteOrphanJournalAssets();
}
