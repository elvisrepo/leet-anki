'use server';

import { and, eq, isNull, isNotNull, like, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { knowledgeFolders, knowledgeNotes } from '@/lib/db/schema';
import { canonicalizeDocumentBlocks, getPinnedKnowledgeNoteIds, setKnowledgeNotePinned, pinWikiReferences, getKnowledgeNote, knowledgeNoteVersion, getKnowledgeDocumentHeaders } from '@/lib/knowledge-queries';
import { flushKnowledgeIndex } from '@/lib/knowledge-index';
import { normalizeFolder, normalizeTags } from '@/lib/knowledge';
import { validateBlocks } from '@/lib/journal';
import { revalidatePath } from 'next/cache';
import { deleteOrphanJournalAssets, getProblemCards } from '@/lib/queries';
import { requireAppAccess } from '@/lib/require-app-access';

export async function loadNoteDraftCards(ids: number[]) {
  await requireAppAccess();
  if (!Array.isArray(ids) || ids.length > 200 || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) return [];
  return getProblemCards(ids);
}

export async function pinNote(id: string, pinned: boolean) {
  await requireAppAccess();
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || typeof pinned !== 'boolean') return { ok: false as const, error: 'Invalid note pin.' };
  try {
    await setKnowledgeNotePinned(id, pinned);
    revalidatePath('/notes', 'layout');
    return { ok: true as const, ids: await getPinnedKnowledgeNoteIds() };
  } catch { return { ok: false as const, error: 'Could not update the pin. The note may have been deleted.' }; }
}

export async function createNote(title = 'Untitled', folder = ''): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireAppAccess();
  try {
    const path = normalizeFolder(folder);
    const id = crypto.randomUUID();
    await db.transaction(async (tx) => {
      if (path) await tx.insert(knowledgeFolders).values({ path }).onConflictDoNothing();
      await tx.insert(knowledgeNotes).values({ id, title: title.trim().slice(0, 200) || 'Untitled', folder: path });
    });
    await pinWikiReferences([title.trim().slice(0, 200) || 'Untitled']);
    await flushKnowledgeIndex();
    revalidatePath('/notes', 'layout');
    return { ok: true, id };
  } catch { return { ok: false, error: 'Could not create the note.' }; }
}

export async function loadLatestNote(id: string) { await requireAppAccess(); return getKnowledgeNote(id); }

