import { describe, expect, it } from 'vitest';
import { BlobReader, TextWriter, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { markdownDocumentPath } from '../lib/markdown-export';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('Markdown export with stored attachments', () => {
  it('packages notes and journals, preserves image bytes and drawings, excludes Trash, and supports single-document export', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { journalAssets, journalEntries, knowledgeNotes } = await import('../lib/db/schema');
    const { createMarkdownExport } = await import('../lib/markdown-export-storage');
    const { eq, inArray } = await import('drizzle-orm');
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    let imageId: number | undefined;
    const journalIds: number[] = [];
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3xQAAAAASUVORK5CYII=', 'base64');
    async function open(stream: ReadableStream<Uint8Array>) {
      const blob = await new Response(stream).blob();
      const zip = new ZipReader(new BlobReader(blob), { useWebWorkers: false });
      const entries = (await zip.getEntries()).filter((entry) => !entry.directory);
      return { zip, entries, names: entries.map((entry) => entry.filename) };
    }
    try {
      const [asset] = await db.insert(journalAssets).values({ mimeType: 'image/png', bytes }).returning(); imageId = asset.id;
      const [entry, trashedEntry] = await db.insert(journalEntries).values([
        { entryDate: '2026-10-25', title: 'Export journal', tags: ['reflection'], blocks: [{ id: 'image', type: 'image', assetId: imageId }] },
        { entryDate: '2026-10-24', title: 'Trashed journal', deletedAt: new Date() },
      ]).returning(); journalIds.push(entry.id, trashedEntry.id);
      const [note] = await db.insert(knowledgeNotes).values([
        { id: ids[0], title: 'Same title', folder: 'Systems/Storage', tags: ['storage'], blocks: [
          { id: 'text', type: 'text', text: `[Journal](/journal/${entry.id})\n\n[Other](/notes/${ids[1]})\n\n![Inline](/api/assets/${imageId})` },
          { id: 'board', type: 'board', scene: { elements: [{ type: 'image', fileId: 'picture' }], files: { picture: { id: 'picture', mimeType: 'image/png', dataURL: `data:image/png;base64,${bytes.toString('base64')}`, created: 1 } } } },
        ] },
        { id: ids[1], title: 'Same title' },
        { id: ids[2], title: 'Trashed note', deletedAt: new Date() },
      ]).returning();
      const all = await open(await createMarkdownExport({}, 'https://app.example'));
      try {
        expect(all.names.filter((name) => name.startsWith('Notes/'))).toHaveLength(2);
        expect(all.names.filter((name) => name.startsWith('Journal/'))).toHaveLength(1);
        expect(all.names).not.toEqual(expect.arrayContaining([expect.stringContaining('Trashed')]));
        expect(all.names.filter((name) => name === `attachments/image-${imageId}.png`)).toHaveLength(1);
        const image = all.entries.find((entry) => entry.filename === `attachments/image-${imageId}.png`)!;
        expect(Buffer.from(await image.getData!(new Uint8ArrayWriter()))).toEqual(bytes);
        const notePath = markdownDocumentPath({ ...note, kind: 'note', createdAt: note.createdAt.toISOString(), updatedAt: note.updatedAt.toISOString() });
        const markdown = await all.entries.find((entry) => entry.filename === notePath)!.getData!(new TextWriter());
        expect(markdown).toContain('../../../Journal/Export%20journal--journal-');
        expect(markdown).toContain('Same%20title--note-');
        expect(markdown).not.toContain('/api/assets/');
        const drawing = await all.entries.find((entry) => entry.filename.endsWith('.excalidraw'))!.getData!(new TextWriter());
        expect(JSON.parse(drawing).files.picture.dataURL).toBe(`data:image/png;base64,${bytes.toString('base64')}`);
      } finally { await all.zip.close(); }
      const single = await open(await createMarkdownExport({ kind: 'note', id: ids[0] }, 'https://app.example'));
      try {
        expect(single.names.filter((name) => name.endsWith('.md'))).toHaveLength(2); // README + one document
        const markdown = await single.entries.find((entry) => entry.filename.startsWith('Notes/'))!.getData!(new TextWriter());
        expect(markdown).toContain(`https://app.example/journal/${entry.id}`);
      } finally { await single.zip.close(); }
      const journals = await open(await createMarkdownExport({ kind: 'journal' }, 'https://app.example'));
      try { expect(journals.names.some((name) => name.startsWith('Notes/'))).toBe(false); expect(journals.names.filter((name) => name.startsWith('Journal/'))).toHaveLength(1); } finally { await journals.zip.close(); }
      await expect(createMarkdownExport({ kind: 'note', id: ids[2] }, 'https://app.example')).rejects.toMatchObject({ status: 404 });
      await db.delete(journalAssets).where(eq(journalAssets.id, imageId)); imageId = undefined;
      await expect(createMarkdownExport({ kind: 'note', id: ids[0] }, 'https://app.example')).rejects.toThrow('attachment is missing');
    } finally {
      await db.delete(knowledgeNotes).where(inArray(knowledgeNotes.id, ids));
      if (journalIds.length) await db.delete(journalEntries).where(inArray(journalEntries.id, journalIds));
      if (imageId) await db.delete(journalAssets).where(eq(journalAssets.id, imageId));
      await closeDb();
    }
  });
});
