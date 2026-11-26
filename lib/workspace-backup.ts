import { isSupportedRecordingMime, MAX_RECORDING_SECONDS, MAX_VIDEO_BYTES } from './recording';
import { MAX_BEHAVIORAL_AUDIO_BYTES } from './behavioral/catalog';
import type { ExportPayload } from './backup';
import { restoreWorkspace } from '../desktop/workspace-state.mjs';

export interface BackupRecording { target: 'coding' | 'behavioral'; attempt: number | string; mimeType: string; durationSeconds: number; byteSize: number }
export interface WorkingCode { problemSlug: string; code: string; updatedAt: string }
export interface BrowserBookmarks { bookmarks: { id: string; title: string; url: string; folder: string }[] }
export interface WorkspaceBackup { recordings: Record<string, BackupRecording>; workingCode: WorkingCode[]; desktop?: ReturnType<typeof restoreWorkspace> | null; browser?: BrowserBookmarks }
export function validateBrowserBookmarks(value: unknown): BrowserBookmarks {
  const input = value as BrowserBookmarks;
  if (!Array.isArray(input?.bookmarks) || input.bookmarks.length > 500 || JSON.stringify(input.bookmarks).length > 1_000_000) throw new Error('Invalid bookmarks in backup.');
  const ids = new Set<string>();
  return { bookmarks: input.bookmarks.map(item => {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 80 || ids.has(item.id) ||
      typeof item.title !== 'string' || !item.title.trim() || item.title.length > 200 ||
      typeof item.folder !== 'string' || item.folder.length > 80 || typeof item.url !== 'string') throw new Error('Invalid bookmark in backup.');
    const url = new URL(item.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid bookmark address in backup.');
    ids.add(item.id);
    return { id: item.id, title: item.title, folder: item.folder, url: url.href };
  }) };
}
export const archiveRecordingPath = (id: string) => `recordings/${id}.bin`;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function validateWorkspaceBackup(value: unknown, payload: ExportPayload): WorkspaceBackup {
  if (!value || typeof value !== 'object') throw new Error('Invalid workspace backup inventory.');
  const input = value as WorkspaceBackup;
  if (!input.recordings || typeof input.recordings !== 'object' || Array.isArray(input.recordings) || !Array.isArray(input.workingCode) || input.workingCode.length > 10000) throw new Error('Invalid workspace backup inventory.');
  const targets = new Set<string>();
  for (const [id, row] of Object.entries(input.recordings)) {
    if (!uuid.test(id) || !row || !['coding', 'behavioral'].includes(row.target) || typeof row.mimeType !== 'string' || row.mimeType.length > 100 || !isSupportedRecordingMime(row.mimeType) || !Number.isInteger(row.byteSize) || row.byteSize < 1 || row.byteSize > MAX_VIDEO_BYTES || !Number.isInteger(row.durationSeconds) || row.durationSeconds < 1 || row.durationSeconds > MAX_RECORDING_SECONDS) throw new Error('Invalid recording inventory in backup.');
    if (row.target === 'coding') {
      if (!Number.isInteger(row.attempt) || typeof row.attempt !== 'number' || row.attempt < 0 || !payload.attempts[row.attempt] || payload.attempts[row.attempt].audio) throw new Error('Recording references an invalid or duplicate coding attempt.');
    } else {
      const attempt = payload.behavioral?.attempts.find((item) => item.id === row.attempt);
      if (!attempt || row.mimeType !== attempt.mimeType || row.durationSeconds !== attempt.durationSeconds || row.byteSize !== attempt.byteSize || row.byteSize > MAX_BEHAVIORAL_AUDIO_BYTES) throw new Error('Recording references an invalid behavioral attempt.');
    }
    const target = `${row.target}:${row.attempt}`;
    if (targets.has(target)) throw new Error('Backup contains duplicate recording targets.');
    targets.add(target);
  }
  const slugs = new Set<string>();
  for (const row of input.workingCode) {
    if (!row || typeof row.problemSlug !== 'string' || !/^[a-z0-9-]{1,200}$/.test(row.problemSlug) || slugs.has(row.problemSlug) || typeof row.code !== 'string' || row.code.length > 1_000_000 || typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt))) throw new Error('Invalid working code in workspace backup.');
    slugs.add(row.problemSlug);
  }
  if (input.desktop !== undefined && input.desktop !== null && (typeof input.desktop !== 'object' || Array.isArray(input.desktop))) throw new Error('Invalid desktop preferences in backup.');
  return { recordings: input.recordings, workingCode: input.workingCode, desktop: input.desktop ? restoreWorkspace(input.desktop) : null,
    ...(input.browser !== undefined ? { browser: validateBrowserBookmarks(input.browser) } : {}) };
}
