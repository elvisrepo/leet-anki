import { safeSourceUrl, youtubeId, youtubePlaylistId, type StudyMaterialKind } from './study';
import { googleStudySource } from './google-study';
import { studySelection, type StudySelection } from './study-selection.mjs';

export interface StudySource { kind: Exclude<StudyMaterialKind, 'pdf'>; title: string; url: string; selection?: StudySelection }
export function studySource(url: unknown, title: unknown, selected?: unknown): StudySource | null {
  if (typeof url !== 'string' || url.length > 8192) return null;
  const safe = safeSourceUrl(url); if (!safe) return null;
  const google = googleStudySource(safe);
  const selection = studySelection(selected);
  return { url: safe, title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : new URL(safe).hostname,
    kind: google?.kind ?? (youtubeId(safe) || youtubePlaylistId(safe) ? 'youtube' : 'external'), ...(selection ? { selection } : {}) };
}
