import type { JournalBlock } from './journal';
export const MAX_PDF_BYTES = 100_000_000;
export type StudyKind = 'topic' | 'pdf' | 'youtube' | 'external' | 'google_docs' | 'google_sheets';
export type StudyMaterialKind = Exclude<StudyKind, 'topic'>;
export const STUDY_KIND_LABELS: Record<StudyKind, string> = { topic: 'Study topic', pdf: 'PDF book', youtube: 'YouTube', external: 'Web link', google_docs: 'Google Docs', google_sheets: 'Google Sheets' };
export interface StudyResource { id: string; title: string; topic: string; kind: StudyKind; sourceUrl: string | null; fileName: string | null; byteSize: number; pageCount: number | null; outlineImported: boolean; lastUnitId: string | null; createdAt: string; deletedAt?: string | null }
export interface StudyResource { topicId?: string | null; description?: string; sortOrder?: number; completed?: boolean }
export function studyTopicId(resource: StudyResource) {
  return resource.kind === 'topic' ? resource.id : resource.topicId ?? null;
}
export interface StudyUnit { id: string; resourceId: string; parentId: string | null; title: string; sortOrder: number; pageStart: number | null; pageEnd: number | null; sourceUrl: string | null; lastPage: number; lastSeconds: number; lastVideoId: string | null; completed: boolean; blocks: JournalBlock[]; tags: string[]; updatedAt: string; version?: string; deletedAt?: string | null; noteRevision?: number }
export type StudyUnitSummary = Omit<StudyUnit, 'blocks'>;
/** Annotation payload is the reader's portable JSON, associated with the immutable source PDF. */
export interface StudyAnnotation { id: string; resourceId: string; unitId: string; page: number; text: string; comment: string; color: string; kind: 'annotation' | 'bookmark'; data: Record<string, unknown>; createdAt: string }
export interface StudyBackup { resources: StudyResource[]; units: StudyUnit[]; annotations: StudyAnnotation[]; pdfs: Record<string, string> }
export function safeSourceUrl(value: string): string | null {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
export function youtubeId(value: string): string | null {
  try { const url = new URL(value); const host = url.hostname.replace(/^www\./, ''); const id = host === 'youtu.be' ? url.pathname.split('/')[1] : ['youtube.com', 'm.youtube.com'].includes(host) ? url.searchParams.get('v') ?? (/^\/(embed|shorts)\//.test(url.pathname) ? url.pathname.split('/')[2] : null) : null; return id && /^[\w-]{11}$/.test(id) ? id : null; } catch { return null; }
}
export function youtubePlaylistId(value: string): string | null {
  try { const url = new URL(value); return (/(^|\.)youtube\.com$/.test(url.hostname) || url.hostname === 'youtu.be') && /^[\w-]{10,100}$/.test(url.searchParams.get('list') ?? '') ? url.searchParams.get('list') : null; } catch { return null; }
}
export function studyHref(resourceId: string, unitId: string, anchor: { page?: number; seconds?: number; annotation?: string } = {}): string {
  const params = new URLSearchParams({ unit: unitId });
  if (anchor.page) params.set('page', String(anchor.page));
  if (anchor.seconds !== undefined) params.set('t', String(Math.floor(anchor.seconds)));
  if (anchor.annotation) params.set('highlight', anchor.annotation);
  return `/study/${resourceId}?${params}`;
}
export function orderedStudyUnits<T extends { id: string; parentId: string | null; sortOrder: number }>(units: T[]): { unit: T; depth: number }[] {
  const children = new Map<string | null, T[]>();
  const ids = new Set(units.map((unit) => unit.id));
  for (const unit of units) { const parent = ids.has(unit.parentId ?? '') ? unit.parentId : null; children.set(parent, [...(children.get(parent) ?? []), unit]); }
  const result: { unit: T; depth: number }[] = [], seen = new Set<string>();
  const visit = (parent: string | null, depth: number) => { if (depth > 32) return; for (const unit of (children.get(parent) ?? []).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))) { if (seen.has(unit.id)) continue; seen.add(unit.id); result.push({ unit, depth }); visit(unit.id, depth + 1); } };
  visit(null, 0); return result;
}

export function validStudyAnnotationData(data: Record<string, unknown>, id: string, page: number): boolean {
  const value = data.annotation;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const annotation = value as Record<string, unknown>;
  if (data.embeddedId !== undefined && (typeof data.embeddedId !== 'string' || !data.embeddedId.length || data.embeddedId.length > 200)) return false;
  if (data.deleted !== undefined && (data.deleted !== true || typeof data.embeddedId !== 'string')) return false;
  if (annotation.id !== (data.embeddedId ?? id) || annotation.pageIndex !== page - 1 || !Number.isSafeInteger(annotation.type)) return false;
  const rect = annotation.rect as { origin?: { x?: unknown; y?: unknown }; size?: { width?: unknown; height?: unknown } } | undefined;
  return !!rect && [rect.origin?.x, rect.origin?.y, rect.size?.width, rect.size?.height].every((value) => typeof value === 'number' && Number.isFinite(value));
}
