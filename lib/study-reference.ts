import type { GlobalSearchResult } from './global-search';
import type { JournalBlock } from './journal';
import { blockSearchText } from './knowledge';
import type { ProblemCard } from './queries';

export const STUDY_REFERENCE_EVENT = 'leetanki:preview-study-notes';
export type StudyReferenceTarget = Pick<GlobalSearchResult, 'id' | 'title' | 'href'> & { query: string };
export type StudyReferenceDocument = { title: string; href: string; topicHref: string; blocks: JournalBlock[]; cards: ProblemCard[] };

/** Device storage and search events carry only a document identity and its search context. */
export function readStudyReference(value: unknown): StudyReferenceTarget | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<StudyReferenceTarget>;
  if (typeof item.id !== 'string' || !/^study:[\w-]{1,80}$/.test(item.id) || typeof item.title !== 'string' || item.title.length > 500 || typeof item.query !== 'string' || item.query.length > 2000 || typeof item.href !== 'string' || item.href.length > 2000) return null;
  try {
    const url = new URL(item.href, 'http://reference.local');
    if (!item.href.startsWith('/study/') || url.origin !== 'http://reference.local' || !/^\/study\/[\w-]+$/.test(url.pathname) || url.searchParams.get('unit') !== item.id.slice(6)) return null;
  } catch { return null; }
  return { id: item.id, title: item.title, href: item.href, query: item.query };
}

export function studyReferenceMatch(target: StudyReferenceTarget, blocks: JournalBlock[]): string | undefined {
  const focus = new URL(target.href, 'http://reference.local').searchParams.get('focus');
  const focused = focus?.startsWith('block:') ? focus.slice(6) : undefined;
  if (focused && blocks.some(block => block.id === focused)) return focused;
  const query = target.query.trim().toLocaleLowerCase();
  return query ? blocks.find(block => blockSearchText([block]).toLocaleLowerCase().includes(query))?.id : undefined;
}
