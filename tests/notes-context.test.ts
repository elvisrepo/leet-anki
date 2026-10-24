import { describe, expect, it } from 'vitest';
import { noteOutline, relatedDocuments } from '../lib/notes-context';
import { knowledgeEdges } from '../lib/knowledge-graph';
import type { KnowledgeDocument } from '../lib/knowledge';
const doc = (id: string, tags: string[], outgoing: string[] = []): KnowledgeDocument => ({ id, title: id, tags, outgoing, kind: 'note', href: `/notes/${id}`, folder: '', searchText: '', updatedAt: '', unresolved: [] });

describe('live note outline', () => {
  it('extracts heading text and hierarchy across blocks without treating code as headings', () => {
    const result = noteOutline([
      { id: 'intro', type: 'text', text: '# **Hash maps** and `sets`\n\n## [Examples](/notes/examples)\n\n```python\n# not a heading\n```\n\nSubsection\n---' },
      { id: 'code', type: 'code', language: 'python', code: '# not a heading either' },
      { id: 'last', type: 'text', text: '### Summary' },
    ]);
    expect(result.map(({ blockId, level, text, index }) => ({ blockId, level, text, index }))).toEqual([
      { blockId: 'intro', level: 1, text: 'Hash maps and sets', index: 0 },
      { blockId: 'intro', level: 2, text: 'Examples', index: 1 },
      { blockId: 'intro', level: 2, text: 'Subsection', index: 2 },
      { blockId: 'last', level: 3, text: 'Summary', index: 0 },
    ]);
    expect(new Set(result.map((item) => item.id)).size).toBe(4);
    expect(noteOutline([])).toEqual([]);
  });
});

describe('related suggestions', () => {
  it('ranks shared patterns and excludes the current note and both directions of direct links', () => {
    const current = doc('current', ['#Hash-Map', 'interview'], ['already-linked']);
    const documents = [current, doc('already-linked', ['hash-map']), doc('backlink', ['hash-map'], ['current']), doc('one-tag', ['HASH-MAP']), doc('two-tags', ['hash-map', 'interview']), doc('unrelated', ['graphs'])];
    const edgesBefore = knowledgeEdges(documents);
    expect(relatedDocuments(current, documents).map((item) => [item.document.id, item.sharedTags])).toEqual([
      ['two-tags', ['hash-map', 'interview']], ['one-tag', ['hash-map']],
    ]);
    expect(knowledgeEdges(documents)).toEqual(edgesBefore);
    expect(relatedDocuments(doc('empty', []), documents)).toEqual([]);
  });
});
