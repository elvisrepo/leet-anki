import { describe, expect, it } from 'vitest';
import { blockSearchText, documentLinks, linkWikiMarkdown, localDocuments, normalizeFolder, normalizeTags, resolveDocument, wikiReferences, type KnowledgeDocument } from '../lib/knowledge';
import { validateExport } from '../lib/backup';
const doc = (id: string, title: string, outgoing: string[] = []): KnowledgeDocument => ({ id, title, outgoing, href: `/notes/${id.replace('note:', '')}`, kind: 'note', folder: '', tags: [], searchText: '', updatedAt: '', unresolved: [] });
const docs = [doc('note:hash-map', 'Hash Map'), doc('note:source', 'Source', ['note:hash-map']), doc('note:other', 'Other')];

describe('wiki links', () => {
  it('links titles and stable IDs, preserves aliases and ignores literal Markdown code/escapes', () => {
    const source = 'Read [[Hash Map]] and [[note:hash-map|dictionary]].\n\n`[[Hash Map]]`\n\n```python\nprint("[[Hash Map]]")\n```\n\n\\[[Hash Map]]\n\n[Already linked [[Hash Map]]](https://example.com)';
    expect(wikiReferences(source)).toHaveLength(2);
    const linked = linkWikiMarkdown(source, docs);
    expect(linked).toContain('[Hash Map](</notes/hash-map>)');
    expect(linked).toContain('[dictionary](</notes/hash-map>)');
    expect(linked).toContain('print("[[Hash Map]]")');
    expect(linked).toContain('\\[[Hash Map]]');
    expect(linked).toContain('[Already linked [[Hash Map]]](https://example.com)');
  });
  it('does not guess between duplicate titles or turn unresolved names into arbitrary URLs', () => {
    expect(resolveDocument('Hash Map', [...docs, doc('note:duplicate', 'Hash Map')])).toBeUndefined();
    expect(linkWikiMarkdown('[[javascript:alert(1)]] [[Missing]]', docs)).toBe('[[javascript:alert(1)]] [[Missing]]');
    expect(resolveDocument('note:hash-map', docs)?.href).toBe('/notes/hash-map');
  });
  it('derives backlink/graph edges from wiki, normal links and problem blocks without reading code blocks', () => {
    const problem = { ...doc('problem:42', 'Two Sum'), href: '/problems/two-sum', kind: 'problem' as const };
    const result = documentLinks([
      { id: 'a', type: 'text', text: '[[Hash Map]] [map](/notes/hash-map) [[Missing]]' },
      { id: 'b', type: 'code', language: 'python', code: '[[Other]]' },
      { id: 'c', type: 'problem', problemId: 42 },
    ], [...docs, problem]);
    expect(result.outgoing).toEqual(['note:hash-map', 'problem:42']);
    expect(result.unresolved).toEqual(['Missing']);
    expect(localDocuments(docs, 'note:hash-map').map((item) => item.id)).toEqual(['note:hash-map', 'note:source']);
    expect(localDocuments(docs, 'missing')).toEqual([]);
  });
  it('reports deleted internal destinations as missing references', () => {
    expect(documentLinks([{ id: 'a', type: 'text', text: '[Deleted](/notes/deleted)' }], docs).unresolved).toEqual(['/notes/deleted']);
  });
  it('preserves a saved reference after a title changes', () => {
    const linked = linkWikiMarkdown('[[Hash Map]]', docs);
    expect(documentLinks([{ id: 'a', type: 'text', text: linked }], [{ ...docs[0], title: 'Dictionary' }]).outgoing).toEqual(['note:hash-map']);
  });
});
describe('note organization', () => {
  it('normalizes nested folders and tags without allowing parent traversal', () => {
    expect(normalizeFolder(' Algorithms / Patterns/ ')).toBe('Algorithms/Patterns');
    expect(normalizeTags(['#Hash-Map', 'hash-map', '', ' Interview '])).toEqual(['hash-map', 'interview']);
    expect(() => normalizeFolder('Algorithms/../Private')).toThrow();
    expect(blockSearchText([{ id: '1', type: 'code', language: 'python', code: 'print(42)' }])).toBe('print(42)');
  });
  it('validates notes/folders in backups and accepts older exports', () => {
    const base = { version: 1, exportedAt: '2026-10-23T12:00:00Z', settings: { timezone: 'Europe/Tirane', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' }, attempts: [], progress: [] };
    expect(validateExport(base).ok).toBe(true);
    const note = { id: 'stable-id', title: 'Hash Map', folder: 'Patterns', tags: ['hash-map'], blocks: [], createdAt: base.exportedAt, updatedAt: base.exportedAt };
    expect(validateExport({ ...base, knowledgeNotes: [note], knowledgeFolders: ['Patterns'] }).ok).toBe(true);
    expect(validateExport({ ...base, knowledgeNotes: [note, note] }).ok).toBe(false);
    expect(validateExport({ ...base, knowledgeNotes: [{ ...note, blocks: [{ id: 'image', type: 'image', assetId: 99 }] }] }).ok).toBe(false);
    expect(validateExport({ ...base, knowledgeFolders: ['../bad'] }).ok).toBe(false);
  });
});
