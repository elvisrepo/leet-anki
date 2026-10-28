import { fromMarkdown } from 'mdast-util-from-markdown';
/** Only rewrite parsed Markdown destinations, never examples inside code or plain text. */
export function recallAssetReferences(text: string) {
  const refs: { id: number; start: number; end: number }[] = [];
  const visit = (node: ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>['children'][number]) => {
    if ('url' in node && node.position && ['image', 'link', 'definition'].includes(node.type)) {
      const match = /^\/api\/assets\/(\d+)(?:[?#].*)?$/.exec(node.url);
      if (match) {
        const start = node.position.start.offset!, end = node.position.end.offset!;
        const offset = text.slice(start, end).lastIndexOf(`/api/assets/${match[1]}`);
        if (offset >= 0) refs.push({ id: Number(match[1]), start: start + offset, end: start + offset + `/api/assets/${match[1]}`.length });
      }
    }
    if ('children' in node) for (const child of node.children) visit(child);
  };
  visit(fromMarkdown(text)); return refs;
}
export function remapRecallImages(text: string, assets: Map<number, number>) {
  for (const ref of recallAssetReferences(text).sort((a, b) => b.start - a.start)) {
    const id = assets.get(ref.id);
    if (id !== undefined) text = text.slice(0, ref.start) + `/api/assets/${id}` + text.slice(ref.end);
  }
  return text;
}
