import { Mark } from '@tiptap/core';
import type { Mark as ProseMirrorMark } from '@tiptap/pm/model';
import { colorStyle, colorToken, textColor, type TextColorKind } from './text-colors';

interface InlineState {
  src: string; pos: number;
  push: (type: string, tag: string, nesting: number) => { content: string };
}
interface MarkdownParser { inline: { ruler: { before: (before: string, name: string, rule: (state: InlineState, silent: boolean) => boolean) => void } } }
function mark(kind: TextColorKind) {
  const registered = new WeakSet<object>();
  const attribute = kind === 'text' ? 'data-text-color' : 'data-highlight-color';
  const tag = kind === 'text' ? 'span' : 'mark';
  return Mark.create({
    name: kind === 'text' ? 'textColor' : 'textHighlight',
    addAttributes: () => ({ color: { default: null } }),
    parseHTML: () => [{ tag: `${tag}[${attribute}]`, getAttrs: element => {
      const color = element.getAttribute(attribute); return textColor(color) ? { color } : false;
    } }],
    renderHTML: ({ mark }) => [tag, { [attribute]: mark.attrs.color, style: colorStyle(kind, mark.attrs.color) }, 0],
    addStorage: () => ({ markdown: {
      serialize: {
        open: (_state: unknown, mark: ProseMirrorMark) => textColor(mark.attrs.color) ? `<${tag} ${attribute}="${mark.attrs.color}">` : '',
        close: (_state: unknown, mark: ProseMirrorMark) => textColor(mark.attrs.color) ? `</${tag}>` : '',
        mixable: true, expelEnclosingWhitespace: true,
      },
      parse: { setup: (parser: MarkdownParser) => {
        if (registered.has(parser)) return;
        registered.add(parser);
        // General HTML stays disabled. Only these exact, palette-constrained tags are parsed.
        parser.inline.ruler.before('escape', `leetanki-${kind}-color`, (state, silent) => {
          const token = colorToken(state.src.slice(state.pos));
          if (!token || token.tag !== tag) return false;
          if (!silent) state.push('html_inline', '', 0).content = token.raw;
          state.pos += token.raw.length; return true;
        });
      } },
    } }),
  });
}
export const TextColor = mark('text');
export const TextHighlight = mark('highlight');
