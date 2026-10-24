import { openAsBlob, createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { TextReader, ZipWriter, type FileEntry } from '@zip.js/zip.js';
import { archivePdfPath, makeBackupManifest, openBackupArchive } from './backup-archive';
import { MAX_ARCHIVE_BYTES, MAX_ARCHIVE_ENTRIES, MAX_JSON_BACKUP_BYTES } from './backup-limits';
import { openStudyPdf } from './study-storage';
import { MAX_PDF_BYTES } from './study';
import type { ExportPayload } from './backup';
import type { StudyPdfSources, StudyPdfStream } from './study-backup-storage';

/** Preflight the complete export before returning download headers. */
export async function createBackupArchive(payload: ExportPayload): Promise<ReadableStream<Uint8Array>> {
  const manifest = makeBackupManifest(payload);
  const raw = JSON.stringify(manifest);
  const metadataBytes = Buffer.byteLength(raw);
  if (metadataBytes > MAX_JSON_BACKUP_BYTES) throw new Error('Backup metadata exceeds the 500 MB limit.');
  const files: { id: string; path: string; size: number }[] = [];
  for (const resource of payload.study?.resources ?? []) {
    if (resource.kind !== 'pdf') continue;
    const file = resource.fileName ? await openStudyPdf(resource.fileName) : null;
    if (!file || file.size !== resource.byteSize || file.size > MAX_PDF_BYTES) throw new Error(`Missing or changed PDF: ${resource.title}`);
    files.push({ id: resource.id, ...file });
  }
  // Stored ZIP entries add small headers and a central directory. Reserve more
  // than that overhead so an exported archive always fits the import limit.
  const estimatedBytes = metadataBytes + files.reduce((sum, file) => sum + file.size, 0) + 1_048_576 + (files.length + 1) * 1024;
  if (files.length + 1 > MAX_ARCHIVE_ENTRIES || estimatedBytes > MAX_ARCHIVE_BYTES) throw new Error('Backup exceeds the 10 GB archive limit.');
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const zip = new ZipWriter(new WritableStream<Uint8Array>({
    write: (chunk) => writer.write(chunk), close: () => writer.close(), abort: (reason) => writer.abort(reason),
  }), { level: 0, useWebWorkers: false });
  // The response reader drives this producer through stream backpressure.
  void (async () => {
    await zip.add('manifest.json', new TextReader(raw));
    for (const file of files) {
      const input = createReadStream(file.path);
      let size = 0;
      const checked = input.pipe(new Transform({ transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > file.size ? new Error('PDF changed during backup') : null, chunk);
      }, flush(callback) { callback(size === file.size ? null : new Error('PDF changed during backup')); } }));
      input.on('error', (error) => checked.destroy(error));
      try { await zip.add(archivePdfPath(file.id), Readable.toWeb(checked) as ReadableStream<Uint8Array>, { uncompressedSize: file.size }); }
      finally { input.destroy(); checked.destroy(); }
    }
    await zip.close();
  })().catch(async (error) => { await writer.abort(error).catch(() => {}); });
  return stream.readable;
}

function pdfSource(entry: FileEntry): StudyPdfStream {
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const done = entry.getData(new WritableStream<Uint8Array>({
    write: (chunk) => writer.write(chunk), close: () => writer.close(), abort: (reason) => writer.abort(reason),
  }), { checkSignature: true, useWebWorkers: false }).then(() => undefined).catch(async (error) => {
    await writer.abort(error).catch(() => {});
    throw error;
  });
  // The restore stage awaits done after draining the stream, including CRC32.
  void done.catch(() => {});
  return { stream: stream.readable, done };
}

/** Spool uploads to disk, then seek through the ZIP without buffering PDFs. */
export async function stageBackupArchive(body: ReadableStream<Uint8Array>) {
  const directory = await mkdtemp(join(tmpdir(), 'leet-backup-'));
  const path = join(directory, 'upload.zip');
  const cleanup = () => rm(directory, { recursive: true, force: true });
  try {
    let bytes = 0;
    await pipeline(Readable.fromWeb(body as import('node:stream/web').ReadableStream<Uint8Array>), new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        callback(bytes > MAX_ARCHIVE_BYTES ? new Error('Backup exceeds the 10 GB archive limit.') : null, chunk);
      },
    }), createWriteStream(path, { flags: 'wx' }));
    const archive = await openBackupArchive(await openAsBlob(path));
    const sources: StudyPdfSources = new Map([...archive.pdfs].map(([id, entry]) => [id, () => pdfSource(entry)]));
    return { payload: archive.manifest.payload, sources, close: async () => { try { await archive.close(); } finally { await cleanup(); } } };
  } catch (error) { await cleanup(); throw error; }
}
