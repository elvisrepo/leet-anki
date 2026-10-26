import { createHash } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { readDrawingScene } from '../excalidraw-scene';
import { INSIGHTS_VERSION, snapshotSchema, type InsightSnapshot } from './contracts';
import { THOROUGH_RUBRIC_VERSION as REVIEW_RUBRIC_VERSION } from './rubric';

export const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
export type SavedSource = { title: string; slug: string; statement: string | null; code: string | null; scene: unknown; durationSeconds: number | null };
export function buildInsightSource(source: SavedSource): { input: InsightSnapshot; scene: unknown; hasSketch: boolean; missingImages: boolean } {
  if (!source.code?.trim()) throw new Error('This attempt has no saved code. Log an attempt with code first.');
  const scene = readDrawingScene(source.scene);
  const elements = scene.elements.filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && !(e as Record<string, unknown>).isDeleted));
  const missingImages = elements.some((e) => e.type === 'image' && (typeof e.fileId !== 'string' || !scene.files[e.fileId]?.dataURL));
  const labels = elements.filter((e) => e.type === 'text' && typeof e.text === 'string').map((e) => ({ id: String(e.id), text: String(e.text) }));
  const statement = sanitizeHtml((source.statement || '').replace(/<\/(?:p|pre|li|div|h[1-6]|tr)>|<br\s*\/?>/gi, '\n'), { allowedTags: [], allowedAttributes: {} }).trim();
  const warnings: string[] = [];
  if (!statement) warnings.push('No cached problem statement; correctness assessment is limited.');
  if (!elements.length) warnings.push('No saved sketch. This is a code-only review.');
  if (missingImages) warnings.push('The saved sketch has missing image bytes.');
  if (source.durationSeconds === null) warnings.push('No elapsed time was saved.');
  for (const [name, text, max] of [['Code', source.code, 100_000], ['Statement', statement, 100_000], ['Sketch text', JSON.stringify(labels), 50_000]] as const) {
    if (Buffer.byteLength(text) > max) throw new Error(`${name} is too large for a review. No content was sent.`);
  }
  const sourceHash = hash(JSON.stringify({ ...source, statement, scene }));
  const input = snapshotSchema.parse({ version: INSIGHTS_VERSION, rubricVersion: REVIEW_RUBRIC_VERSION, title: source.title, problemSlug: source.slug, statement, code: source.code, language: 'python', durationSeconds: source.durationSeconds, elementIds: elements.map((e) => String(e.id)), labels, warnings, sourceHash, imageHashes: [], testEvidence: 'No saved execution evidence. Tests were not run by this review.' });
  return { input, scene, hasSketch: elements.length > 0, missingImages };
}
