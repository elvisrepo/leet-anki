import { newRecordingFileName, saveRecordingStream, deleteRecordingFiles } from './recording-storage';
import type { StudyPdfStream } from './study-backup-storage';
import type { BackupRecording } from './workspace-backup';
export type RecordingSources = Map<string, { metadata: BackupRecording; open: () => StudyPdfStream }>;
export interface RestoredRecording extends BackupRecording { fileName: string }
export async function prepareRecordingRestore(sources?: RecordingSources) {
  const files: string[] = [], coding = new Map<number, RestoredRecording>(), behavioral = new Map<string, RestoredRecording>();
  try {
    for (const source of sources?.values() ?? []) {
      const input = source.open(), row = source.metadata;
      const fileName = newRecordingFileName(row.mimeType);
      const bytes = await saveRecordingStream(input.stream, fileName, row.byteSize);
      files.push(fileName);
      await input.done;
      if (bytes !== row.byteSize) throw new Error('Restored recording size does not match the inventory.');
      const stored = { ...row, fileName };
      if (row.target === 'coding') coding.set(row.attempt as number, stored);
      else behavioral.set(row.attempt as string, stored);
    }
    return { files, coding, behavioral };
  } catch (error) { await deleteRecordingFiles(files); throw error; }
}
