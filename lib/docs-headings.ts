import { fromMarkdown } from 'mdast-util-from-markdown';
type DocNode = { type: string; depth?: number; value?: string; children?: DocNode[]; position?: { start: { offset?: number } }; data?: { hProperties?: Record<string, unknown>; [key: string]: unknown } };
export type DocHeading = { id: string; title: string; depth: number; offset: number };
function nodeText(node: DocNode): string { return node.value ?? node.children?.map(nodeText).join('') ?? ''; }
function assignHeadings(root: DocNode) {
  const headings: DocHeading[] = [], seen = new Map<string, number>();
  const visit = (node: DocNode) => {
    if (node.type === 'heading' && (node.depth === 2 || node.depth === 3)) {
      const title = nodeText(node), base = title.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';
      const count = seen.get(base) ?? 0; seen.set(base, count + 1);
      const id = count ? `${base}-${count + 1}` : base;
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
      headings.push({ id, title, depth: node.depth, offset: node.position?.start.offset ?? 0 });
    }
    node.children?.forEach(visit);
  };
  visit(root); return headings;
}
export const docsHeadings = (content: string) => assignHeadings(fromMarkdown(content) as DocNode);
export function remarkDocsHeadings() { return (tree: unknown) => { assignHeadings(tree as DocNode); }; }
export const docsPlainText = (content: string) => content.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`#*_|>]/g, ' ').replace(/\s+/g, ' ').trim();
