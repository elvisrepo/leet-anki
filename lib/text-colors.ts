/** Shared, fixed palette for editor marks and safe Markdown previews. */
export const TEXT_COLORS = [
  { name: 'red', label: 'Red', text: '#fca5a5', highlight: '#fecaca' },
  { name: 'orange', label: 'Orange', text: '#fdba74', highlight: '#fed7aa' },
  { name: 'yellow', label: 'Yellow', text: '#fde047', highlight: '#fef08a' },
  { name: 'green', label: 'Green', text: '#86efac', highlight: '#bbf7d0' },
  { name: 'blue', label: 'Blue', text: '#93c5fd', highlight: '#bfdbfe' },
  { name: 'purple', label: 'Purple', text: '#c4b5fd', highlight: '#ddd6fe' },
  { name: 'pink', label: 'Pink', text: '#f9a8d4', highlight: '#fbcfe8' },
] as const;
export type TextColorKind = 'text' | 'highlight';
export function textColor(name: unknown) { return TEXT_COLORS.find(color => color.name === name); }
export function colorStyle(kind: TextColorKind, name: unknown) {
  const color = textColor(name);
  return color ? kind === 'text' ? `color: ${color.text}` : `background-color: ${color.highlight}; color: #111827` : undefined;
}
/** Recognize only our exact inline tags; never accept arbitrary HTML/CSS attributes. */
export function colorToken(value: string) {
  const match = /^(?:<(span) data-text-color="([a-z]+)">|<(mark) data-highlight-color="([a-z]+)">|<\/(span|mark)>)/.exec(value);
  if (!match) return null;
  if (match[5]) return { raw: match[0], tag: match[5] as 'span' | 'mark', close: true as const };
  const name = match[2] || match[4];
  if (!textColor(name)) return null;
  return { raw: match[0], tag: (match[1] || match[3]) as 'span' | 'mark', close: false as const, kind: (match[1] ? 'text' : 'highlight') as TextColorKind, name };
}

interface ColorNode { type: string; value?: string; tagName?: string; properties?: Record<string, unknown>; children?: ColorNode[] }
/** Convert only palette spans/marks. Other raw HTML stays inert in react-markdown. */
export function rehypeTextColors() {
  return (tree: ColorNode) => {
    function visit(parent: ColorNode) {
      if (!parent.children || parent.tagName === 'code' || parent.tagName === 'pre') return;
      const output: ColorNode[] = [], stack: ColorNode[] = [];
      const append = (node: ColorNode) => (stack.at(-1)?.children ?? output).push(node);
      for (const node of parent.children) {
        if (node.type === 'raw' && node.value) {
          const token = colorToken(node.value);
          if (token && token.raw === node.value) {
            if (!token.close) {
              const element: ColorNode = { type: 'element', tagName: token.tag, properties: { style: colorStyle(token.kind, token.name), [token.kind === 'text' ? 'dataTextColor' : 'dataHighlightColor']: token.name }, children: [] };
              append(element); stack.push(element); continue;
            }
            if (stack.at(-1)?.tagName === token.tag) { stack.pop(); continue; }
          }
        }
        visit(node); append(node);
      }
      parent.children = output;
    }
    visit(tree);
  };
}
