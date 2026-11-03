import { and, asc, desc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import { db } from './db/client';
import { journalEntries, knowledgeNotes, knowledgeFolders, knowledgeNotePins, problemSolutionNotes, problems, progress, studyUnits, studyResources } from './db/schema';
import { linkWikiMarkdown, type KnowledgeDocument } from './knowledge';
import { flushKnowledgeIndex, getKnowledgeHeaders, knowledgeSnapshot, readKnowledgeSources, wikiSourceIds } from './knowledge-index';
import type { JournalBlock } from './journal';

export interface KnowledgeNote {
  id: string; title: string; folder: string; tags: string[]; blocks: JournalBlock[]; updatedAt: string; createdAt?: string; version?: string;
}

/** Content fingerprint also detects folder moves/link normalization that do not touch updated_at. */
export const knowledgeNoteVersion = sql<string>`md5(jsonb_build_array(${knowledgeNotes.title}, ${knowledgeNotes.folder}, ${knowledgeNotes.tags}, ${knowledgeNotes.blocks}, ${knowledgeNotes.deletedAt}, extract(epoch from ${knowledgeNotes.updatedAt}))::text)`;

export async function getKnowledgeNote(id: string): Promise<KnowledgeNote | null> {
  const [row] = await db.select({ note: knowledgeNotes, version: knowledgeNoteVersion }).from(knowledgeNotes).where(and(eq(knowledgeNotes.id, id), isNull(knowledgeNotes.deletedAt)));
  return row ? { ...row.note, version: row.version, createdAt: row.note.createdAt.toISOString(), updatedAt: row.note.updatedAt.toISOString() } : null;
}

/** Trash listings never load drawing/image payloads or full note bodies. */
export async function getTrashedNotes() {
  const rows = await db.select({ id: knowledgeNotes.id, title: knowledgeNotes.title, folder: knowledgeNotes.folder, tags: knowledgeNotes.tags, deletedAt: knowledgeNotes.deletedAt, blockCount: sql<number>`jsonb_array_length(${knowledgeNotes.blocks})` })
    .from(knowledgeNotes).where(isNotNull(knowledgeNotes.deletedAt)).orderBy(desc(knowledgeNotes.deletedAt), asc(knowledgeNotes.id));
  return rows.map((row) => ({ ...row, deletedAt: row.deletedAt!.toISOString() }));
}

export async function getKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  return (await knowledgeSnapshot(undefined, true)).documents;
}
export const getKnowledgeSnapshot = knowledgeSnapshot;
export const getKnowledgeDocumentHeaders = getKnowledgeHeaders;

export async function getPinnedKnowledgeNoteIds(): Promise<string[]> {
  return (await db.select({ noteId: knowledgeNotePins.noteId }).from(knowledgeNotePins).innerJoin(knowledgeNotes, eq(knowledgeNotes.id, knowledgeNotePins.noteId)).where(isNull(knowledgeNotes.deletedAt)).orderBy(asc(knowledgeNotePins.noteId))).map((row) => row.noteId);
}
export async function setKnowledgeNotePinned(id: string, pinned: boolean): Promise<void> {
  if (!await getKnowledgeNote(id)) throw new Error('Note no longer exists');
  if (pinned) await db.insert(knowledgeNotePins).values({ noteId: id }).onConflictDoNothing();
  else await db.delete(knowledgeNotePins).where(eq(knowledgeNotePins.noteId, id));
}

export async function canonicalizeDocumentBlocks(blocks: JournalBlock[]): Promise<JournalBlock[]> {
  if (!blocks.some((block) => block.type === 'text' && block.text.includes('[['))) return blocks;
  const documents = await getKnowledgeHeaders();
  return blocks.map((block) => block.type === 'text' ? { ...block, text: linkWikiMarkdown(block.text, documents) } : block);
}

export async function getKnowledgeFolders(): Promise<string[]> {
  const rows = await db.select().from(knowledgeFolders).orderBy(asc(knowledgeFolders.path));
  return rows.map((row) => row.path);
}

/** Pin newly resolved and incoming wiki links before a create/rename changes title lookup. */
export async function pinWikiReferences(targets?: string[], documentsBeforeRename?: KnowledgeDocument[]): Promise<void> {
  const ids = await wikiSourceIds(targets);
  if (!ids.length) return;
  const documents = documentsBeforeRename ?? await getKnowledgeHeaders();
  const sources = await readKnowledgeSources(db, ids);
  for (const { document, blocks: before } of sources) {
    const blocks = before.map((block) => block.type === 'text' ? { ...block, text: linkWikiMarkdown(block.text, documents) } : block);
    if (JSON.stringify(blocks) === JSON.stringify(before)) continue;
    const [kind, id] = document.id.split(':');
    if (kind === 'note') await db.update(knowledgeNotes).set({ blocks }).where(and(eq(knowledgeNotes.id, id), eq(knowledgeNotes.blocks, before), isNull(knowledgeNotes.deletedAt)));
    if (kind === 'journal') await db.update(journalEntries).set({ blocks }).where(and(eq(journalEntries.id, Number(id)), eq(journalEntries.blocks, before), isNull(journalEntries.deletedAt)));
    if (kind === 'study') await db.update(studyUnits).set({ blocks }).where(and(eq(studyUnits.id, id), eq(studyUnits.blocks, before), isNull(studyUnits.deletedAt), sql`exists (select 1 from ${studyResources} where ${studyResources.id} = ${studyUnits.resourceId} and ${studyResources.deletedAt} is null)`));
    if (kind === 'solution') await db.update(problemSolutionNotes).set({ blocks }).where(and(eq(problemSolutionNotes.problemId, Number(id)), eq(problemSolutionNotes.blocks, before)));
  }
  await flushKnowledgeIndex();
}

/** Problem notes use the original progress row in both workspaces. */
export async function getProblemNote(problemId: number) {
  if (!Number.isSafeInteger(problemId) || problemId <= 0) return null;
  const [row] = await db.select({ id: problems.id, title: problems.title, slug: problems.slug, track: problems.track,
    keyInsight: progress.keyInsight, commonMistake: progress.commonMistake, notes: progress.notes, notesFormat: progress.notesFormat,
  }).from(problems).leftJoin(progress, eq(progress.problemId, problems.id)).where(eq(problems.id, problemId));
  return row ?? null;
}
