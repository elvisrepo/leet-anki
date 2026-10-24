import { describe, expect, it } from 'vitest';
import { applyKnowledgeDelta, documentResolver, extractDocumentReferences, parseKnowledgeCursor } from '../lib/knowledge-index-model';
import { graphTopologyKey } from '../lib/knowledge-graph';
import type { KnowledgeDocument } from '../lib/knowledge';
const doc = (id: string, outgoing: string[] = []): KnowledgeDocument => ({ id, title: id, kind: 'note', href: '/notes/' + id, folder: '', tags: [], searchText: '', updatedAt: '', outgoing, unresolved: [] });
describe('incremental knowledge model', () => {
  it('merges changed documents, preserves unchanged objects, and removes deleted documents', () => {
    const a = doc('a'), b = doc('b'), changed = { ...a, title: 'Edited' };
    const delta = { cursor: '', reset: false, documents: [changed], removed: [] };
    const merged = applyKnowledgeDelta([a, b], delta);
    expect(merged).toEqual([changed, b]);
    expect(merged[1]).toBe(b);
    expect(applyKnowledgeDelta(merged, { ...delta, documents: [], removed: ['a'] })).toEqual([b]);
    expect(applyKnowledgeDelta(merged, { ...delta, reset: true, documents: [doc('c')] })).toEqual([doc('c')]);
  });
  it('parses references while ignoring code and resolves ambiguous titles safely', () => {
    const refs = extractDocumentReferences([{ id: 't', type: 'text', text: '[[a]] [b](/notes/b) `[[ignored]]`\n\n```\n[[ignored too]]\n```' }]);
    expect(refs).toEqual([{ kind: 'wiki', target: 'a' }, { kind: 'href', target: '/notes/b' }]);
    expect(documentResolver([doc('a'), doc('b')])(refs, 'a')).toEqual({ outgoing: ['b'], unresolved: [] });
    expect(documentResolver([doc('a'), { ...doc('b'), title: 'a' }])([{ kind: 'wiki', target: 'a' }])).toEqual({ outgoing: ['a'], unresolved: [] });
    expect(documentResolver([{ ...doc('a'), title: 'same' }, { ...doc('b'), title: 'same' }])([{ kind: 'wiki', target: 'same' }]).unresolved).toEqual(['same']);
  });
  it('validates revision cursors without losing bigint precision', () => {
    expect(parseKnowledgeCursor('d8fcf6b5-0c8c-4a70-8ab1-e635a9baf282.999999999999999999')?.revision).toBe(BigInt('999999999999999999'));
    expect(parseKnowledgeCursor('invalid')).toBeNull();
    expect(parseKnowledgeCursor('d8fcf6b5-0c8c-4a70-8ab1-e635a9baf282.-1')).toBeNull();
  });
  it('keeps layout topology stable across edits, ordering, focus metadata and reciprocal links', () => {
    const a = doc('a', ['b']), b = doc('b');
    const key = graphTopologyKey([a, b]);
    expect(graphTopologyKey([{ ...b, outgoing: ['a'] }, { ...a, title: 'New title', tags: ['tag'], searchText: 'Longer text' }])).toBe(key);
    expect(graphTopologyKey([{ ...a, outgoing: [] }, b])).not.toBe(key);
    expect(graphTopologyKey([a, b, doc('c')])).not.toBe(key);
  });
});
