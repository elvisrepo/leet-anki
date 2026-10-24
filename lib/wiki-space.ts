import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';

export interface CompletedWikiLink { from: number; to: number; target: string; label: string; text: string }
interface PendingLink extends CompletedWikiLink { id: number }

export function completedWikiLink(state: EditorState): CompletedWikiLink | null {
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty || selection.$from.parent.type.spec.code) return null;
  const before = selection.$from.parent.textBetween(0, selection.$from.parentOffset, '\n', '\0');
  const match = /(?:^|[^\\])(\[\[([^\[\]\n]+)\]\])$/.exec(before);
  if (!match) return null;
  const [name, ...alias] = match[2].split('|');
  const target = name.trim();
  if (!target || target.length > 200) return null;
  const from = selection.from - match[1].length;
  let literal = false;
  state.doc.nodesBetween(from, selection.from, (node) => {
    if ((node.isInline && !node.isText) || node.marks.some((mark) => mark.type.spec.code)) literal = true;
  });
  return literal ? null : { from, to: selection.from, target, label: alias.join('|').trim() || target, text: match[1] };
}

/** Map pending replacements through later edits instead of restoring an old editor snapshot. */
export function wikiSpacePlugin(resolve: (target: string) => Promise<{ ok: true; href: string } | { ok: false; error: string }>, changed: () => void, onError: (message: string) => void) {
  const key = new PluginKey<PendingLink[]>('wikiSpace');
  let sequence = 0;
  return new Plugin<PendingLink[]>({
    key,
    state: {
      init: () => [],
      apply(transaction, previous) {
        const meta = transaction.getMeta(key) as { add?: PendingLink; remove?: number } | undefined;
        const mapped = previous.filter((item) => item.id !== meta?.remove).map((item) => ({ ...item, from: transaction.mapping.map(item.from, 1), to: transaction.mapping.map(item.to, -1) })).filter((item) => item.from < item.to);
        if (meta?.add) mapped.push(meta.add);
        return mapped;
      },
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== ' ' || view.composing || from !== to || from !== view.state.selection.from) return false;
        const reference = completedWikiLink(view.state);
        if (!reference) return false;
        const pending = { ...reference, id: ++sequence };
        // Insert the space immediately, so typing can continue while the note is created.
        view.dispatch(view.state.tr.insertText(' ', from).setMeta(key, { add: pending }));
        onError('');
        void resolve(reference.target).then((result) => {
          if (view.isDestroyed) return;
          const current = key.getState(view.state)?.find((item) => item.id === pending.id);
          const transaction = view.state.tr.setMeta(key, { remove: pending.id });
          if (!current || view.state.doc.textBetween(current.from, current.to) !== current.text || view.state.doc.textBetween(current.to, Math.min(current.to + 1, view.state.doc.content.size)) !== ' ') {
            view.dispatch(transaction);
            return;
          }
          if (!result.ok) { view.dispatch(transaction); onError(result.error); return; }
          const link = view.state.schema.marks.link;
          if (!link) { view.dispatch(transaction); return; }
          const marks = view.state.doc.resolve(current.from + 2).marks().filter((mark) => mark.type !== link);
          transaction.replaceWith(current.from, current.to, view.state.schema.text(current.label, [...marks, link.create({ href: result.href, target: null })]));
          view.dispatch(transaction);
          changed();
        }).catch(() => {
          if (view.isDestroyed) return;
          view.dispatch(view.state.tr.setMeta(key, { remove: pending.id }));
          onError('Could not create the note link. Your text was kept; try again.');
        });
        return true;
      },
    },
  });
}
