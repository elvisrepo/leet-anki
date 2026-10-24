import { Plugin, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

/** Surround the selection rather than letting browser text input replace it. */
export function wrapWikiSelection(state: EditorState, text: string): Transaction | null {
  const { selection } = state;
  if ((text !== '[' && text !== '[[') || !(selection instanceof TextSelection) || selection.empty || !selection.$from.sameParent(selection.$to) || selection.$from.parent.type.spec.code) return null;
  let plainText = true;
  state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if ((node.isInline && !node.isText) || node.marks.some((mark) => mark.type.spec.code)) plainText = false;
  });
  if (!plainText) return null;
  const transaction = state.tr.insertText(']'.repeat(text.length), selection.to).insertText(text, selection.from);
  // Keep the word/phrase selected so the second [ wraps it again, including backwards selections.
  return transaction.setSelection(TextSelection.create(transaction.doc, selection.anchor + text.length, selection.head + text.length)).scrollIntoView();
}

export function wikiSelectionPlugin() {
  return new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        if (view.composing || from !== view.state.selection.from || to !== view.state.selection.to) return false;
        const transaction = wrapWikiSelection(view.state, text);
        if (!transaction) return false;
        view.dispatch(transaction);
        return true;
      },
    },
  });
}
