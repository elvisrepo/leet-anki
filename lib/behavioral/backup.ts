import { notebookAssetIds } from '../notebook-assets';
import { LEVELS, QUESTIONS, LEGACY_QUESTIONS, validFocus, validReview, MAX_BEHAVIORAL_SECONDS, MAX_BEHAVIORAL_AUDIO_BYTES, type SelfReview, type StorySnapshot } from './catalog';
import { validateBlocks } from '../journal';
import { isSupportedAudioMime } from '../recording';
export interface BehavioralBackup {
  stories: { noteId: string; level: string; ready: boolean }[];
  questions: { id: string; title: string; focus: string[]; kind: string; company: string }[];
  links: { noteId: string; questionId: string }[];
  attempts: { id: string; questionId: string; questionTitle: string; questionFocus: string[]; storyId: string | null; storySnapshot: StorySnapshot | null; targetLevel: string; company: string; durationSeconds: number; mimeType: string; byteSize: number; review: SelfReview; createdAt: string }[];
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown, max: number, empty = false): x is string => typeof x === 'string' && x.length <= max && (empty || !!x.trim());
const id = (x: unknown): x is string => text(x, 80) && /^[A-Za-z0-9_-]+$/.test(x);
export function validateBehavioralBackup(value: unknown, notes: unknown, assets: unknown): string[] {
  if (!object(value) || !Array.isArray(value.stories) || !Array.isArray(value.questions) || !Array.isArray(value.links) || !Array.isArray(value.attempts)) return ['behavioral must contain stories, questions, links, and attempts arrays'];
  if (value.stories.length > 10000 || value.questions.length > 10000 || value.links.length > 50000 || value.attempts.length > 10000) return ['behavioral exceeds backup item limits'];
  const errors: string[] = [], noteIds = new Set(Array.isArray(notes) ? notes.filter(object).map((n) => n.id) : []), storyIds = new Set<string>(), questionIds = new Set([...QUESTIONS, ...LEGACY_QUESTIONS].map((q) => q.id)), attemptIds = new Set<string>(), links = new Set<string>();
  for (const row of value.questions) {
    if (!object(row) || !id(row.id) || questionIds.has(row.id) || !text(row.title, 500) || !validFocus(row.focus) || !text(row.company, 120, true) || !['experience','introduction','motivation'].includes(String(row.kind))) { errors.push('behavioral contains an invalid custom question'); continue; }
    questionIds.add(row.id);
  }
  for (const row of value.stories) {
    if (!object(row) || !id(row.noteId) || !noteIds.has(row.noteId) || storyIds.has(row.noteId) || !LEVELS.includes(row.level as typeof LEVELS[number]) || typeof row.ready !== 'boolean') { errors.push('behavioral contains an invalid story or missing note'); continue; }
    storyIds.add(row.noteId);
  }
  for (const row of value.links) {
    if (!object(row) || typeof row.noteId !== 'string' || !storyIds.has(row.noteId) || typeof row.questionId !== 'string' || !questionIds.has(row.questionId) || links.has(`${row.noteId}:${row.questionId}`)) { errors.push('behavioral contains an invalid story/question link'); continue; }
    links.add(`${row.noteId}:${row.questionId}`);
  }
  for (const row of value.attempts) {
    if (!object(row) || !id(row.id) || attemptIds.has(row.id) || !id(row.questionId) || !text(row.questionTitle, 500) || !validFocus(row.questionFocus) || !LEVELS.includes(row.targetLevel as typeof LEVELS[number]) || !text(row.company, 120, true) || !Number.isInteger(row.durationSeconds) || Number(row.durationSeconds) < 1 || Number(row.durationSeconds) > MAX_BEHAVIORAL_SECONDS || !text(row.mimeType, 100) || !isSupportedAudioMime(row.mimeType) || !Number.isInteger(row.byteSize) || Number(row.byteSize) < 1 || Number(row.byteSize) > MAX_BEHAVIORAL_AUDIO_BYTES || !text(row.createdAt, 40) || !Number.isFinite(Date.parse(row.createdAt)) || !validReview(row.review) || !(row.storyId === null || id(row.storyId) && noteIds.has(row.storyId))) { errors.push('behavioral contains an invalid practice attempt'); continue; }
    attemptIds.add(row.id);
    if (row.storySnapshot !== null) {
      const s = row.storySnapshot;
      if (!object(s) || !id(s.id) || !text(s.title, 200) || !Array.isArray(s.tags) || s.tags.length > 30 || s.tags.some((t) => !text(t, 50)) || !(s.version === null || typeof s.version === 'string' && /^[a-f0-9]{32}$/.test(s.version))) { errors.push('behavioral contains an invalid story snapshot'); continue; }
      const blocks = validateBlocks(s.blocks);
      if (!blocks.ok) { errors.push('behavioral contains invalid snapshot blocks'); continue; }
      for (const id of notebookAssetIds(blocks.blocks)) if (!object(assets) || !object(assets[String(id)])) errors.push('behavioral snapshot references a missing image asset');
    }
  }
  return errors;
}
