export const PROBLEM_LISTS = [
  { slug: 'neetcode-150', name: 'NeetCode 150' },
  { slug: 'blind-75', name: 'Blind 75' },
] as const;

export type ProblemListSlug = (typeof PROBLEM_LISTS)[number]['slug'];
export type ProblemListFilter = ProblemListSlug | 'all';
export const DEFAULT_PROBLEM_LIST: ProblemListSlug = 'neetcode-150';
export const LIST_COOKIE = 'leet-anki-list';

export function resolveProblemList(
  value: string | string[] | undefined,
  remembered?: string,
  allowAll = false,
): ProblemListFilter {
  const candidate = (Array.isArray(value) ? value[0] : value) ?? remembered;
  if (allowAll && candidate === 'all') return 'all';
  return PROBLEM_LISTS.find((list) => list.slug === candidate)?.slug ?? DEFAULT_PROBLEM_LIST;
}
