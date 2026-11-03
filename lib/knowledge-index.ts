import { and, arrayOverlaps, asc, desc, eq, gt, inArray, isNull, like, or, sql } from 'drizzle-orm';
import { db } from './db/client';
import { knowledgeDocumentIndex as catalog, knowledgeIndexDirty as dirty, knowledgeIndexState as state, knowledgeNotes, journalEntries, problemSolutionNotes, progress, problems, studyUnits, studyResources } from './db/schema';
import { blockSearchText, blockSearchFragments, type KnowledgeDocument, type DocumentKind } from './knowledge';
import { documentResolver, extractDocumentReferences, parseKnowledgeCursor, referenceKeys, sortKnowledgeDocuments, type DocumentReference, type KnowledgeDelta } from './knowledge-index-model';
import { plainToMarkdown } from './recall-presentation';
import type { JournalBlock } from './journal';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
interface SourceDocument { document: KnowledgeDocument; blocks: JournalBlock[] }
const numericIds = (ids: string[], prefix: string) => ids.filter((id) => id.startsWith(prefix)).map((id) => Number(id.slice(prefix.length))).filter((id) => Number.isSafeInteger(id) && id > 0);

/** Only requested source rows are read; graph/search requests never read block bodies. */
export async function readKnowledgeSources(tx: Transaction | typeof db, ids: string[]): Promise<SourceDocument[]> {
  const noteIds = ids.filter((id) => id.startsWith('note:')).map((id) => id.slice(5));
  const unitIds = ids.filter((id) => id.startsWith('study:')).map((id) => id.slice(6));
  const journalIds = numericIds(ids, 'journal:'), solutionIds = numericIds(ids, 'solution:'), problemIds = numericIds(ids, 'problem:'), progressIds = numericIds(ids, 'problem-note:');
  const [notes, journals, solutions, entries, units, problemNotes] = await Promise.all([
    noteIds.length ? tx.select().from(knowledgeNotes).where(and(inArray(knowledgeNotes.id, noteIds), isNull(knowledgeNotes.deletedAt))) : [],
    journalIds.length ? tx.select().from(journalEntries).where(and(inArray(journalEntries.id, journalIds), isNull(journalEntries.deletedAt))) : [],
    solutionIds.length ? tx.select({ id: problemSolutionNotes.problemId, blocks: problemSolutionNotes.blocks, updatedAt: problemSolutionNotes.updatedAt, title: problems.title, slug: problems.slug, tags: problems.patternTags }).from(problemSolutionNotes).innerJoin(problems, eq(problems.id, problemSolutionNotes.problemId)).where(inArray(problemSolutionNotes.problemId, solutionIds)) : [],
    problemIds.length ? tx.select({ id: problems.id, title: problems.title, slug: problems.slug, tags: problems.patternTags, description: problems.description }).from(problems).where(inArray(problems.id, problemIds)) : [],
    unitIds.length ? tx.select({ id: studyUnits.id, resourceId: studyUnits.resourceId, title: studyUnits.title, blocks: studyUnits.blocks, tags: studyUnits.tags, updatedAt: studyUnits.updatedAt, resourceTitle: studyResources.title, topic: studyResources.topic, topicId: studyResources.topicId }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId)).where(and(inArray(studyUnits.id, unitIds), isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt))) : [],
    progressIds.length ? tx.select({ id: progress.problemId, notes: progress.notes, format: progress.notesFormat, keyInsight: progress.keyInsight, commonMistake: progress.commonMistake, updatedAt: progress.updatedAt, title: problems.title, slug: problems.slug, tags: problems.patternTags }).from(progress).innerJoin(problems, eq(problems.id, progress.problemId)).where(inArray(progress.problemId, progressIds)) : [],
  ]);
  const create = (id: string, kind: DocumentKind, title: string, href: string, blocks: JournalBlock[], updatedAt = '', folder = '', tags: string[] = [], searchText = blockSearchText(blocks)): SourceDocument => ({ document: { id, kind, title, href, folder, tags, searchText, updatedAt, outgoing: [], unresolved: [] }, blocks });
  return [
    ...notes.map((row) => create(`note:${row.id}`, 'note', row.title, `/notes/${row.id}`, row.blocks, row.updatedAt.toISOString(), row.folder, row.tags)),
    ...journals.map((row) => create(`journal:${row.id}`, 'journal', row.title || `Journal · ${row.entryDate}`, `/journal/${row.id}`, row.blocks, row.updatedAt.toISOString(), '', row.tags)),
    ...solutions.map((row) => create(`solution:${row.id}`, 'solution', `${row.title} · Solution`, `/problems/${row.slug}/solve?tab=solution`, row.blocks, row.updatedAt.toISOString(), '', row.tags)),
    ...problemNotes.filter(row => [row.notes, row.keyInsight, row.commonMistake].some(text => text?.trim())).map(row => {
      const blocks: JournalBlock[] = [
        { id: 'problem', type: 'problem', problemId: row.id },
        ...([{ id: 'key-insight', title: 'Key insight', text: plainToMarkdown(row.keyInsight || '') },
          { id: 'common-mistake', title: 'Common mistake', text: plainToMarkdown(row.commonMistake || '') },
          { id: 'notes', title: 'Notes', text: row.format === 'markdown' ? row.notes || '' : plainToMarkdown(row.notes || '') }])
          .filter(block => block.text.trim()).map(block => ({ ...block, type: 'text' as const })),
      ];
      return create(`problem-note:${row.id}`, 'problem-note', `${row.title} · Problem notes`, `/problems/${row.slug}#problem-notes`, blocks, row.updatedAt.toISOString(), '', row.tags);
    }),
    ...entries.map((row) => create(`problem:${row.id}`, 'problem', row.title, `/problems/${row.slug}`, [], '', '', row.tags, row.description ?? '')),
    ...units.map((row) => create(`study:${row.id}`, 'study', `${row.resourceTitle} · ${row.title}`, `/study/${row.resourceId}?unit=${row.id}${row.topicId ? '&notes=material' : ''}`, row.blocks, row.updatedAt.toISOString(), '', row.tags, [blockSearchText(row.blocks), row.topic].filter(Boolean).join('\n'))),
  ];
}
function toDocument(row: Pick<typeof catalog.$inferSelect, 'id' | 'kind' | 'title' | 'href' | 'folder' | 'tags' | 'searchText' | 'sourceUpdatedAt' | 'outgoing' | 'unresolved'>, includeSearch = false): KnowledgeDocument {
  return { id: row.id, kind: row.kind as DocumentKind, title: row.title, href: row.href, folder: row.folder, tags: row.tags, searchText: includeSearch ? row.searchText : '', updatedAt: row.sourceUpdatedAt, outgoing: row.outgoing, unresolved: row.unresolved };
}
const identityKeys = (doc?: { id: string; href: string; title: string }) => doc ? [doc.id, doc.href, doc.title].map((value) => value.toLocaleLowerCase()) : [];
const bodyValues = (doc: KnowledgeDocument, references: DocumentReference[]) => ({ id: doc.id, kind: doc.kind, title: doc.title, href: doc.href, folder: doc.folder, tags: doc.tags, searchText: doc.searchText,
  normalizedText: `${doc.title} ${doc.searchText} ${doc.tags.join(' ')}`.toLocaleLowerCase(), references, referenceKeys: referenceKeys(references), sourceUpdatedAt: doc.updatedAt, deleted: false });

