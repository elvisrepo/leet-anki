import { randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { inArray, eq } from 'drizzle-orm';
import { db } from './db/client';
import { attemptRecordings, behavioralAttempts, problemCode, problems } from './db/schema';
import { getExportPayload } from './queries';
import { openRecordingFile } from './recording-storage';
import { desktopProfile } from '../desktop/profile.mjs';
import { restoreWorkspace } from '../desktop/workspace-state.mjs';
import type { WorkspaceArchiveOptions } from './backup-archive-storage';

export async function prepareWorkspaceBackup() {
  const recordingIndex = new Map<number, number>();
  const payload = await getExportPayload({ includeStudyPdfs: false, recordingIndex });
  const ids = [...recordingIndex.values()];
  const [coding, behavioral, code] = await Promise.all([
    ids.length ? db.select().from(attemptRecordings).where(inArray(attemptRecordings.id, ids)) : [],
    db.select().from(behavioralAttempts),
    db.select({ problemSlug: problems.slug, code: problemCode.code, updatedAt: problemCode.updatedAt }).from(problemCode).innerJoin(problems, eq(problems.id, problemCode.problemId)),
  ]);
  const options: WorkspaceArchiveOptions = { workspace: { recordings: {}, workingCode: code.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })), desktop: null }, recordingFiles: [] };
  async function add(fileName: string | null, metadata: Omit<import('./workspace-backup').BackupRecording, 'byteSize'>, expected: number | null) {
    const file = fileName ? await openRecordingFile(fileName) : null;
    if (!file || file.size !== expected) throw new Error('A saved recording is missing or changed. Resolve it before creating a workspace backup.');
    const id = randomUUID(); options.workspace.recordings[id] = { ...metadata, byteSize: file.size };
    options.recordingFiles.push({ id, ...file });
  }
  for (const [index, id] of recordingIndex) {
    const row = coding.find((item) => item.id === id);
    if (!row) throw new Error('A recording changed during backup. Try again after saving your work.');
    await add(row.fileName, { target: 'coding', attempt: index, mimeType: row.mimeType, durationSeconds: row.durationSeconds }, row.byteSize);
  }
  for (const row of behavioral) if (row.fileName && payload.behavioral?.attempts.some((item) => item.id === row.id)) await add(row.fileName, { target: 'behavioral', attempt: row.id, mimeType: row.mimeType, durationSeconds: row.durationSeconds }, row.byteSize);
  try {
    const text = await readFile(path.join(desktopProfile(), 'workspace.json'), 'utf8');
    if (Buffer.byteLength(text) > 128_000) throw new Error('Desktop preferences exceed their supported size.');
    options.workspace.desktop = restoreWorkspace(JSON.parse(text));
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Desktop preferences could not be read. Open and close the desktop app, then try again.'); }
  return { payload, options };
}
/** Pending layout applies on next native launch; the running window cannot overwrite it. */
export async function stageDesktopPreferences(value: NonNullable<WorkspaceArchiveOptions['workspace']['desktop']>) {
  const directory = desktopProfile(); await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, 'workspace.json.restore');
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(restoreWorkspace(value)), { mode: 0o600 });
  await rename(temporary, file);
}
