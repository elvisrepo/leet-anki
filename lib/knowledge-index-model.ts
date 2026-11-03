import { fromMarkdown } from 'mdast-util-from-markdown';
import { canonicalDocumentHref, wikiReferences, type KnowledgeDocument } from './knowledge';
import type { JournalBlock } from './journal';

export interface DocumentReference { kind: 'wiki' | 'href' | 'problem'; target: string }
export interface KnowledgeDelta { cursor: string; reset: boolean; documents: KnowledgeDocument[]; removed: string[] }
export function referenceKeys(references: DocumentReference[]): string[] {
  return [...new Set(references.map((ref) => ref.target.toLocaleLowerCase()))].sort();
}
export function extractDocumentReferences(blocks: JournalBlock[]): DocumentReference[] {
  const refs = new Map<string, DocumentReference>();
  const add = (kind: DocumentReference['kind'], target: string) => refs.set(JSON.stringify([kind, target]), { kind, target });
  for (const block of blocks) {
    if (block.type === 'problem') add('problem', `problem:${block.problemId}`);
    if (block.type !== 'text') continue;
    for (const ref of wikiReferences(block.text)) add('wiki', ref.target);
    const walk = (node: { type: string; url?: string; children?: unknown[] }) => {
      if (node.type === 'link' && node.url && /^\/(notes|journal|problems|study)\//.test(node.url)) add('href', canonicalDocumentHref(node.url));
      for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0]);
    };
    walk(fromMarkdown(block.text));
  }
  return [...refs.values()];
}
export function documentResolver(documents: KnowledgeDocument[]) {
  const byId = new Map(documents.map((doc) => [doc.id, doc]));
  const byHref = new Map(documents.map((doc) => [doc.href, doc]));
  const byTitle = new Map<string, KnowledgeDocument[]>();
  for (const doc of documents) {
    const key = doc.title.toLocaleLowerCase();
    byTitle.set(key, [...(byTitle.get(key) ?? []), doc]);
  }
  return (references: DocumentReference[], sourceId?: string) => {
    const outgoing = new Set<string>(), unresolved = new Set<string>();
    for (const ref of references) {
      let target: KnowledgeDocument | undefined;
      if (ref.kind === 'problem') target = byId.get(ref.target);
      else if (ref.kind === 'href') target = byHref.get(ref.target);
      else {
        const candidates = byTitle.get(ref.target.trim().toLocaleLowerCase());
        target = byId.get(ref.target) ?? byHref.get(ref.target) ?? (candidates?.length === 1 ? candidates[0] : undefined);
      }
      if (target && target.id !== sourceId) outgoing.add(target.id);
      else if (!target && ref.kind !== 'problem') unresolved.add(ref.target);
    }
    return { outgoing: [...outgoing].sort(), unresolved: [...unresolved].sort() };
  };
}
export function parseKnowledgeCursor(cursor?: string | null) {
  const match = cursor?.match(/^([a-f0-9-]{36})\.(\d{1,30})$/i);
  return match ? { epoch: match[1], revision: BigInt(match[2]) } : null;
}
export function sortKnowledgeDocuments(documents: KnowledgeDocument[]): KnowledgeDocument[] {
  const order = { note: 0, journal: 1, solution: 2, 'problem-note': 2, problem: 3, study: 4 };
  return documents.sort((a, b) => order[a.kind] - order[b.kind] || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}
/** Keep object identities for documents untouched by a delta. */
export function applyKnowledgeDelta(previous: KnowledgeDocument[], delta: KnowledgeDelta): KnowledgeDocument[] {
  if (!delta.reset && !delta.removed.length && !delta.documents.length) return previous;
  const map = new Map((delta.reset ? [] : previous).map((doc) => [doc.id, doc]));
  for (const id of delta.removed) map.delete(id);
  for (const doc of delta.documents) map.set(doc.id, doc);
  return sortKnowledgeDocuments([...map.values()]);
}
