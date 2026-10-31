/** Portable blockquote-based syntax; other Markdown readers still show the full body. */
export const CALLOUTS = [
  { kind: 'note', label: 'Note', color: '#93c5fd' },
  { kind: 'tip', label: 'Tip', color: '#86efac' },
  { kind: 'warning', label: 'Warning', color: '#fde047' },
  { kind: 'example', label: 'Example', color: '#c4b5fd' },
  { kind: 'mistake', label: 'Mistake', color: '#fca5a5' },
] as const;
export function calloutKind(value: unknown) { return CALLOUTS.find(item => item.kind === value); }
export function containerHeader(text: string) {
  const match = /^\[!(NOTE|TIP|WARNING|EXAMPLE|MISTAKE|DETAILS)\](?:[ \t]+([^\n]*))?(?:\n|$)/.exec(text);
  return match ? { kind: match[1].toLowerCase(), title: match[2]?.trim() || '', length: match[0].length } : null;
}
interface MarkdownNode {
  type: string; value?: string; children?: MarkdownNode[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
  position?: { start: { offset?: number } };
}
/** Turn only blockquote markers into safe nodes, without enabling raw HTML. */
export function remarkNotebookContainers() {
  return (tree: MarkdownNode, file: { value?: unknown }) => {
    function visit(node: MarkdownNode) {
      for (const child of node.children ?? []) visit(child);
      if (node.type !== 'blockquote') return;
      const first = node.children?.[0], text = first?.children?.[0];
      if (first?.type !== 'paragraph' || text?.type !== 'text' || !text.value) return;
      const offset = first.position?.start.offset;
      if (typeof offset === 'number' && String(file.value ?? '').slice(offset).startsWith('\\[')) return;
      const header = containerHeader(text.value); if (!header) return;
      text.value = text.value.slice(header.length);
      if (!text.value) first.children!.shift();
      if (!first.children?.length) node.children!.shift();
      const fold = header.kind === 'details';
      const title = header.title || (fold ? 'Details' : calloutKind(header.kind)!.label);
      node.data = { hName: fold ? 'details' : 'aside', hProperties: fold ? { dataNotebookSection: 'true', dataTitle: title } : { dataNotebookCallout: header.kind, dataTitle: title } };
      node.children!.unshift({ type: 'paragraph', data: { hName: fold ? 'summary' : 'div', hProperties: { className: ['notebook-container-title'] } }, children: [{ type: 'text', value: title }] });
    }
    visit(tree);
  };
}
