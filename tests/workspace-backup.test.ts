import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackupArchive, stageBackupArchive } from '../lib/backup-archive-storage';
import { openBackupArchive } from '../lib/backup-archive';
import { validateWorkspaceBackup, type WorkspaceBackup } from '../lib/workspace-backup';
import { prepareRecordingRestore } from '../lib/recording-backup-storage';
import { newRecordingFileName, recordingFilePath } from '../lib/recording-storage';
import { restoreWorkspace } from '../desktop/workspace-state.mjs';
import { workspaceStore } from '../desktop/workspace-store.mjs';
import type { ExportPayload } from '../lib/backup';
vi.mock('../lib/db/client', () => ({ db: {} }));
let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'workspace-archive-')); vi.stubEnv('ATTEMPT_RECORDING_DIR', directory); });
afterEach(async () => { vi.unstubAllEnvs(); await rm(directory, { recursive: true, force: true }); });
const media = Buffer.from('workspace-video-fixture-with-audio');
const payload: ExportPayload = { version: 1, exportedAt: '2026-10-29T00:00:00Z', settings: { timezone: 'UTC', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' }, progress: [], attempts: [{ problemSlug: 'two-sum', attemptedAt: '2026-10-29T00:00:00Z', studyDate: '2026-10-29', outcome: 'independent', durationSeconds: 30, notes: null }] };
async function fixture() {
  const id = randomUUID(), name = newRecordingFileName('video/webm');
  const path = recordingFilePath(name)!; await writeFile(path, media);
  const workspace: WorkspaceBackup = { recordings: { [id]: { target: 'coding', attempt: 0, mimeType: 'video/webm', durationSeconds: 30, byteSize: media.length } }, workingCode: [{ problemSlug: 'two-sum', code: 'print(42)', updatedAt: payload.exportedAt }], desktop: restoreWorkspace({ appPath: '/notes', tabs: ['https://example.com'], pinnedTabs: [true], ratio: 0.6 }) };
  const blob = await new Response(await createBackupArchive(payload, { workspace, recordingFiles: [{ id, path, size: media.length }] })).blob();
  return { blob, workspace, name };
}
describe('complete workspace archives', () => {
  it('previews file inventory and streams original recordings into new safe names', async () => {
    const { blob, workspace, name } = await fixture();
    const opened = await openBackupArchive(blob);
    expect(opened.manifest.version).toBe(2); expect(opened.recordings.size).toBe(1);
    expect(opened.manifest.workspace).toEqual(workspace); await opened.close();
    const staged = await stageBackupArchive(blob.stream());
    try {
      const restored = await prepareRecordingRestore(staged.recordings);
      const copy = restored.coding.get(0)!;
      expect(copy.fileName).not.toBe(name); expect(copy.mimeType).toBe('video/webm');
      expect(await readFile(recordingFilePath(copy.fileName)!)).toEqual(media);
    } finally { await staged.close(); }
  });
  it('rejects corrupt recordings and removes newly staged files while retaining originals', async () => {
    const { blob, name } = await fixture();
    const bytes = Buffer.from(await blob.arrayBuffer()), offset = bytes.indexOf(media);
    expect(offset).toBeGreaterThan(0); bytes[offset + 5] ^= 1;
    const staged = await stageBackupArchive(new Blob([bytes]).stream());
    try { await expect(prepareRecordingRestore(staged.recordings)).rejects.toThrow(); }
    finally { await staged.close(); }
    expect(await readdir(directory)).toEqual([name]); expect(await readFile(recordingFilePath(name)!)).toEqual(media);
  });
  it('rejects invalid links, duplicate targets, path-shaped ids and invalid working code', async () => {
    const { workspace } = await fixture();
    const row = Object.values(workspace.recordings)[0];
    expect(() => validateWorkspaceBackup({ ...workspace, recordings: { '../escape': row } }, payload)).toThrow();
    expect(() => validateWorkspaceBackup({ ...workspace, recordings: { [randomUUID()]: { ...row, attempt: 99 } } }, payload)).toThrow();
    expect(() => validateWorkspaceBackup({ ...workspace, recordings: { [randomUUID()]: row, [randomUUID()]: row } }, payload)).toThrow('duplicate');
    expect(() => validateWorkspaceBackup({ ...workspace, workingCode: [...workspace.workingCode, ...workspace.workingCode] }, payload)).toThrow();
  });
  it('applies pending desktop layout on next launch even after the old window saved its state', async () => {
    const file = join(directory, 'workspace.json'), store = workspaceStore(file);
    await store.save({ appPath: '/cards' });
    const restored = restoreWorkspace({ appPath: '/notes', tabs: ['https://example.com'], ratio: 0.61 });
    await writeFile(`${file}.restore`, JSON.stringify(restored), { mode: 0o600 });
    await store.save({ appPath: '/study' });
    expect(await store.read()).toEqual(restored);
    expect(await store.read()).toEqual(restored);
    expect(await readdir(directory)).not.toContain('workspace.json.restore');
  });
});
