import { Extension } from '@tiptap/core';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
export type RichBlockKind = 'code' | 'board';
interface Item { kind: RichBlockKind | 'image'; label: string; hint: string; aliases: string[] }
const commands: Item[] = [
  { kind: 'code', label: 'Code block', hint: 'Add an executable code block below', aliases: ['code', 'python'] },
  { kind: 'board', label: 'Drawing', hint: 'Add an Excalidraw board below', aliases: ['drawing', 'board', 'sketch'] },
  { kind: 'image', label: 'Image', hint: 'Upload images inside this text block', aliases: ['image', 'photo', 'screenshot'] },
];
declare module '@tiptap/core' {
  interface Commands<ReturnType> { richTextSlash: { setRichBlockHandlers: (insert: (kind: RichBlockKind) => boolean, image: () => void) => ReturnType } }
}
export function richTextSlash() {
  return Extension.create({
    name: 'richTextSlash',
    addStorage: () => ({ insert: (() => false) as (kind: RichBlockKind) => boolean, image: (): void => {} }),
    addCommands() { return { setRichBlockHandlers: (insert, image) => () => { this.storage.insert = insert; this.storage.image = image; return true; } }; },
    addProseMirrorPlugins() {
      return [Suggestion<Item>({
        pluginKey: new PluginKey('richTextSlash'), editor: this.editor, char: '/', startOfLine: true,
        allow: ({ state, editor, range }) => state.doc.resolve(range.from).parent.type.name === 'paragraph' && !editor.isActive('code'),
        items: ({ query }) => commands.filter(command => command.aliases.some(alias => alias.startsWith(query.toLowerCase()))),
        command: ({ editor, range, props }) => {
          if (props.kind === 'image') { editor.chain().focus().deleteRange(range).run(); this.storage.image(); }
          else if (this.storage.insert(props.kind)) editor.commands.deleteRange(range);
        },
        render: () => {
          let element: HTMLDivElement | undefined, unmount: (() => void) | undefined, current: SuggestionProps<Item>, selected = 0;
          const draw = (props: SuggestionProps<Item>) => {
            current = props; if (!element) return; element.hidden = props.items.length === 0; element.replaceChildren();
            for (const [index, item] of props.items.entries()) {
              const button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(index === selected));
              button.className = `block w-full px-3 py-2 text-left text-xs ${index === selected ? 'bg-accent/20 text-white' : 'text-slate-300 hover:bg-white/5'}`;
              const label = document.createElement('span'); label.className = 'block font-medium'; label.textContent = item.label;
              const hint = document.createElement('span'); hint.className = 'mt-0.5 block text-[10px] text-muted'; hint.textContent = item.hint;
              button.append(label, hint); button.onmousedown = event => event.preventDefault(); button.onclick = () => props.command(item); element.append(button);
            }
          };
          return {
            onStart: props => { element = document.createElement('div'); element.setAttribute('role', 'listbox'); element.setAttribute('aria-label', 'Insert content'); element.className = 'z-[100] w-72 max-w-[90vw] overflow-hidden rounded-lg border border-panel-border bg-panel py-1 shadow-xl'; draw(props); unmount = props.mount(element); },
            onUpdate: props => { selected = Math.min(selected, Math.max(0, props.items.length - 1)); draw(props); },
            onKeyDown: ({ event }) => {
              if (!current.items.length) return false;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + current.items.length) % current.items.length; draw(current); return true; }
              if (event.key === 'Enter') { current.command(current.items[selected]); return true; }
              return false;
            },
            onExit: () => { unmount?.(); element?.remove(); element = undefined; },
          };
        },
      })];
    },
  });
}
