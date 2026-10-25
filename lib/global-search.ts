import type { DocumentKind } from './knowledge';
export interface GlobalSearchResult { id: string; title: string; kind: DocumentKind; href: string; folder: string; tags: string[]; snippet: string }
export const SEARCH_KIND_LABELS: Record<DocumentKind, string> = { note: 'Note', journal: 'Journal', study: 'Study', problem: 'Problem', solution: 'Solution' };
export function searchLocation(result: GlobalSearchResult): string {
  if (result.kind === 'note') return result.folder || 'Unfiled notes';
  if (result.kind === 'study') return 'Study library';
  if (result.kind === 'journal') return 'Journal entries';
  return result.kind === 'solution' ? 'Practice · your solution' : 'Practice';
}