export async function saveNote(input: { id: string; title: string; folder: string; tags: string[]; blocks: unknown; version?: string }): Promise<import('@/lib/note-autosave').NoteSaveResult> {
  await requireAppAccess();
  if (typeof input.title !== 'string' || typeof input.folder !== 'string' || !Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string')) return { ok: false, error: 'Invalid note metadata.' };
  const valid = validateBlocks(input.blocks);
  if (!valid.ok) return valid;
  if (typeof input.version !== 'string' || !/^[a-f0-9]{32}$/.test(input.version)) return { ok: false, conflict: true, error: 'This draft has no current version. Load the latest note or keep your draft as a copy.' };
  try {
    const folder = normalizeFolder(input.folder);
    const [existing] = await db.select({ title: knowledgeNotes.title, version: knowledgeNoteVersion }).from(knowledgeNotes).where(and(eq(knowledgeNotes.id, input.id), isNull(knowledgeNotes.deletedAt)));
    if (!existing) return { ok: false, conflict: true, error: 'This note was deleted. You can keep your draft as a new note.' };
    if (existing.version !== input.version) return { ok: false, conflict: true, error: 'This note changed elsewhere. Your draft has been kept.' };
    const renameHeaders = existing.title !== input.title.trim() ? await getKnowledgeDocumentHeaders() : undefined;
    const blocks = await canonicalizeDocumentBlocks(valid.blocks);
    const updated = await db.transaction(async (tx) => {
      if (folder) await tx.insert(knowledgeFolders).values({ path: folder }).onConflictDoNothing();
      return tx.update(knowledgeNotes).set({ title: input.title.trim().slice(0, 200) || 'Untitled', folder, tags: normalizeTags(input.tags), blocks, updatedAt: new Date() }).where(and(eq(knowledgeNotes.id, input.id), eq(knowledgeNoteVersion, input.version!), isNull(knowledgeNotes.deletedAt))).returning({ version: knowledgeNoteVersion });
    });
    if (!updated.length) return { ok: false, conflict: true, error: 'This note changed elsewhere or was deleted. Your draft has been kept.' };
    if (renameHeaders) await pinWikiReferences([existing.title], renameHeaders);
    await flushKnowledgeIndex();
    return { ok: true, version: updated[0].version };
  } catch (error) { return { ok: false, error: error instanceof Error && error.message.startsWith('Choose a folder path') ? error.message : 'Could not save the note. Try again.' }; }
}

/** Client-generated identity makes retrying a copy request safe after a lost response. */
export async function copyNoteDraft(input: { id: string; title: string; folder: string; tags: string[]; blocks: unknown }) {
  await requireAppAccess();
  if (typeof input.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(input.id) || typeof input.title !== 'string' || typeof input.folder !== 'string' || !Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string')) return { ok: false as const, error: 'Invalid draft.' };
  const valid = validateBlocks(input.blocks);
  if (!valid.ok) return valid;
  try {
    const folder = normalizeFolder(input.folder), blocks = await canonicalizeDocumentBlocks(valid.blocks);
    const title = `${input.title.trim().slice(0, 185) || 'Untitled'} (draft copy)`, tags = normalizeTags(input.tags);
    await db.transaction(async (tx) => {
      if (folder) await tx.insert(knowledgeFolders).values({ path: folder }).onConflictDoNothing();
      await tx.insert(knowledgeNotes).values({ id: input.id, title, folder, tags, blocks }).onConflictDoNothing();
    });
    const [copy] = await db.select({ id: knowledgeNotes.id }).from(knowledgeNotes).where(and(eq(knowledgeNotes.id, input.id), isNull(knowledgeNotes.deletedAt), eq(knowledgeNotes.title, title), eq(knowledgeNotes.folder, folder), eq(knowledgeNotes.tags, tags), eq(knowledgeNotes.blocks, blocks)));
    if (!copy) return { ok: false as const, error: 'The draft copy changed or moved to Trash. Your browser draft is retained; edit it to create a new copy.' };
    await flushKnowledgeIndex(); revalidatePath('/notes', 'layout');
    return { ok: true as const, id: input.id };
  } catch { return { ok: false as const, error: 'Could not keep the draft as a copy. Your browser draft is retained; try again.' }; }
}

/** Move to Trash; content and image references remain authoritative until permanent deletion. */
export async function deleteNote(id: string, version?: string): Promise<import('@/lib/note-autosave').NoteSaveResult> {
  await requireAppAccess();
  if (typeof version !== 'string' || !/^[a-f0-9]{32}$/.test(version)) return { ok: false, conflict: true, error: 'Reload the note before moving it to Trash.' };
  try {
    const rows = await db.update(knowledgeNotes).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(knowledgeNotes.id, id), isNull(knowledgeNotes.deletedAt), eq(knowledgeNoteVersion, version))).returning({ id: knowledgeNotes.id });
    if (!rows.length) return { ok: false, conflict: true, error: 'This note changed elsewhere or is already in Trash. Your draft is retained.' };
    await flushKnowledgeIndex(); revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch { return { ok: false, error: 'Could not move the note to Trash. Try again.' }; }
}
export async function restoreNote(id: string): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  try {
    const restored = await db.transaction(async (tx) => {
      const [row] = await tx.update(knowledgeNotes).set({ deletedAt: null, updatedAt: new Date() }).where(and(eq(knowledgeNotes.id, id), isNotNull(knowledgeNotes.deletedAt))).returning({ folder: knowledgeNotes.folder });
      if (!row) return false;
      if (row.folder) await tx.insert(knowledgeFolders).values({ path: row.folder }).onConflictDoNothing();
      return true;
    });
    if (!restored) return { ok: false, error: 'This note is no longer in Trash. Refresh to see its current state.' };
    await flushKnowledgeIndex(); revalidatePath('/notes', 'layout'); return { ok: true };
  } catch { return { ok: false, error: 'Could not restore the note. Try again.' }; }
}
export async function permanentlyDeleteNote(id: string): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  try {
    const rows = await db.delete(knowledgeNotes).where(and(eq(knowledgeNotes.id, id), isNotNull(knowledgeNotes.deletedAt))).returning({ id: knowledgeNotes.id });
    if (!rows.length) return { ok: false, error: 'Only notes currently in Trash can be deleted permanently. Refresh and try again.' };
    await flushKnowledgeIndex(); await deleteOrphanJournalAssets(); revalidatePath('/notes', 'layout'); return { ok: true };
  } catch { return { ok: false, error: 'Could not delete the note permanently. Try again.' }; }
}

