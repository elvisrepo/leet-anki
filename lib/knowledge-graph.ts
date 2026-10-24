import { localDocuments, type KnowledgeDocument } from './knowledge';

export interface KnowledgeEdge { id: string; source: string; target: string; bidirectional: boolean }

/** One visual edge per pair; a backlink is derived, never a second authored link. */
export function knowledgeEdges(documents: KnowledgeDocument[]): KnowledgeEdge[] {
  const ids = new Set(documents.map((doc) => doc.id));
  const pairs = new Map<string, KnowledgeEdge>();
  for (const doc of documents) for (const target of doc.outgoing) {
    if (target === doc.id || !ids.has(target)) continue;
    const id = JSON.stringify([doc.id, target].sort());
    const existing = pairs.get(id);
    if (existing) {
      if (existing.source === target) existing.bidirectional = true;
    } else pairs.set(id, { id, source: doc.id, target, bidirectional: false });
  }
  return [...pairs.values()];
}

export function graphDocuments(documents: KnowledgeDocument[], candidates: KnowledgeDocument[], options: {
  showAllProblems?: boolean; hideIsolated?: boolean; focusId?: string;
} = {}): KnowledgeDocument[] {
  const visibleIds = new Set(candidates.map((doc) => doc.id));
  const referenced = new Set(documents.flatMap((doc) => doc.outgoing));
  const scoped = options.focusId ? localDocuments(documents, options.focusId) : documents;
  const selected = scoped.filter((doc) =>
    (visibleIds.has(doc.id) || doc.id === options.focusId)
    && (doc.kind !== 'problem' || options.showAllProblems || referenced.has(doc.id) || doc.id === options.focusId));
  if (!options.hideIsolated) return selected;
  const connected = new Set(knowledgeEdges(selected).flatMap((edge) => [edge.source, edge.target]));
  return selected.filter((doc) => connected.has(doc.id));
}
