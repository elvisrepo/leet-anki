import { describe, expect, it, vi } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { completedWikiLink, wikiSpacePlugin } from '../lib/wiki-space';

const schema = new Schema({ nodes: { doc: { content: 'block+' }, paragraph: { content: 'text*', group: 'block' }, codeBlock: { content: 'text*', group: 'block', code: true }, text: {} }, marks: { code: { code: true }, link: { attrs: { href: {}, target: { default: null } } } } });
function state(text: string, code = false) {
  const doc = schema.node('doc', null, schema.node(code ? 'codeBlock' : 'paragraph', null, text ? schema.text(text) : undefined));
  return EditorState.create({ doc, selection: TextSelection.create(doc, doc.content.size - 1) });
}
function harness(text: string, resolve: Parameters<typeof wikiSpacePlugin>[0]) {
  const changed = vi.fn(), error = vi.fn();
  const plugin = wikiSpacePlugin(resolve, changed, error);
  const initial = state(text);
  const view = { state: EditorState.create({ doc: initial.doc, selection: initial.selection, plugins: [plugin] }), composing: false, isDestroyed: false, dispatch(transaction: ReturnType<EditorState['tr']['insertText']>) { this.state = this.state.apply(transaction); } };
  const space = () => plugin.props.handleTextInput!.call(plugin, view as unknown as EditorView, view.state.selection.from, view.state.selection.to, ' ', () => view.state.tr.insertText(' '));
  return { view, space, changed, error };
}

describe('Space commits a completed wiki link', () => {
  it('recognizes words, phrases and aliases only immediately after the closing brackets', () => {
    expect(completedWikiLink(state('the capital of [[france]]'))).toMatchObject({ target: 'france', label: 'france', text: '[[france]]' });
    expect(completedWikiLink(state('[[Sliding Window|window pattern]]'))).toMatchObject({ target: 'Sliding Window', label: 'window pattern' });
    for (const text of ['[[france]', '[[france]] ', '\\[[france]]', '[[]]', '[[   ]]', '[[[france]]]']) expect(completedWikiLink(state(text))).toBeNull();
    expect(completedWikiLink(state('[[france]]', true))).toBeNull();
    const inline = state('[[france]]');
    expect(completedWikiLink(inline.apply(inline.tr.addMark(1, 11, schema.marks.code.create())))).toBeNull();
  });
  it('inserts the space immediately and converts the reference into a clickable link', async () => {
    const resolve = vi.fn().mockResolvedValue({ ok: true, href: '/notes/france' });
    const h = harness('the capital of [[france]]', resolve);
    expect(h.space()).toBe(true);
    expect(h.view.state.doc.textContent).toBe('the capital of [[france]] ');
    await vi.waitFor(() => expect(h.view.state.doc.textContent).toBe('the capital of france '));
    expect(resolve).toHaveBeenCalledWith('france');
    expect(h.changed).toHaveBeenCalledOnce();
    expect(h.view.state.doc.nodeAt(16)?.marks[0].attrs.href).toBe('/notes/france');
  });
  it('maps pending links through typing and edits elsewhere without moving the cursor away', async () => {
    let finish!: (value: { ok: true; href: string }) => void;
    const h = harness('[[france]]', () => new Promise((resolve) => { finish = resolve; }));
    h.space();
    h.view.dispatch(h.view.state.tr.insertText('is a country'));
    h.view.dispatch(h.view.state.tr.insertText('About ', 1));
    finish({ ok: true, href: '/notes/france' });
    await vi.waitFor(() => expect(h.view.state.doc.textContent).toBe('About france is a country'));
    expect(h.view.state.selection.from).toBe(h.view.state.doc.content.size - 1);
  });
  it('keeps text on network failure and does not overwrite a reference edited while waiting', async () => {
    const failed = harness('[[france]]', async () => ({ ok: false, error: 'Offline' }));
    failed.space();
    await vi.waitFor(() => expect(failed.error).toHaveBeenCalledWith('Offline'));
    expect(failed.view.state.doc.textContent).toBe('[[france]] ');
    let finish!: (value: { ok: true; href: string }) => void;
    const edited = harness('[[france]]', () => new Promise((resolve) => { finish = resolve; }));
    edited.space();
    edited.view.dispatch(edited.view.state.tr.insertText('germany', 3, 9));
    finish({ ok: true, href: '/notes/france' });
    await Promise.resolve(); await Promise.resolve();
    expect(edited.view.state.doc.textContent).toBe('[[germany]] ');
    expect(edited.changed).not.toHaveBeenCalled();
  });
  it('does not commit after the triggering space is undone', async () => {
    let finish!: (value: { ok: true; href: string }) => void;
    const h = harness('[[france]]', () => new Promise((resolve) => { finish = resolve; }));
    h.space();
    h.view.dispatch(h.view.state.tr.delete(11, 12));
    finish({ ok: true, href: '/notes/france' });
    await Promise.resolve(); await Promise.resolve();
    expect(h.view.state.doc.textContent).toBe('[[france]]');
    expect(h.changed).not.toHaveBeenCalled();
  });
});
