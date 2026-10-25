import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { TextReader, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';
import { db } from './db/client';
import { journalAssets, journalEntries, knowledgeNotes, problems } from './db/schema';
import { markdownDocumentPath, referencedExportAssets, renderMarkdownDocument, type MarkdownDocument } from './markdown-export';
import type { KnowledgeDocument } from './knowledge';
import { getKnowledgeHeaders } from './knowledge-index';

export class MarkdownExportError extends Error {
  constructor(message: string, public status = 500) { super(message); }
}
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const MAX_EXPORT_BYTES = 500_000_000;
const README = `# Markdown export

Notes and journal entries are Markdown files with title, tags, dates, and folder metadata. Trash and unsaved browser drafts are excluded. This is a portable reading copy, not an application backup for Restore.

Unzip the entire archive before opening it. You can open this folder as an Obsidian vault. Images are in attachments/. Drawing links open editable .excalidraw files with embedded images; open them in Excalidraw or install the Obsidian Excalidraw plugin. No drawing preview is generated.

Links to documents included in this ZIP point to their local Markdown files. Links to other application pages still point to this application's address. External images and videos remain online links; their content is not downloaded.
`;

/** Build on disk before sending headers: a missing attachment never produces a successful partial download. */
export async function createMarkdownExport(selection: { kind?: 'note' | 'journal'; id?: string }, origin: string) {
  const otherHeaders = (await getKnowledgeHeaders()).filter((doc) => doc.kind !== 'note' && doc.kind !== 'journal');
  const snapshot = await db.transaction(async (tx) => {
    const [noteHeaders, journalHeaders, problemRows] = await Promise.all([
      tx.select({ id: knowledgeNotes.id, title: knowledgeNotes.title, folder: knowledgeNotes.folder, tags: knowledgeNotes.tags, updatedAt: knowledgeNotes.updatedAt }).from(knowledgeNotes).where(isNull(knowledgeNotes.deletedAt)).orderBy(asc(knowledgeNotes.id)),
      tx.select({ id: journalEntries.id, title: journalEntries.title, tags: journalEntries.tags, updatedAt: journalEntries.updatedAt }).from(journalEntries).where(isNull(journalEntries.deletedAt)).orderBy(asc(journalEntries.id)),
      tx.select({ id: problems.id, title: problems.title, slug: problems.slug, leetcodeUrl: problems.leetcodeUrl }).from(problems),
    ]);
    const documents: MarkdownDocument[] = [];
    if (!selection.kind || selection.kind === 'note') {
      const rows = await tx.select().from(knowledgeNotes).where(and(isNull(knowledgeNotes.deletedAt), selection.id ? eq(knowledgeNotes.id, selection.id) : undefined)).orderBy(asc(knowledgeNotes.id));
      documents.push(...rows.map((row) => ({ ...row, kind: 'note' as const, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })));
    }
    if (!selection.kind || selection.kind === 'journal') {
      const rows = await tx.select().from(journalEntries).where(and(isNull(journalEntries.deletedAt), selection.id ? eq(journalEntries.id, Number(selection.id)) : undefined)).orderBy(asc(journalEntries.id));
      documents.push(...rows.map((row) => ({ ...row, id: String(row.id), kind: 'journal' as const, title: row.title || `Journal · ${row.entryDate}`, folder: '', createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })));
    }
    if (selection.id && !documents.length) throw new MarkdownExportError('This document no longer exists or is in Trash.', 404);
    const catalog: KnowledgeDocument[] = [
      ...otherHeaders,
      ...noteHeaders.map((row) => ({ ...row, id: `note:${row.id}`, kind: 'note' as const, href: `/notes/${row.id}`, updatedAt: row.updatedAt.toISOString(), searchText: '', outgoing: [], unresolved: [] })),
      ...journalHeaders.map((row) => ({ ...row, title: row.title || 'Untitled entry', id: `journal:${row.id}`, kind: 'journal' as const, href: `/journal/${row.id}`, folder: '', updatedAt: row.updatedAt.toISOString(), searchText: '', outgoing: [], unresolved: [] })),
    ];
    const ids = referencedExportAssets(documents);
    const assets = ids.length ? await tx.select({ id: journalAssets.id, mimeType: journalAssets.mimeType }).from(journalAssets).where(inArray(journalAssets.id, ids)) : [];
    if (assets.length !== ids.length) throw new MarkdownExportError('An image attachment is missing. Export stopped so it is not silently omitted.');
    return { documents, catalog, problemRows, assets };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  const paths = new Map(snapshot.documents.map((doc) => [`${doc.kind}:${doc.id}`, markdownDocumentPath(doc)]));
  const assets = new Map(snapshot.assets.map((asset) => {
    const extension = EXTENSIONS[asset.mimeType];
    if (!extension) throw new MarkdownExportError('An image has an unsupported file type.');
    return [asset.id, `attachments/image-${asset.id}.${extension}`] as const;
  }));
  const problemMap = new Map(snapshot.problemRows.map((row) => [row.id, row]));
  const directory = await mkdtemp(join(tmpdir(), 'leet-markdown-'));
  const cleanup = () => rm(directory, { recursive: true, force: true });
  const file = join(directory, 'export.zip');
  const output = createWriteStream(file, { flags: 'wx' });
  const zip = new ZipWriter(Writable.toWeb(output) as WritableStream<Uint8Array>, { level: 0, useWebWorkers: false });
  let bytes = 0;
  const checkSize = (size: number) => { bytes += size; if (bytes > MAX_EXPORT_BYTES) throw new MarkdownExportError('Markdown export exceeds 500 MB. Export individual documents instead.', 413); };
  try {
    await zip.add('README.md', new TextReader(README));
    for (const doc of snapshot.documents) for (const entry of renderMarkdownDocument(doc, paths, assets, snapshot.catalog, origin, problemMap)) {
      checkSize(Buffer.byteLength(entry.text));
      await zip.add(entry.path, new TextReader(entry.text));
    }
    for (const [id, path] of assets) {
      const [asset] = await db.select({ bytes: journalAssets.bytes }).from(journalAssets).where(eq(journalAssets.id, id));
      if (!asset) throw new MarkdownExportError('An image attachment disappeared during export. Please try again.');
      checkSize(asset.bytes.byteLength);
      await zip.add(path, new Uint8ArrayReader(asset.bytes));
    }
    await zip.close();
    const input = createReadStream(file);
    input.once('close', () => { void cleanup().catch(() => {}); });
    return Readable.toWeb(input) as ReadableStream<Uint8Array>;
  } catch (error) {
    output.destroy();
    await cleanup();
    throw error;
  }
}
