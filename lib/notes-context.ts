import { fromMarkdown } from 'mdast-util-from-markdown';
import type { JournalBlock } from './journal';
import { normalizeTags, type KnowledgeDocument } from './knowledge';

export interface NoteHeading { id: string; blockId: string; level: number; text: string; index: number }
export function noteOutline(blocks: JournalBlock[]): NoteHeading[] {
  const outline: NoteHeading[] = [];
  const textOf = (node: { value?: string; alt?: string; children?: unknown[] }): string => node.value ?? node.alt ?? (node.children ?? []).map((child) => textOf(child as Parameters<typeof textOf>[0])).join('');
  for (const block of blocks) {
    if (block.type !== 'text') continue;
    let index = 0;
    const walk = (node: { type: string; depth?: number; children?: unknown[] }) => {
      if (node.type === 'heading') { outline.push({ id: `${block.id}:${index}`, blockId: block.id, level: node.depth ?? 1, text: textOf(node) || 'Untitled heading', index }); index++; }
      for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0]);
    };
    walk(fromMarkdown(block.text));
  }
  return outline;
}

export function relatedDocuments(current: KnowledgeDocument, documents: KnowledgeDocument[]) {
  const tags = new Set(normalizeTags(current.tags));
  const linked = new Set([current.id, ...current.outgoing, ...documents.filter((doc) => doc.outgoing.includes(current.id)).map((doc) => doc.id)]);
  return documents.filter((doc) => !linked.has(doc.id)).map((document) => ({ document, sharedTags: normalizeTags(document.tags).filter((tag) => tags.has(tag)) }))
    .filter((item) => item.sharedTags.length > 0).sort((a, b) => b.sharedTags.length - a.sharedTags.length || a.document.title.localeCompare(b.document.title));
}

export const NOTES_SIDEBAR_MIN = 280;
export const NOTES_SIDEBAR_MAX = 520;
export const NOTES_SIDEBAR_DEFAULT = 340;
export function notesSidebarWidth(value: number) {
  return Number.isFinite(value) ? Math.min(NOTES_SIDEBAR_MAX, Math.max(NOTES_SIDEBAR_MIN, value)) : NOTES_SIDEBAR_DEFAULT;
}
