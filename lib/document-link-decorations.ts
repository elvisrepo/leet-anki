import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node } from '@tiptap/pm/model';
import { isMissingDocumentLink, MISSING_DOCUMENT_LABEL } from './document-link-state';

export interface DocumentLinkCatalog { ids: ReadonlySet<string>; ready: boolean }
export const documentLinkCatalogKey = new PluginKey<DocumentLinkCatalog & { decorations: DecorationSet }>('documentLinkCatalog');
function decorations(doc: Node, catalog: DocumentLinkCatalog) {
  const spans: Decoration[] = [];
  if (catalog.ready) doc.descendants((node, position) => {
    if (!node.isText) return;
    const href = node.marks.find((mark) => mark.type.name === 'link')?.attrs.href;
    if (typeof href === 'string' && isMissingDocumentLink(href, catalog.ids, true)) {
      spans.push(Decoration.inline(position, position + node.nodeSize, { 'data-missing-document-link': '', title: MISSING_DOCUMENT_LABEL }));
    }
  });
  return DecorationSet.create(doc, spans);
}

/** Presentation metadata never rewrites saved Markdown or adds an undo/autosave edit. */
export function documentLinkDecorations() {
  return new Plugin<DocumentLinkCatalog & { decorations: DecorationSet }>({
    key: documentLinkCatalogKey,
    state: {
      init: () => ({ ids: new Set<string>(), ready: false, decorations: DecorationSet.empty }),
      apply(transaction, previous) {
        const catalog = transaction.getMeta(documentLinkCatalogKey) as DocumentLinkCatalog | undefined;
        if (!catalog && !transaction.docChanged) return previous;
        const current = catalog ?? previous;
        return { ...current, decorations: decorations(transaction.doc, current) };
      },
    },
    props: { decorations: (state) => documentLinkCatalogKey.getState(state)?.decorations ?? DecorationSet.empty },
  });
}
