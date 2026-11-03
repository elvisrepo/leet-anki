import { fromMarkdown } from 'mdast-util-from-markdown';
import type { JournalBlock } from './journal';

export type DocumentKind = 'note' | 'journal' | 'solution' | 'problem' | 'problem-note' | 'study';
export interface KnowledgeDocument {
  id: string;
  title: string;
  kind: DocumentKind;
  href: string;
  folder: string;
  tags: string[];
  searchText: string;
  updatedAt: string;
  outgoing: string[];
  unresolved: string[];
}
export interface WikiReference { start: number; end: number; target: string; label: string }

/** Parse Markdown first so references in code, escaped text, and existing links stay literal. */
export function wikiReferences(markdown: string): WikiReference[] {
  const result: WikiReference[] = [];
  const walk = (node: { type: string; position?: { start: { offset?: number }; end: { offset?: number } }; children?: unknown[] }) => {
    if (['code', 'inlineCode', 'link', 'linkReference', 'image', 'html'].includes(node.type)) return;
    if (node.type === 'text' && node.position) {
      const offset = node.position.start.offset ?? 0;
      const source = markdown.slice(offset, node.position.end.offset);
      for (const match of source.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
        const i = match.index!;
        const backslashes = /\\*$/.exec(source.slice(0, i))?.[0].length ?? 0;
        if (backslashes % 2) continue;
        const [target, ...alias] = match[1].split('|');
        if (target.trim()) result.push({ start: offset + i, end: offset + i + match[0].length, target: target.trim(), label: alias.join('|').trim() || target.trim() });
      }
    }
    for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0]);
  };
  walk(fromMarkdown(markdown));
  return result;
}

export function resolveDocument(target: string, documents: KnowledgeDocument[]): KnowledgeDocument | undefined {
  const exact = documents.find((doc) => doc.id === target || doc.href === target);
  if (exact) return exact;
  const matches = documents.filter((doc) => doc.title.toLocaleLowerCase() === target.trim().toLocaleLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}

/** Store stable URLs, so renames don't break connections or exported Markdown links. */
export function linkWikiMarkdown(markdown: string, documents: KnowledgeDocument[]): string {
  let result = markdown;
  for (const ref of wikiReferences(markdown).reverse()) {
    const doc = resolveDocument(ref.target, documents);
    if (!doc) continue;
    const label = ref.label.replace(/[\\[\]]/g, '\\$&');
    result = result.slice(0, ref.start) + `[${label}](<${doc.href}>)` + result.slice(ref.end);
  }
  return result;
}

/** Page/timestamp references still point to the same chapter document in the link graph. */
export function canonicalDocumentHref(href: string): string {
  if (!href.startsWith('/study/')) return href;
  try { const url = new URL(href, 'http://study.local'); const unit = url.searchParams.get('unit'); return unit ? `${url.pathname}?unit=${encodeURIComponent(unit)}` : url.pathname; } catch { return href; }
}

export function documentLinks(blocks: JournalBlock[], documents: KnowledgeDocument[]): { outgoing: string[]; unresolved: string[] } {
  const outgoing = new Set<string>();
  const unresolved = new Set<string>();
  const byHref = new Map(documents.map((doc) => [doc.href, doc.id]));
  for (const block of blocks) {
    if (block.type === 'problem') { outgoing.add(`problem:${block.problemId}`); continue; }
    if (block.type !== 'text') continue;
    for (const ref of wikiReferences(block.text)) {
      const doc = resolveDocument(ref.target, documents);
      if (doc) outgoing.add(doc.id); else unresolved.add(ref.target);
    }
    const walk = (node: { type: string; url?: string; children?: unknown[] }) => {
      if (node.type === 'link' && node.url) {
        if (byHref.has(canonicalDocumentHref(node.url))) outgoing.add(byHref.get(canonicalDocumentHref(node.url))!);
        else if (/^\/(notes|journal|problems|study)\//.test(node.url)) unresolved.add(node.url);
      }
      for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0]);
    };
    walk(fromMarkdown(block.text));
  }
  return { outgoing: [...outgoing].filter((id) => documents.some((doc) => doc.id === id)), unresolved: [...unresolved] };
}

export function blockSearchText(blocks: JournalBlock[]): string {
  return blocks.flatMap((block) => [...(block.title ? [block.title] : []), ...(block.type === 'text' ? [block.text] : block.type === 'code' ? [block.code] : [])]).join('\n');
}
/** Character offsets into searchText (PostgreSQL counts Unicode code points). */
export function blockSearchFragments(blocks: JournalBlock[]) {
  let start = 1;
  const fragments: { id: string; start: number; length: number }[] = [];
  for (const block of blocks) {
    if (!block.title && block.type !== 'text' && block.type !== 'code') continue;
    const length = [...blockSearchText([block])].length;
    if (length) fragments.push({ id: block.id, start, length });
    start += length + 1;
  }
  return fragments;
}

export function normalizeFolder(value: string): string {
  const path = value.trim().replace(/\\/g, '/').split('/').map((part) => part.trim()).filter(Boolean);
  if (path.some((part) => part === '.' || part === '..' || /[\x00-\x1f]/.test(part)) || path.join('/').length > 200) throw new Error('Choose a folder path under 200 characters without . or .. segments.');
  return path.join('/');
}

export function normalizeTags(value: string[]): string[] {
  return [...new Set(value.map((tag) => tag.trim().replace(/^#+/, '').toLocaleLowerCase()).filter(Boolean))].slice(0, 30).map((tag) => tag.slice(0, 50));
}

export function localDocuments(documents: KnowledgeDocument[], focus: string): KnowledgeDocument[] {
  const current = documents.find((doc) => doc.id === focus);
  if (!current) return [];
  const ids = new Set([focus, ...current.outgoing, ...documents.filter((doc) => doc.outgoing.includes(focus)).map((doc) => doc.id)]);
  return documents.filter((doc) => ids.has(doc.id));
}
