/** Small lookup kept separate from the lazily loaded article text. */
export const CHEATSHEET_LABELS = {
  array: 'Array', string: 'String', 'hash-table': 'Hash table', recursion: 'Recursion',
  'sorting-searching': 'Sorting and searching', matrix: 'Matrix', 'linked-list': 'Linked list',
  queue: 'Queue', stack: 'Stack', interval: 'Interval', tree: 'Tree', graph: 'Graph', heap: 'Heap',
  trie: 'Trie', 'dynamic-programming': 'Dynamic programming', binary: 'Binary', math: 'Math', geometry: 'Geometry',
} as const;
export type CheatsheetId = keyof typeof CHEATSHEET_LABELS;
export interface CheatsheetTarget { guideId: CheatsheetId; section?: string }
const guide = (guideId: CheatsheetId, section?: string): CheatsheetTarget => ({ guideId, ...(section ? { section } : {}) });
const mappings: Record<string, CheatsheetTarget[]> = {
  'arrays-hashing': [guide('array'), guide('hash-table')],
  array: [guide('array')], string: [guide('string')], 'hash-map': [guide('hash-table')], 'hash-set': [guide('hash-table')], 'hash-table': [guide('hash-table')],
  'two-pointers': [guide('array', 'two-pointers'), guide('string')], pointers: [guide('array', 'two-pointers')],
  'sliding-window': [guide('array', 'sliding-window'), guide('string')],
  'prefix-suffix': [guide('array', 'precomputation')],
  stack: [guide('stack')], 'monotonic-stack': [guide('stack')], queue: [guide('queue')], 'monotonic-deque': [guide('queue')],
  'binary-search': [guide('sorting-searching')], sorting: [guide('sorting-searching')], 'bucket-sort': [guide('sorting-searching')], quickselect: [guide('sorting-searching')], merge: [guide('sorting-searching')],
  'linked-list': [guide('linked-list')], 'doubly-linked-list': [guide('linked-list')], 'fast-slow-pointers': [guide('linked-list')],
  trees: [guide('tree')], tree: [guide('tree')], bst: [guide('tree')], 'in-order': [guide('tree')],
  'heap-priority-queue': [guide('heap'), guide('queue')], heap: [guide('heap')],
  backtracking: [guide('recursion')], recursion: [guide('recursion')], 'divide-conquer': [guide('recursion')],
  tries: [guide('trie')], trie: [guide('trie')], graphs: [guide('graph')], graph: [guide('graph')], 'advanced-graphs': [guide('graph')],
  dfs: [guide('graph', 'depth-first-search')], bfs: [guide('graph', 'breadth-first-search')], 'topological-sort': [guide('graph', 'topological-sorting')],
  dijkstra: [guide('graph')], 'bellman-ford': [guide('graph')], 'union-find': [guide('graph')], mst: [guide('graph')], 'eulerian-path': [guide('graph')],
  '1-d-dynamic-programming': [guide('dynamic-programming')], '2-d-dynamic-programming': [guide('dynamic-programming')],
  '1d-dynamic-programming': [guide('dynamic-programming')], '2d-dynamic-programming': [guide('dynamic-programming')], dp: [guide('dynamic-programming')], 'subset-sum': [guide('dynamic-programming')],
  intervals: [guide('interval')], interval: [guide('interval')], 'math-geometry': [guide('math'), guide('geometry')],
  math: [guide('math')], combinatorics: [guide('math')], 'binary-exponentiation': [guide('math')], geometry: [guide('geometry')],
  'bit-manipulation': [guide('binary')], binary: [guide('binary')], matrix: [guide('matrix')],
};
export function cheatsheetsForTag(tag: string): CheatsheetTarget[] {
  const key = tag.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return mappings[key] ?? [];
}
export function relatedCheatsheets(topic: string, tags: readonly string[] = []): CheatsheetTarget[] {
  const result = new Map<CheatsheetId, CheatsheetTarget>();
  for (const tag of [topic, ...tags]) for (const target of cheatsheetsForTag(tag)) {
    const existing = result.get(target.guideId);
    if (!existing || (!existing.section && target.section)) result.set(target.guideId, target);
  }
  return [...result.values()];
}
