import { describe, expect, it } from 'vitest';
import { graphDocuments, knowledgeEdges } from '../lib/knowledge-graph';
import type { KnowledgeDocument, DocumentKind } from '../lib/knowledge';
const doc = (id: string, kind: DocumentKind, outgoing: string[] = [], tags = ['sliding-window']): KnowledgeDocument => ({ id, kind, outgoing, tags, title: id, href: `/notes/${id}`, folder: '', searchText: '', updatedAt: '', unresolved: [] });
const documents = [doc('note', 'note', ['linked-problem']), doc('journal', 'journal'), doc('solution', 'solution'), doc('linked-problem', 'problem'), doc('unlinked-problem', 'problem')];

describe('knowledge graph visibility', () => {
  it('shows authored documents and explicitly linked problems, keeping isolated notes', () => {
    expect(graphDocuments(documents, documents).map((item) => item.id)).toEqual(['note', 'journal', 'solution', 'linked-problem']);
  });
  it('can show the full problem catalog or hide isolated nodes independently', () => {
    expect(graphDocuments(documents, documents, { showAllProblems: true })).toHaveLength(5);
    expect(graphDocuments(documents, documents, { hideIsolated: true }).map((item) => item.id)).toEqual(['note', 'linked-problem']);
    expect(graphDocuments(documents, documents, { hideIsolated: true, showAllProblems: true }).map((item) => item.id)).toEqual(['note', 'linked-problem']);
  });
  it('evaluates isolation against the displayed graph after filtering', () => {
    const notesOnly = documents.filter((item) => item.kind === 'note');
    expect(graphDocuments(documents, notesOnly, { hideIsolated: true })).toEqual([]);
    const problemsOnly = documents.filter((item) => item.kind === 'problem');
    expect(graphDocuments(documents, problemsOnly).map((item) => item.id)).toEqual(['linked-problem']);
  });
  it('local graphs include incoming links without requiring a reciprocal authored link', () => {
    expect(graphDocuments(documents, documents, { focusId: 'linked-problem' }).map((item) => item.id)).toEqual(['note', 'linked-problem']);
    expect(graphDocuments(documents, documents, { focusId: 'unlinked-problem' }).map((item) => item.id)).toEqual(['unlinked-problem']);
    expect(graphDocuments(documents, documents, { focusId: 'unlinked-problem', hideIsolated: true })).toEqual([]);
  });
  it('keeps the local focus as context when its neighbors match a filter', () => {
    expect(graphDocuments(documents, [documents[0]], { focusId: 'linked-problem' }).map((item) => item.id)).toEqual(['note', 'linked-problem']);
  });
});

describe('direct graph links', () => {
  it('does not connect nodes merely because they share a pattern tag', () => {
    const sameTag = [doc('one', 'note'), doc('two', 'problem'), doc('three', 'solution')];
    expect(knowledgeEdges(sameTag)).toEqual([]);
    expect(graphDocuments(sameTag, sameTag).map((item) => item.id)).toEqual(['one', 'three']);
  });
  it('collapses reciprocal links into one edge, excluding self and dangling links', () => {
    const edges = knowledgeEdges([doc('a', 'note', ['a', 'b', 'b', 'missing']), doc('b', 'note', ['a']), doc('c', 'note', ['a'])]);
    expect(edges).toHaveLength(2);
    expect(edges.find((edge) => edge.source === 'a' && edge.target === 'b')?.bidirectional).toBe(true);
    expect(edges.find((edge) => edge.source === 'c')?.bidirectional).toBe(false);
  });
});
