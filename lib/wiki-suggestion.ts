import { Extension } from '@tiptap/core';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import type { KnowledgeDocument } from './knowledge';
import { documentLinkCatalogKey, documentLinkDecorations } from './document-link-decorations';
import { wikiSpacePlugin } from './wiki-space';
import { wikiSelectionPlugin } from './wiki-selection';
import { createNote, ensureWikiNote } from '@/app/notes/actions';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikiSuggestion: { setWikiDocuments: (documents: KnowledgeDocument[], ready?: boolean) => ReturnType };
  }
}

const pendingNotes = new Map<string, ReturnType<typeof ensureWikiNote>>();
function resolveWikiNote(title: string) {
  const key = title.trim().toLocaleLowerCase();
  let request = pendingNotes.get(key);
  if (!request) {
    request = ensureWikiNote(title).finally(() => pendingNotes.delete(key));
    pendingNotes.set(key, request);
  }
  return request;
}

type Item = { title: string; href?: string; kind?: string; create?: boolean };

/** Tiptap supplies the matching lifecycle, keyboard events and anchored popup positioning. */
export function wikiSuggestion(changed: () => void, onError: (message: string) => void) {
  return Extension.create({
    name: 'wikiSuggestion',
    addStorage() { return { documents: [] as KnowledgeDocument[] }; },
    addCommands() {
      return { setWikiDocuments: (documents: KnowledgeDocument[], ready = true) => ({ tr }) => {
        this.storage.documents = documents;
        tr.setMeta(documentLinkCatalogKey, { ids: new Set(documents.map((doc) => doc.id)), ready }).setMeta('addToHistory', false);
        return true;
      } };
    },
    addProseMirrorPlugins() {
      return [documentLinkDecorations(), wikiSelectionPlugin(), wikiSpacePlugin(resolveWikiNote, changed, onError), Suggestion<Item>({
        editor: this.editor,
        char: '[',
        allowSpaces: true,
        allowedPrefixes: null,
        findSuggestionMatch: ({ $position }) => {
          const before = $position.parent.textBetween(0, $position.parentOffset, '\n', '\0');
          const match = /(?:^|[^\\])\[\[([^\[\]\n]{0,100})$/.exec(before);
          if (!match) return null;
          const text = '[[' + match[1];
          return { range: { from: $position.pos - text.length, to: $position.pos }, query: match[1], text };
        },
        allow: ({ editor }) => !editor.isActive('code') && !editor.isActive('codeBlock'),
        items: ({ query }) => {
          const documents = (this.storage as { documents: KnowledgeDocument[] }).documents;
          const text = query.trim().toLocaleLowerCase();
          const matches: Item[] = documents.filter((doc) => doc.title.toLocaleLowerCase().includes(text)).slice(0, 8).map((doc) => ({ title: doc.title, href: doc.href, kind: doc.kind }));
          if (text && !documents.some((doc) => doc.title.toLocaleLowerCase() === text)) matches.push({ title: query.trim(), create: true });
          return matches;
        },
        command: ({ editor, range, props }) => {
          const item = props as Item;
          const insert = (href: string) => {
            if (editor.isDestroyed) return;
            const closing = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size)) === ']]' ? 2 : 0;
            editor.chain().focus().insertContentAt({ from: range.from, to: range.to + closing }, [
              { type: 'text', text: item.title, marks: [{ type: 'link', attrs: { href, target: null } }] },
              { type: 'text', text: ' ' },
            ]).run();
          };
          if (item.href) insert(item.href);
          else if (item.create) void createNote(item.title).then((result) => {
            if (result.ok) { insert(`/notes/${result.id}`); changed(); }
            else onError(result.error);
          });
        },
        render: () => {
          let element: HTMLDivElement | null = null;
          let unmount: (() => void) | undefined;
          let current: SuggestionProps<Item>;
          let selected = 0;
          const draw = (props: SuggestionProps<Item>) => {
            current = props;
            if (!element) return;
            element.replaceChildren();
            if (!props.items.length) {
              const message = document.createElement('p');
              message.className = 'px-3 py-2 text-xs text-muted';
              message.textContent = 'Type a note title to search or create…';
              element.append(message);
            }
            props.items.forEach((item, index) => {
              const button = document.createElement('button');
              button.type = 'button';
              button.setAttribute('role', 'option');
              button.setAttribute('aria-selected', String(index === selected));
              button.className = `block w-full cursor-pointer px-3 py-2 text-left text-xs ${index === selected ? 'bg-accent/20 text-white' : 'text-slate-300 hover:bg-white/10'}`;
              button.textContent = item.create ? `+ Create “${item.title}”` : `${item.title} · ${item.kind}`;
              button.onmousedown = (event) => event.preventDefault();
              button.onclick = () => props.command(item);
              element!.append(button);
            });
          };
          return {
            onStart: (props) => {
              selected = 0;
              element = document.createElement('div');
              element.setAttribute('role', 'listbox');
              element.setAttribute('aria-label', 'Link a document');
              element.className = 'z-[100] max-h-72 w-72 max-w-[90vw] overflow-y-auto rounded-lg border border-panel-border bg-panel py-1 shadow-xl';
              draw(props);
              unmount = props.mount(element);
            },
            onUpdate: (props) => { selected = Math.min(selected, Math.max(0, props.items.length - 1)); draw(props); },
            onKeyDown: ({ event }) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + current.items.length) % (current.items.length || 1);
                draw(current); return true;
              }
              if (event.key === 'Enter' && current.items[selected]) { current.command(current.items[selected]); return true; }
              return false;
            },
            onExit: () => { unmount?.(); element?.remove(); element = null; },
          };
        },
      })];
    },
  });
}