export async function createFolder(value: string): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  try {
    const path = normalizeFolder(value);
    if (!path) return { ok: false, error: 'Enter a folder name.' };
    await db.insert(knowledgeFolders).values({ path }).onConflictDoNothing();
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'Could not create the folder.' }; }
}

export async function renameFolder(from: string, to: string): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  try {
    const oldPath = normalizeFolder(from), newPath = normalizeFolder(to);
    if (!oldPath || !newPath || oldPath === newPath) return { ok: false, error: 'Choose a different folder name.' };
    if (newPath.startsWith(`${oldPath}/`)) return { ok: false, error: 'A folder cannot be moved inside itself.' };
    await db.transaction(async (tx) => {
      const folders = await tx.select().from(knowledgeFolders);
      if (folders.some((row) => row.path === newPath || row.path.startsWith(`${newPath}/`))) throw new Error('A folder with that name already exists.');
      const notes = await tx.select({ id: knowledgeNotes.id, folder: knowledgeNotes.folder }).from(knowledgeNotes).where(isNull(knowledgeNotes.deletedAt));
      for (const row of folders.filter((row) => row.path === oldPath || row.path.startsWith(`${oldPath}/`))) {
        await tx.delete(knowledgeFolders).where(eq(knowledgeFolders.path, row.path));
        await tx.insert(knowledgeFolders).values({ path: newPath + row.path.slice(oldPath.length) }).onConflictDoNothing();
      }
      for (const row of notes.filter((row) => row.folder === oldPath || row.folder.startsWith(`${oldPath}/`))) {
        await tx.update(knowledgeNotes).set({ folder: newPath + row.folder.slice(oldPath.length) }).where(and(eq(knowledgeNotes.id, row.id), isNull(knowledgeNotes.deletedAt)));
      }
    });
    await flushKnowledgeIndex();
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'Could not rename the folder.' }; }
}

export async function deleteFolder(value: string): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  try {
    const path = normalizeFolder(value);
    const rows = await db.select({ id: knowledgeNotes.id }).from(knowledgeNotes).where(and(isNull(knowledgeNotes.deletedAt), or(eq(knowledgeNotes.folder, path), like(knowledgeNotes.folder, `${path.replace(/[\\%_]/g, '\\$&')}/%`)))).limit(1);
    if (rows.length) return { ok: false, error: 'Move the notes out of this folder before deleting it.' };
    await db.delete(knowledgeFolders).where(or(eq(knowledgeFolders.path, path), like(knowledgeFolders.path, `${path.replace(/[\\%_]/g, '\\$&')}/%`)));
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch { return { ok: false, error: 'Could not delete the folder.' }; }
}

/** Space-completion is idempotent, including requests from separate editor blocks/tabs. */
export async function ensureWikiNote(target: string): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  await requireAppAccess();
  const title = typeof target === 'string' ? target.trim() : '';
  if (!title || title.length > 200) return { ok: false, error: 'Choose a note title between 1 and 200 characters.' };
  try {
    const { getKnowledgeDocumentHeaders } = await import('@/lib/knowledge-queries');
    const { resolveDocument } = await import('@/lib/knowledge');
    const documents = await getKnowledgeDocumentHeaders();
    const existing = resolveDocument(title, documents);
    if (existing) return { ok: true, href: existing.href };
    if (documents.filter((doc) => doc.title.toLocaleLowerCase() === title.toLocaleLowerCase()).length > 1) return { ok: false, error: 'Several documents have that title. Choose one using [[ autocomplete.' };
    if (/^(note:|journal:|solution:|problem-note:|problem:|study:|\/)/.test(title)) return { ok: false, error: 'That document no longer exists. Choose another note.' };
    const id = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${title.toLocaleLowerCase()}, 0))`);
      const rows = await tx.select({ id: knowledgeNotes.id }).from(knowledgeNotes).where(and(sql`lower(${knowledgeNotes.title}) = ${title.toLocaleLowerCase()}`, isNull(knowledgeNotes.deletedAt)));
      if (rows.length > 1) throw new Error('Ambiguous title');
      if (rows[0]) return rows[0].id;
      const id = crypto.randomUUID();
      await tx.insert(knowledgeNotes).values({ id, title });
      return id;
    });
    await pinWikiReferences([title]);
    await flushKnowledgeIndex();
    revalidatePath('/notes', 'layout');
    return { ok: true, href: `/notes/${id}` };
  } catch { return { ok: false, error: 'Could not create the note link. Your text was kept; try again.' }; }
}
