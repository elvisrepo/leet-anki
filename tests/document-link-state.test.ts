import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { documentLinkCatalogKey, documentLinkDecorations } from '../lib/document-link-decorations';
import { isMissingDocumentLink, linkedDocumentId } from '../lib/document-link-state';

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} }, marks: { link: { attrs: { href: {} } } } });
describe('missing document link presentation', () => {
  it('recognizes notes/journal references without treating application navigation as missing documents', () => {
    expect(linkedDocumentId('/notes/france?mode=read#section')).toBe('note:france');
    expect(linkedDocumentId('/journal/123/')).toBe('journal:123');
    for (const href of ['/notes', '/notes?create=France', '/notes/trash', '/journal/trash', '/problems/two-sum/solve', '/study/id', 'https://example.com/notes/a', '//example.com/notes/a']) expect(linkedDocumentId(href)).toBeNull();
    expect(isMissingDocumentLink('/notes/france', new Set(), false)).toBe(false);
    expect(isMissingDocumentLink('/notes/france', new Set(['note:france']), true)).toBe(false);
    expect(isMissingDocumentLink('/notes/france', new Set(), true)).toBe(true);
  });
  it('updates on deletion/restoration without changing the document, reference, selection or undo history', () => {
    const doc = schema.node('doc', null, schema.node('paragraph', null, [schema.text('See '), schema.text('France', [schema.marks.link.create({ href: '/notes/france' })])]));
    let state = EditorState.create({ doc, plugins: [documentLinkDecorations()] });
    const before = state.doc.toJSON(), selection = state.selection.toJSON();
    const update = (ids: string[], ready = true) => {
      const transaction = state.tr.setMeta(documentLinkCatalogKey, { ids: new Set(ids), ready }).setMeta('addToHistory', false);
      expect(transaction.docChanged).toBe(false); expect(transaction.getMeta('addToHistory')).toBe(false);
      state = state.apply(transaction);
    };
    const missing = () => documentLinkCatalogKey.getState(state)!.decorations.find();
    expect(missing()).toHaveLength(0);
    update(['note:france']); expect(missing()).toHaveLength(0);
    update([]); expect(missing()).toHaveLength(1);
    expect(missing()[0]).toMatchObject({ from: 5, to: 11 });
    expect(state.doc.toJSON()).toEqual(before); expect(state.selection.toJSON()).toEqual(selection);
    update(['note:france']); expect(missing()).toHaveLength(0);
    update([], false); expect(missing()).toHaveLength(0);
  });
  it('marks newly inserted broken links but leaves valid and external links alone', () => {
    let state = EditorState.create({ schema, plugins: [documentLinkDecorations()] });
    state = state.apply(state.tr.setMeta(documentLinkCatalogKey, { ids: new Set(['note:existing']), ready: true }));
    const texts = [['missing', '/notes/missing'], ['existing', '/notes/existing'], ['web', 'https://example.com']];
    state = state.apply(state.tr.insert(1, texts.map(([label, href]) => schema.text(label, [schema.marks.link.create({ href })]))));
    expect(documentLinkCatalogKey.getState(state)!.decorations.find()).toHaveLength(1);
  });
});
