import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './db/client';
import { journalEntries, knowledgeNotes, knowledgeFolders, problems, problemSolutionNotes } from './db/schema';
import { blockSearchText, documentLinks, linkWikiMarkdown, type KnowledgeDocument } from './knowledge';
import type { JournalBlock } from './journal';

export interface KnowledgeNote {
  id: string; title: string; folder: string; tags: string[]; blocks: JournalBlock[]; updatedAt: string; createdAt?: string;
}

export async function getKnowledgeNote(id: string): Promise<KnowledgeNote | null> {
  const [row] = await db.select().from(knowledgeNotes).where(eq(knowledgeNotes.id, id));
  return row ? { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() } : null;
}

/** Existing journals and solutions participate directly; their content is never duplicated. */
export async function getKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  const [notes, journals, solutions, catalog] = await Promise.all([
    db.select().from(knowledgeNotes).orderBy(desc(knowledgeNotes.updatedAt)),
    db.select().from(journalEntries).orderBy(desc(journalEntries.updatedAt)),
    db.select({ problemId: problemSolutionNotes.problemId, blocks: problemSolutionNotes.blocks, updatedAt: problemSolutionNotes.updatedAt, title: problems.title, slug: problems.slug, tags: problems.patternTags }).from(problemSolutionNotes).innerJoin(problems, eq(problemSolutionNotes.problemId, problems.id)),
    db.select({ id: problems.id, title: problems.title, slug: problems.slug, tags: problems.patternTags, description: problems.description }).from(problems),
  ]);
  const sources: { document: KnowledgeDocument; blocks: JournalBlock[] }[] = [
    ...notes.map((note) => ({ document: { id: `note:${note.id}`, title: note.title, kind: 'note' as const, href: `/notes/${note.id}`, folder: note.folder, tags: note.tags, searchText: blockSearchText(note.blocks), updatedAt: note.updatedAt.toISOString(), outgoing: [], unresolved: [] }, blocks: note.blocks })),
    ...journals.map((entry) => ({ document: { id: `journal:${entry.id}`, title: entry.title || `Journal · ${entry.entryDate}`, kind: 'journal' as const, href: `/journal/${entry.id}`, folder: '', tags: [], searchText: blockSearchText(entry.blocks), updatedAt: entry.updatedAt.toISOString(), outgoing: [], unresolved: [] }, blocks: entry.blocks })),
    ...solutions.map((entry) => ({ document: { id: `solution:${entry.problemId}`, title: `${entry.title} · Solution`, kind: 'solution' as const, href: `/problems/${entry.slug}/solve?tab=solution`, folder: '', tags: entry.tags, searchText: blockSearchText(entry.blocks), updatedAt: entry.updatedAt.toISOString(), outgoing: [], unresolved: [] }, blocks: entry.blocks })),
    ...catalog.map((problem) => ({ document: { id: `problem:${problem.id}`, title: problem.title, kind: 'problem' as const, href: `/problems/${problem.slug}`, folder: '', tags: problem.tags, searchText: problem.description ?? '', updatedAt: '', outgoing: [], unresolved: [] }, blocks: [] })),
  ];
  const documents = sources.map((source) => source.document);
  return sources.map(({ document, blocks }) => {
    const links = documentLinks(blocks, documents);
    return { ...document, ...links, outgoing: [...new Set([...document.outgoing, ...links.outgoing])].filter((id) => id !== document.id) };
  });
}

export async function canonicalizeDocumentBlocks(blocks: JournalBlock[]): Promise<JournalBlock[]> {
  if (!blocks.some((block) => block.type === 'text' && block.text.includes('[['))) return blocks;
  const documents = await getKnowledgeDocuments();
  return blocks.map((block) => block.type === 'text' ? { ...block, text: linkWikiMarkdown(block.text, documents) } : block);
}

export async function getKnowledgeFolders(): Promise<string[]> {
  const rows = await db.select().from(knowledgeFolders).orderBy(asc(knowledgeFolders.path));
  return rows.map((row) => row.path);
}

/** Pin newly resolved and incoming wiki links before a create/rename changes title lookup. */
export async function pinWikiReferences(): Promise<void> {
  const documents = await getKnowledgeDocuments();
  const collections = [knowledgeNotes, journalEntries, problemSolutionNotes] as const;
  for (const table of collections) {
    const rows = await db.select().from(table);
    for (const row of rows) {
      if (!row.blocks.some((block) => block.type === 'text' && block.text.includes('[['))) continue;
      const blocks = row.blocks.map((block) => block.type === 'text' ? { ...block, text: linkWikiMarkdown(block.text, documents) } : block);
      if (JSON.stringify(blocks) === JSON.stringify(row.blocks)) continue;
      // The old block value guards against overwriting a concurrent autosave.
      const idColumn = 'problemId' in table ? table.problemId : table.id;
      const id = 'problemId' in row ? row.problemId : row.id;
      await db.update(table).set({ blocks }).where(and(eq(idColumn, id), eq(table.blocks, row.blocks)));
    }
  }
}
