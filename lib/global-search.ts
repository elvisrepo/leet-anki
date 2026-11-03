export const SEARCH_KIND_LABELS = { note: 'Note', 'problem-note': 'Problem notes', journal: 'Journal', study: 'Study notes', problem: 'Problem', solution: 'Solution', topic: 'Study topic', material: 'Material', highlight: 'Highlight', card: 'Recall card', mistake: 'Mistake', code: 'Working code' } as const;
export type GlobalSearchKind = keyof typeof SEARCH_KIND_LABELS;
export interface GlobalSearchResult { id: string; title: string; kind: GlobalSearchKind; href: string; folder: string; tags: string[]; snippet: string; location?: string; updatedAt?: string }
export function isSearchKind(value: string): value is GlobalSearchKind { return Object.hasOwn(SEARCH_KIND_LABELS, value); }
export function searchFocus(href: string, kind: 'block' | 'card' | 'mistake' | 'code', id: string) {
  const url = new URL(href, 'http://localhost'); url.searchParams.set('focus', `${kind}:${id}`);
  return `${url.pathname}${url.search}${url.hash}`;
}
export function searchLocation(result: GlobalSearchResult): string {
  if (result.location) return result.location;
  if (result.kind === 'note') return result.folder || 'Unfiled notes';
  if (result.kind === 'study') return 'Study notes';
  if (result.kind === 'journal') return 'Journal entries';
  return result.kind === 'solution' ? 'Practice · your solution' : 'Practice';
}
