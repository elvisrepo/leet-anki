import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';
import { validateExport, type ExportPayload } from './backup';
import { MAX_PDF_BYTES } from './study';
import { MAX_JSON_BACKUP_BYTES, MAX_ARCHIVE_BYTES, MAX_ARCHIVE_ENTRIES } from './backup-limits';
import { archiveRecordingPath, validateWorkspaceBackup, type WorkspaceBackup } from './workspace-backup';
import { MAX_VIDEO_BYTES } from './recording';
export const archivePdfPath = (id: string) => `study/${id}.pdf`;
export interface BackupManifest {
  format: 'leetanki-backup';
  version: 1 | 2;
  payload: ExportPayload;
  pdfSizes: Record<string, number>;
  workspace?: WorkspaceBackup;
}

export function makeBackupManifest(payload: ExportPayload, workspace?: WorkspaceBackup): BackupManifest {
  const pdfSizes = Object.fromEntries((payload.study?.resources ?? []).filter((row) => row.kind === 'pdf').map((row) => [row.id, row.byteSize]));
  const valid = validateExport(payload, { studyPdfSizes: pdfSizes });
  if (!valid.ok) throw new Error(valid.errors.join('; '));
  return { format: 'leetanki-backup', version: workspace ? 2 : 1, payload, pdfSizes, ...(workspace ? { workspace: validateWorkspaceBackup(workspace, payload) } : {}) };
}

function parseManifest(raw: string): BackupManifest {
  const value = JSON.parse(raw) as BackupManifest;
  if (!value || value.format !== 'leetanki-backup' || ![1, 2].includes(value.version) || !value.pdfSizes || typeof value.pdfSizes !== 'object' || Array.isArray(value.pdfSizes)) throw new Error('Unsupported backup archive manifest.');
  if (Object.entries(value.pdfSizes).some(([id, size]) => !/^[a-f0-9-]{36}$/i.test(id) || !Number.isSafeInteger(size) || size <= 0 || size > MAX_PDF_BYTES)) throw new Error('Invalid PDF inventory in backup.');
  if (!value.payload?.study && Object.keys(value.pdfSizes).length) throw new Error('PDF inventory has no study metadata.');
  const valid = validateExport(value.payload, { studyPdfSizes: value.pdfSizes });
  if (!valid.ok) throw new Error(valid.errors.join('; '));
  if (value.version === 2) value.workspace = validateWorkspaceBackup(value.workspace, value.payload);
  else if (value.workspace) throw new Error('Unexpected workspace inventory in legacy archive.');
  return value;
}

/** Range reads from a File/Blob; only manifest JSON is materialized in memory. */
export async function openBackupArchive(blob: Blob) {
  if (blob.size > MAX_ARCHIVE_BYTES) throw new Error('Backup exceeds the 10 GB archive limit.');
  const reader = new ZipReader(new BlobReader(blob), { useWebWorkers: false, checkSignature: true });
  try {
    const entries = new Map<string, FileEntry>();
    let totalBytes = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      if (entry.directory || entry.encrypted || entries.has(entry.filename) || entries.size >= MAX_ARCHIVE_ENTRIES) throw new Error('Backup contains unsupported or duplicate entries.');
      if (entry.filename !== 'manifest.json' && !/^(study\/[a-f0-9-]{36}\.pdf|recordings\/[a-f0-9-]{36}\.bin)$/i.test(entry.filename)) throw new Error('Backup contains an unexpected file path.');
      const limit = entry.filename === 'manifest.json' ? MAX_JSON_BACKUP_BYTES : entry.filename.startsWith('recordings/') ? MAX_VIDEO_BYTES : MAX_PDF_BYTES;
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize <= 0 || entry.uncompressedSize > limit) throw new Error('Backup entry exceeds its supported size.');
      totalBytes += entry.uncompressedSize;
      if (totalBytes > MAX_ARCHIVE_BYTES) throw new Error('Unpacked backup exceeds the 10 GB limit.');
      entries.set(entry.filename, entry);
    }
    const manifestEntry = entries.get('manifest.json');
    if (!manifestEntry) throw new Error('Backup is missing manifest.json.');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const chunks: string[] = [];
    let manifestBytes = 0;
    await manifestEntry.getData(new WritableStream<Uint8Array>({
      write(chunk) {
        manifestBytes += chunk.byteLength;
        if (manifestBytes > MAX_JSON_BACKUP_BYTES) throw new Error('Backup metadata exceeds the 500 MB limit.');
        chunks.push(decoder.decode(chunk, { stream: true }));
      },
    }));
    chunks.push(decoder.decode());
    const manifest = parseManifest(chunks.join(''));
    const pdfs = new Map<string, FileEntry>();
    for (const [id, size] of Object.entries(manifest.pdfSizes)) {
      const entry = entries.get(archivePdfPath(id));
      if (!entry || entry.uncompressedSize !== size) throw new Error('Backup PDF is missing or its size does not match the manifest.');
      pdfs.set(id, entry);
    }
    const recordings = new Map<string, FileEntry>();
    for (const [id, recording] of Object.entries(manifest.workspace?.recordings ?? {})) {
      const entry = entries.get(archiveRecordingPath(id));
      if (!entry || entry.uncompressedSize !== recording.byteSize) throw new Error('Backup recording is missing or its size does not match the inventory.');
      recordings.set(id, entry);
    }
    if (entries.size !== pdfs.size + recordings.size + 1) throw new Error('Backup contains files without matching workspace metadata.');
    return { manifest, pdfs, recordings, close: () => reader.close() };
  } catch (error) { await reader.close(); throw error; }
}
