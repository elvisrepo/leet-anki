import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState, TextSelection, NodeSelection } from '@tiptap/pm/state';
import { wrapWikiSelection } from '../lib/wiki-selection';

const schema = new Schema({
  nodes: { doc: { content: 'block+' }, paragraph: { content: 'inline*', group: 'block' }, codeBlock: { content: 'text*', group: 'block', code: true }, text: { group: 'inline' } },
  marks: { bold: {}, code: { code: true } },
});
function selected(text: string, from: number, to: number) {
  const doc = schema.node('doc', null, [schema.node('paragraph', null, schema.text(text))]);
  return EditorState.create({ doc, selection: TextSelection.create(doc, from, to) });
}
describe('wiki bracket selection wrapping', () => {
  it('keeps a selected word intact while each typed bracket adds its closing partner', () => {
    let state = selected('the capital city of france', 21, 27);
    state = state.apply(wrapWikiSelection(state, '[')!);
    expect(state.doc.textContent).toBe('the capital city of [france]');
    expect(state.doc.textBetween(state.selection.from, state.selection.to)).toBe('france');
    state = state.apply(wrapWikiSelection(state, '[')!);
    expect(state.doc.textContent).toBe('the capital city of [[france]]');
    expect(state.doc.textBetween(state.selection.from, state.selection.to)).toBe('france');
  });
  it('handles multiword and backwards selections and a combined [[ input', () => {
    const state = selected('learn sliding window today', 21, 7);
    const next = state.apply(wrapWikiSelection(state, '[[')!);
    expect(next.doc.textContent).toBe('learn [[sliding window]] today');
    expect(next.selection.anchor).toBeGreaterThan(next.selection.head);
    expect(next.doc.textBetween(next.selection.from, next.selection.to)).toBe('sliding window');
  });
  it('preserves the selected text formatting', () => {
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('learn '), schema.text('hash map', [schema.mark('bold')]), schema.text(' today')])]);
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 7, 15) });
    const next = state.apply(wrapWikiSelection(state, '[[')!);
    expect(next.doc.textContent).toBe('learn [[hash map]] today');
    expect(next.doc.rangeHasMark(next.selection.from, next.selection.to, schema.marks.bold)).toBe(true);
  });
  it('leaves ordinary typing, cursors, code and non-text/multiblock selections alone', () => {
    expect(wrapWikiSelection(selected('france', 1, 7), 'a')).toBeNull();
    expect(wrapWikiSelection(selected('france', 1, 1), '[')).toBeNull();
    const doc = schema.node('doc', null, [schema.node('codeBlock', null, schema.text('france'))]);
    expect(wrapWikiSelection(EditorState.create({ doc, selection: TextSelection.create(doc, 1, 7) }), '[')).toBeNull();
    const inline = schema.node('doc', null, [schema.node('paragraph', null, schema.text('france', [schema.mark('code')]))]);
    expect(wrapWikiSelection(EditorState.create({ doc: inline, selection: TextSelection.create(inline, 1, 7) }), '[')).toBeNull();
    expect(wrapWikiSelection(EditorState.create({ doc: inline, selection: NodeSelection.create(inline, 0) }), '[')).toBeNull();
    const blocks = schema.node('doc', null, [schema.node('paragraph', null, schema.text('one')), schema.node('paragraph', null, schema.text('two'))]);
    expect(wrapWikiSelection(EditorState.create({ doc: blocks, selection: TextSelection.create(blocks, 1, 8) }), '[')).toBeNull();
  });
});