/** Publication is serialized: cursor revisions follow commit order, not sequence allocation order. */
export async function flushKnowledgeIndex(): Promise<void> {
  let remaining = true;
  while (remaining) remaining = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(734201, 1)`);
    const [versionState] = await tx.select().from(state).where(eq(state.id, 1));
    if (versionState && versionState.searchLocationsVersion < 2) {
      await tx.execute(sql`insert into knowledge_index_dirty (document_id, generation) select id, 1 from knowledge_document_index where not deleted on conflict (document_id) do update set generation = knowledge_index_dirty.generation + 1`);
      // Backfill in the reader that understands problem notes. An older running
      // app can consume migration-enqueued IDs without knowing their source.
      await tx.execute(sql`insert into knowledge_index_dirty (document_id, generation) select 'problem-note:' || problem_id, 1 from progress on conflict (document_id) do update set generation = knowledge_index_dirty.generation + 1`);
      await tx.update(state).set({ searchLocationsVersion: 2 }).where(eq(state.id, 1));
    }
    const queue = await tx.select().from(dirty).limit(500);
    if (!queue.length) return false;
    const currentState = versionState;
    if (!currentState) throw new Error('Knowledge index migration has not been applied.');
    const revision = currentState.revision + BigInt(1);
    const ids = queue.map((item) => item.documentId);
    const previous = new Map((await tx.select().from(catalog).where(inArray(catalog.id, ids))).map((row) => [row.id, row]));
    const sources = new Map((await readKnowledgeSources(tx, ids)).map((source) => [source.document.id, source]));
    const changedIds = new Set<string>(), changedKeys = new Set<string>(), referenceChanges = new Set<string>();
    for (const id of ids) {
      const old = previous.get(id), source = sources.get(id);
      if (!source) {
        if (!old || old.deleted) continue;
        await tx.update(catalog).set({ deleted: true, searchText: '', normalizedText: '', searchFragments: [], references: [], referenceKeys: [], outgoing: [], unresolved: [], revision }).where(eq(catalog.id, id));
        identityKeys(old).forEach((key) => changedKeys.add(key));
        changedIds.add(id);
        continue;
      }
      const references = extractDocumentReferences(source.blocks);
      const next = { ...bodyValues(source.document, references), searchFragments: blockSearchFragments(source.blocks) };
      const same = old && !old.deleted && Object.entries(next).every(([key, value]) => JSON.stringify(old[key as keyof typeof old]) === JSON.stringify(value));
      if (same) continue;
      await tx.insert(catalog).values({ ...next, revision }).onConflictDoUpdate({ target: catalog.id, set: { ...next, revision } });
      changedIds.add(id);
      if (!old || old.deleted || JSON.stringify(old.references) !== JSON.stringify(references)) referenceChanges.add(id);
      if (!old || old.deleted || old.title !== next.title || old.href !== next.href) [...identityKeys(old), ...identityKeys(next)].forEach((key) => changedKeys.add(key));
    }
    const affected = new Set(referenceChanges);
    if (changedKeys.size) {
      const dependents = await tx.select({ id: catalog.id }).from(catalog).where(and(eq(catalog.deleted, false), arrayOverlaps(catalog.referenceKeys, [...changedKeys])));
      dependents.forEach((row) => affected.add(row.id));
    }
    if (affected.size) {
      const headers = await readHeaders(tx);
      const resolve = documentResolver(headers);
      const rows = await tx.select({ id: catalog.id, references: catalog.references, outgoing: catalog.outgoing, unresolved: catalog.unresolved }).from(catalog).where(and(eq(catalog.deleted, false), inArray(catalog.id, [...affected])));
      for (const row of rows) {
        const links = resolve(row.references, row.id);
        if (JSON.stringify(links.outgoing) !== JSON.stringify(row.outgoing) || JSON.stringify(links.unresolved) !== JSON.stringify(row.unresolved)) {
          await tx.update(catalog).set({ ...links, revision }).where(eq(catalog.id, row.id));
          changedIds.add(row.id);
        }
      }
    }
    if (changedIds.size) await tx.update(state).set({ revision }).where(eq(state.id, 1));
    await tx.delete(dirty).where(or(...queue.map((item) => and(eq(dirty.documentId, item.documentId), eq(dirty.generation, item.generation)))));
    return (await tx.select({ id: dirty.documentId }).from(dirty).limit(1)).length > 0;
  });
}

async function readHeaders(tx: Transaction | typeof db): Promise<KnowledgeDocument[]> {
  const rows = await tx.select({ id: catalog.id, kind: catalog.kind, title: catalog.title, href: catalog.href, folder: catalog.folder, tags: catalog.tags, updatedAt: catalog.sourceUpdatedAt }).from(catalog).where(eq(catalog.deleted, false));
  return rows.map((row) => ({ ...row, kind: row.kind as DocumentKind, searchText: '', outgoing: [], unresolved: [] }));
}
export async function getKnowledgeHeaders() { await flushKnowledgeIndex(); return readHeaders(db); }

export async function knowledgeSnapshot(after?: string | null, includeSearch = false): Promise<KnowledgeDelta> {
  await flushKnowledgeIndex();
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(state).where(eq(state.id, 1));
    if (!current) throw new Error('Knowledge index migration has not been applied.');
    const cursor = parseKnowledgeCursor(after);
    const reset = !cursor || cursor.epoch !== current.epoch || cursor.revision > current.revision;
    const rows = await tx.select({ id: catalog.id, kind: catalog.kind, title: catalog.title, href: catalog.href, folder: catalog.folder, tags: catalog.tags, searchText: includeSearch ? catalog.searchText : sql<string>`''`, sourceUpdatedAt: catalog.sourceUpdatedAt, outgoing: catalog.outgoing, unresolved: catalog.unresolved, deleted: catalog.deleted }).from(catalog).where(reset ? eq(catalog.deleted, false) : gt(catalog.revision, cursor.revision));
    return { cursor: `${current.epoch}.${current.revision}`, reset, documents: sortKnowledgeDocuments(rows.filter((row) => !row.deleted).map((row) => toDocument(row, includeSearch))), removed: rows.filter((row) => row.deleted).map((row) => row.id) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export async function searchKnowledge(query: string): Promise<string[]> {
  await flushKnowledgeIndex();
  const pattern = '%' + query.trim().toLocaleLowerCase().replace(/[\\%_]/g, '\\$&') + '%';
  const rows = await db.select({ id: catalog.id }).from(catalog).where(and(eq(catalog.deleted, false), like(catalog.normalizedText, pattern)));
  return rows.map((row) => row.id);
}

/** Bounded metadata/snippets for the global switcher; never returns document bodies or image bytes. */
export async function searchKnowledgeResults(query: string, kind?: DocumentKind): Promise<import('./global-search').GlobalSearchResult[]> {
  await flushKnowledgeIndex();
  const text = query.trim().toLocaleLowerCase();
  const escaped = text.replace(/[\\%_]/g, '\\$&');
  const rank = sql<number>`case when lower(${catalog.title}) = ${text} then 0 when lower(${catalog.title}) like ${escaped + '%'} then 1 when lower(${catalog.title}) like ${'%' + escaped + '%'} then 2 else 3 end`;
  const rows = await db.select({ id: catalog.id, title: catalog.title, kind: catalog.kind, href: catalog.href, folder: catalog.folder, tags: catalog.tags, updatedAt: catalog.sourceUpdatedAt,
    blockId: text ? sql<string | null>`(select fragment->>'id' from jsonb_array_elements(${catalog.searchFragments}) fragment where strpos(lower(substring(${catalog.searchText} from (fragment->>'start')::int for (fragment->>'length')::int)), ${text}) > 0 limit 1)` : sql<null>`null`,
    snippet: sql<string>`substring(${catalog.searchText} from greatest(1, strpos(lower(${catalog.searchText}), ${text}) - 60) for 200)` })
    .from(catalog).where(and(eq(catalog.deleted, false), kind ? eq(catalog.kind, kind) : undefined, text ? like(catalog.normalizedText, '%' + escaped + '%') : undefined))
    .orderBy(...(text ? [rank] : []), desc(catalog.sourceUpdatedAt), asc(catalog.title), asc(catalog.id)).limit(text ? 20 : 8);
  return rows.map(({ blockId, ...row }) => ({ ...row, href: blockId && row.kind !== 'problem-note' ? `${row.href}${row.href.includes('?') ? '&' : '?'}focus=${encodeURIComponent(`block:${blockId}`)}` : row.href,
    kind: row.kind as DocumentKind, snippet: (row.kind === 'problem' ? row.snippet.replace(/<[^>]*>/g, ' ') : row.snippet).replace(/\s+/g, ' ').trim() }));
}

export async function wikiSourceIds(targets?: string[]): Promise<string[]> {
  await flushKnowledgeIndex();
  const rows = await db.select({ id: catalog.id }).from(catalog).where(and(eq(catalog.deleted, false),
    sql`jsonb_path_exists(${catalog.references}, '$[*] ? (@.kind == "wiki")')`,
    targets?.length ? arrayOverlaps(catalog.referenceKeys, targets.map((target) => target.toLocaleLowerCase())) : undefined));
  return rows.map((row) => row.id);
}
