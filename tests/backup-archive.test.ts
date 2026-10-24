import { randomUUID } from 'node:crypto';
import { mkdtemp, open, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { archivePdfPath, makeBackupManifest, openBackupArchive } from '../lib/backup-archive';
import { createBackupArchive, stageBackupArchive } from '../lib/backup-archive-storage';
import { prepareStudyRestore } from '../lib/study-backup-storage';
import { studyFilePath } from '../lib/study-storage';
import { validateExport, type ExportPayload } from '../lib/backup';
import { MAX_JSON_BACKUP_BYTES } from '../lib/backup-limits';

// These tests exercise file staging only, without opening a database connection.
vi.mock('../lib/db/client', () => ({ db: {} }));

let directory: string;
let previousDirectory: string | undefined;
const pdf = Buffer.from('%PDF-1.4\nBackup source\n%%EOF\n');
beforeEach(async () => {
  previousDirectory = process.env.STUDY_PDF_DIR;
  directory = await mkdtemp(join(tmpdir(), 'leet-archive-test-'));
  process.env.STUDY_PDF_DIR = directory;
});
afterEach(async () => {
  if (previousDirectory === undefined) delete process.env.STUDY_PDF_DIR;
  else process.env.STUDY_PDF_DIR = previousDirectory;
  await rm(directory, { recursive: true, force: true });
});

async function payloadWithBooks(count = 1, size = pdf.length): Promise<ExportPayload> {
  const payload: ExportPayload = {
    version: 1, exportedAt: '2026-10-24T00:00:00Z',
    settings: { timezone: 'UTC', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' }, progress: [], attempts: [],
    study: { resources: [], units: [], annotations: [], pdfs: {} },
  };
  for (let i = 0; i < count; i++) {
    const id = randomUUID(), unitId = randomUUID(), fileName = `${randomUUID()}.pdf`;
    const file = await open(studyFilePath(fileName), 'wx');
    try { await file.write(pdf); await file.truncate(size); } finally { await file.close(); }
    payload.study!.resources.push({ id, title: `Book ${i}`, topic: 'Systems', kind: 'pdf', sourceUrl: null, fileName, byteSize: size, pageCount: 1, outlineImported: true, lastUnitId: unitId, createdAt: payload.exportedAt });
    payload.study!.units.push({ id: unitId, resourceId: id, title: 'Chapter', parentId: null, sortOrder: 0, pageStart: 1, pageEnd: 1, sourceUrl: null, lastPage: 1, lastSeconds: 0, lastVideoId: null, completed: false, blocks: [], tags: [], updatedAt: payload.exportedAt });
  }
  return payload;
}
async function archiveBlob(payload: ExportPayload, files?: [string, Uint8Array][]) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { level: 0, useWebWorkers: false });
  await zip.add('manifest.json', new TextReader(JSON.stringify(makeBackupManifest(payload))));
  for (const [name, bytes] of files ?? payload.study!.resources.map((row): [string, Uint8Array] => [archivePdfPath(row.id), pdf])) await zip.add(name, new Uint8ArrayReader(bytes));
  return new Blob([await zip.close()]);
}

describe('streamed portable backup archives', () => {
  it('previews by range reads and restores original PDF bytes from streamed entries', async () => {
    const payload = await payloadWithBooks(2, 100_000);
    const output = await createBackupArchive(payload);
    const blob = await new Response(output).blob();
    class RangeOnlyBlob extends Blob {
      override async arrayBuffer(): Promise<ArrayBuffer> { throw new Error('Do not buffer the whole archive'); }
      override async text(): Promise<string> { throw new Error('Do not decode the whole archive'); }
    }
    const preview = await openBackupArchive(new RangeOnlyBlob([blob]));
    expect(preview.manifest.payload.study?.pdfs).toEqual({});
    expect(preview.pdfs.size).toBe(2);
    expect(preview.manifest.payload.study?.units).toEqual(payload.study?.units);
    await preview.close();

    const staged = await stageBackupArchive(blob.stream());
    try {
      const restored = await prepareStudyRestore(staged.payload.study!, staged.sources);
      for (const row of restored.resources) {
        expect(row.fileName).not.toBe(payload.study!.resources.find((resource) => resource.id === row.id)!.fileName);
        const source = payload.study!.resources.find((resource) => resource.id === row.id)!;
        expect(await readFile(studyFilePath(row.fileName!))).toEqual(await readFile(studyFilePath(source.fileName!)));
      }
    } finally { await staged.close(); }
  });

  it('streams more than the old 500 MB limit with bounded chunks and no base64 PDFs', async () => {
    // Sparse source files consume only a few disk blocks. Drain the ZIP instead
    // of materializing a half-gigabyte fixture in memory or writing it to disk.
    const payload = await payloadWithBooks(6, 90_000_000);
    const stream = await createBackupArchive(payload);
    const reader = stream.getReader();
    let bytes = 0, largestChunk = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      largestChunk = Math.max(largestChunk, chunk.value.byteLength);
    }
    expect(bytes).toBeGreaterThan(MAX_JSON_BACKUP_BYTES);
    expect(largestChunk).toBeLessThan(1_000_000);
    expect(payload.study?.pdfs).toEqual({});
  }, 30_000);

  it('rejects missing PDFs, unexpected paths, and entries without matching material metadata', async () => {
    const payload = await payloadWithBooks();
    await expect(openBackupArchive(await archiveBlob(payload, []))).rejects.toThrow('missing');
    await expect(openBackupArchive(await archiveBlob(payload, [['../source.pdf', pdf]]))).rejects.toThrow(/unexpected file path|Unsafe filename/);
    const extra = archivePdfPath(randomUUID());
    await expect(openBackupArchive(await archiveBlob(payload, [[archivePdfPath(payload.study!.resources[0].id), pdf], [extra, pdf]]))).rejects.toThrow('without matching');
  });

  it('checks CRC32 before restore and removes failed staging files without touching existing PDFs', async () => {
    const payload = await payloadWithBooks();
    const originalName = payload.study!.resources[0].fileName!;
    const bytes = Buffer.from(await (await archiveBlob(payload)).arrayBuffer());
    const start = bytes.indexOf(pdf);
    expect(start).toBeGreaterThan(0);
    bytes[start + 12] ^= 1; // Preserve signature/length while invalidating CRC32.
    const staged = await stageBackupArchive(new Blob([bytes]).stream());
    try { await expect(prepareStudyRestore(staged.payload.study!, staged.sources)).rejects.toThrow(); }
    finally { await staged.close(); }
    expect(await readdir(directory)).toEqual([originalName]);
    expect(await readFile(studyFilePath(originalName))).toEqual(pdf);
  });

  it('rejects missing source files before starting an export and keeps legacy JSON validation', async () => {
    const payload = await payloadWithBooks();
    const row = payload.study!.resources[0];
    await rm(studyFilePath(row.fileName!));
    await expect(createBackupArchive(payload)).rejects.toThrow('Missing or changed PDF');
    const legacy = { ...payload, study: { ...payload.study!, pdfs: { [row.id]: pdf.toString('base64') } } };
    expect(validateExport(legacy).ok).toBe(true);
    expect(validateExport(payload).ok).toBe(false);
  });
});
