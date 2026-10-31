interface HtmlNode { type: string; value?: string; tagName?: string; children?: HtmlNode[]; properties?: Record<string, unknown> }
/** Only the exact line-break tag emitted by table serialization is supported. */
export function rehypeNotebookBreaks() {
  return (tree: HtmlNode) => {
    function visit(node: HtmlNode) {
      if (!node.children || node.tagName === 'code' || node.tagName === 'pre') return;
      node.children = node.children.map(child => {
        if (child.type === 'raw' && child.value === '<br>') return { type: 'element', tagName: 'br', properties: {}, children: [] };
        visit(child); return child;
      });
    }
    visit(tree);
  };
}
