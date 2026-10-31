import { Node, type Command } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { calloutKind, containerHeader } from './notebook-containers';

interface SerializerState {
  wrapBlock: (delimiter: string, first: null, node: ProseMirrorNode, callback: () => void) => void;
  write: (text: string) => void; text: (text: string) => void;
  renderContent: (node: ProseMirrorNode) => void; closeBlock: (node: ProseMirrorNode) => void;
}
/** Only generated, schema-validated containers enter the editor DOM. */
function updateContainers(element: HTMLElement) {
  for (const quote of Array.from(element.querySelectorAll('blockquote')).reverse()) {
    const first = quote.firstElementChild;
    if (first?.tagName !== 'P') continue;
    const header = containerHeader(first.textContent ?? ''); if (!header) continue;
    let remaining = header.length;
    const walker = document.createTreeWalker(first, window.NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text && remaining; text = walker.nextNode()) {
      const length = Math.min(remaining, text.textContent?.length ?? 0);
      text.textContent = text.textContent!.slice(length); remaining -= length;
    }
    if (!first.textContent?.trim() && !first.querySelector('img')) first.remove();
    const fold = header.kind === 'details', wrapper = document.createElement(fold ? 'details' : 'aside');
    wrapper.setAttribute(fold ? 'data-notebook-section' : 'data-notebook-callout', fold ? 'true' : header.kind);
    wrapper.setAttribute('data-title', header.title);
    const title = document.createElement(fold ? 'summary' : 'div'); title.className = 'notebook-container-title';
    title.textContent = header.title || (fold ? 'Details' : calloutKind(header.kind)!.label); wrapper.append(title);
    const body = document.createElement('div'); body.setAttribute('data-container-body', '');
    while (quote.firstChild) body.append(quote.firstChild);
    if (!body.childNodes.length) body.append(document.createElement('p'));
    wrapper.append(body); quote.replaceWith(wrapper);
  }
}
function container(fold: boolean) {
  return Node.create({
    name: fold ? 'collapsibleSection' : 'callout', group: 'block', content: 'block+', defining: true,
    addAttributes: () => ({ kind: { default: 'note' }, title: { default: fold ? 'Details' : '' } }),
    parseHTML: () => [{ tag: fold ? 'details[data-notebook-section="true"]' : 'aside[data-notebook-callout]', contentElement: '[data-container-body]', getAttrs: element => {
      const kind = element.getAttribute('data-notebook-callout');
      return fold || calloutKind(kind) ? { kind: kind || 'note', title: element.getAttribute('data-title') || (fold ? 'Details' : '') } : false;
    } }],
    renderHTML: ({ node }) => [fold ? 'details' : 'aside', {
      [fold ? 'data-notebook-section' : 'data-notebook-callout']: fold ? 'true' : node.attrs.kind,
      'data-title': node.attrs.title, ...(fold ? { open: '' } : {}),
    }, [fold ? 'summary' : 'div', { class: 'notebook-container-title', contenteditable: 'false' }, node.attrs.title || (fold ? 'Details' : calloutKind(node.attrs.kind)?.label || 'Note')], ['div', { 'data-container-body': '' }, 0]],
    addStorage: () => ({ markdown: {
      serialize: (state: SerializerState, node: ProseMirrorNode) => {
        state.wrapBlock('> ', null, node, () => {
          const kind = fold ? 'DETAILS' : (calloutKind(node.attrs.kind)?.kind || 'note').toUpperCase();
          state.write(`[!${kind}]`);
          const title = String(node.attrs.title || '').replace(/[\r\n]+/g, ' ').slice(0, 160);
          if (title) { state.write(' '); state.text(title); }
          state.write('\n'); state.write('\n'); state.renderContent(node);
        });
        state.closeBlock(node);
      },
      parse: { updateDOM: updateContainers },
    } }),
  });
}
export const Callout = container(false);
export const CollapsibleSection = container(true);

/** Unwrap the chosen ancestor as a whole, preserving nested containers and all body nodes. */
export function unwrapNotebookContainer(name: 'callout' | 'collapsibleSection'): Command {
  return ({ state, tr, dispatch }) => {
    const { $from } = state.selection;
    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth);
      if (node.type.name !== name) continue;
      if (dispatch) tr.replaceWith($from.before(depth), $from.after(depth), node.content);
      return true;
    }
    return false;
  };
}
