import { posix } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { readDrawingScene } from './excalidraw-scene';
import { linkWikiMarkdown, type KnowledgeDocument } from './knowledge';
import type { JournalBlock } from './journal';

export interface MarkdownDocument {
  id: string;
  kind: 'note' | 'journal';
  title: string;
  folder: string;
  tags: string[];
  blocks: JournalBlock[];
  createdAt: string;
  updatedAt: string;
  entryDate?: string;
}
export interface MarkdownFile { path: string; text: string }
export function safeExportName(value: string): string {
  const name = value.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f#%\[\]]/g, '-').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80).replace(/[ .]+$/g, '') || 'Untitled';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? `_${name}` : name;
}
export function markdownDocumentPath(doc: MarkdownDocument): string {
  const folder = doc.kind === 'note' ? ['Notes', ...doc.folder.split('/').filter(Boolean).map(safeExportName)] : ['Journal'];
  // The full stable ID prevents collisions, including case-insensitive filesystems.
  const id = Buffer.from(doc.id).toString('hex');
  return [...folder, `${safeExportName(doc.title)}--${doc.kind}-${id}.md`].join('/');
}
const label = (text: string) => text.replace(/[\\[\]`*_<>#]/g, '\\$&').replace(/\r?\n/g, ' ');
const relative = (from: string, to: string) => posix.relative(posix.dirname(from), to).split('/').map(encodeURIComponent).join('/');

/** Parse positions so fenced/inline code and escaped Markdown remain untouched. */
export function rewriteMarkdown(markdown: string, resolve: (url: string) => string): string {
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (node: ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>['children'][number]) => {
    if (('url' in node) && ['link', 'image', 'definition'].includes(node.type) && node.position) {
      const url = resolve(node.url);
      if (url !== node.url) {
        const start = node.position.start.offset!, end = node.position.end.offset!;
        const source = markdown.slice(start, end);
        const title = 'title' in node && node.title ? ` ${JSON.stringify(node.title)}` : '';
        let close = source.startsWith('!') ? 2 : 1, depth = 1;
        for (; close < source.length; close++) {
          if (source[close] === '\\') { close++; continue; }
          if (source[close] === '[') depth++;
          if (source[close] === ']' && --depth === 0) break;
        }
        let prefix = node.type === 'definition' ? source.slice(0, source.indexOf(']:') + 2) : source.slice(0, close + 1);
        // An image can be the label of a link; export its destination too.
        if (node.type === 'link') prefix = `[${rewriteMarkdown(prefix.slice(1, -1), resolve)}]`;
        edits.push({ start, end, text: node.type === 'definition' ? `${prefix} <${url}>${title}` : `${prefix}(<${url}>${title})` });
        return;
      }
    }
    if ('children' in node) for (const child of node.children) visit(child);
  };
  visit(fromMarkdown(markdown));
  for (const edit of edits.sort((a, b) => b.start - a.start)) markdown = markdown.slice(0, edit.start) + edit.text + markdown.slice(edit.end);
  return markdown;
}

export function referencedExportAssets(documents: MarkdownDocument[]): number[] {
  const ids = new Set<number>();
  for (const doc of documents) for (const block of doc.blocks) {
    if (block.type === 'image') ids.add(block.assetId);
    if (block.type === 'text') rewriteMarkdown(block.text, (url) => {
      const match = /^\/api\/assets\/(\d+)(?:[?#].*)?$/.exec(url);
      if (match) ids.add(Number(match[1]));
      return url;
    });
  }
  return [...ids];
}

export function renderMarkdownDocument(doc: MarkdownDocument, paths: Map<string, string>, assets: Map<number, string>, catalog: KnowledgeDocument[], origin: string, problems: Map<number, { title: string; slug: string; leetcodeUrl: string }>): MarkdownFile[] {
  const path = paths.get(`${doc.kind}:${doc.id}`)!;
  const files: MarkdownFile[] = [];
  const resolve = (url: string) => {
    const asset = /^\/api\/assets\/(\d+)(?:[?#].*)?$/.exec(url);
    if (asset) {
      const target = assets.get(Number(asset[1]));
      if (!target) throw new Error(`Missing image ${asset[1]} in ${doc.title}.`);
      return relative(path, target);
    }
    const destination = /^\/(notes|journal)\/([^/?#]+)(.*)$/.exec(url);
    if (destination) {
      let decoded: string;
      try { decoded = decodeURIComponent(destination[2]); } catch { return new URL(url, origin).href; }
      const id = `${destination[1] === 'notes' ? 'note' : 'journal'}:${decoded}`;
      const target = paths.get(id);
      if (target) return relative(path, target) + new URL(url, origin).hash;
    }
    return url.startsWith('/') && !url.startsWith('//') ? new URL(url, origin).href : url;
  };
  const sections = doc.blocks.map((block, index) => {
    const heading = block.title ? `## ${label(block.title)}\n\n` : '';
    let content = '';
    switch (block.type) {
      case 'text': content = rewriteMarkdown(linkWikiMarkdown(block.text, catalog), resolve); break;
      case 'code': {
        const fence = '`'.repeat(Math.max(3, ...[...block.code.matchAll(/`+/g)].map((match) => match[0].length + 1)));
        content = `${fence}${block.language.replace(/[^a-zA-Z0-9_+-]/g, '')}\n${block.code}\n${fence}`; break;
      }
      case 'image': content = `![${label(block.title || 'Image')}](<${resolve(`/api/assets/${block.assetId}`)}>)`; break;
      case 'embed': content = `[${label(block.title || 'Video')}](<${block.url.replace(/[<>\r\n]/g, encodeURIComponent)}>)`; break;
      case 'problem': {
        const problem = problems.get(block.problemId);
        content = `[${label(problem?.title || `Problem ${block.problemId}`)}](<${problem?.leetcodeUrl || new URL(problem ? `/problems/${encodeURIComponent(problem.slug)}` : `/problems`, origin).href}>)`; break;
      }
      case 'board': {
        const scene = readDrawingScene(block.scene);
        for (const element of scene.elements) {
          const image = element as { type?: string; isDeleted?: boolean; fileId?: string };
          if (image.type === 'image' && !image.isDeleted && image.fileId && !scene.files[image.fileId]?.dataURL?.startsWith('data:image/')) throw new Error(`Drawing ${index + 1} in ${doc.title} is missing an embedded image.`);
        }
        const attachment = `attachments/${Buffer.from(`${doc.kind}:${doc.id}`).toString('hex')}-drawing-${index + 1}.excalidraw`;
        files.push({ path: attachment, text: JSON.stringify(scene) });
        content = `[${label(block.title || 'Drawing')}](<${relative(path, attachment)}>)`; break;
      }
    }
    return heading + content;
  });
  const metadata = { title: doc.title, type: doc.kind, tags: doc.tags, created: doc.createdAt, updated: doc.updatedAt, ...(doc.entryDate ? { date: doc.entryDate } : {}), ...(doc.folder ? { folder: doc.folder } : {}) };
  const frontmatter = Object.entries(metadata).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n');
  files.unshift({ path, text: `---\n${frontmatter}\n---\n\n# ${label(doc.title)}\n\n${sections.join('\n\n')}\n` });
  return files;
}
