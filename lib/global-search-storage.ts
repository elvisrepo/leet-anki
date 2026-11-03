import { and, desc, eq, isNull, like, sql, type SQL } from 'drizzle-orm';
import { db } from './db/client';
import { searchKnowledgeResults } from './knowledge-index';
import { studyResources, studyUnits, studyAnnotations, recallCards, learningMistakes, problems, problemCode } from './db/schema';
import { searchFocus, type GlobalSearchKind, type GlobalSearchResult } from './global-search';
import type { DocumentKind } from './knowledge';
import { MISTAKE_CATEGORIES } from './mistakes';

const documents = new Set(['note', 'journal', 'study', 'problem', 'solution', 'problem-note']);
const clean = (text: string) => text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
export async function searchEverything(query: string, kind?: GlobalSearchKind): Promise<GlobalSearchResult[]> {
  const text = query.trim().toLocaleLowerCase(), pattern = '%' + text.replace(/[\\%_]/g, '\\$&') + '%';
  const matched = (value: SQL) => text ? like(sql`lower(${value})`, pattern) : undefined;
  const snippet = (value: SQL) => sql<string>`substring(${value} from greatest(1, strpos(lower(${value}), ${text}) - 60) for 200)`;
  const titleRank = (value: SQL) => sql`case when lower(${value}) = ${text} then 0 when lower(${value}) like ${pattern.slice(1)} then 1 when lower(${value}) like ${pattern} then 2 else 3 end`;
  const liveTopic = sql`not exists (select 1 from study_resources parent where parent.id = ${studyResources.topicId} and parent.deleted_at is not null)`;
  const limit = text ? 20 : 8;
  const wants = (...types: GlobalSearchKind[]) => !kind || types.includes(kind);
  const [docs, resources, highlights, cards, mistakes, code] = await Promise.all([
    !kind || documents.has(kind) ? searchKnowledgeResults(query, kind as DocumentKind | undefined) : [],
    wants('topic', 'material') ? db.select({ id: studyResources.id, title: studyResources.title, kind: studyResources.kind, topic: studyResources.topic,
      unit: studyUnits.id, page: studyUnits.lastPage, seconds: studyUnits.lastSeconds, video: studyUnits.lastVideoId,
      snippet: snippet(sql`${studyResources.description} || ' ' || coalesce(${studyResources.sourceUrl}, '')`), updatedAt: studyResources.createdAt }).from(studyResources).leftJoin(studyUnits, and(eq(studyUnits.id, studyResources.lastUnitId), isNull(studyUnits.deletedAt)))
      .where(and(isNull(studyResources.deletedAt), liveTopic, kind === 'topic' ? eq(studyResources.kind, 'topic') : kind === 'material' ? sql`${studyResources.kind} <> 'topic'` : undefined,
        matched(sql`${studyResources.title} || ' ' || ${studyResources.topic} || ' ' || ${studyResources.description} || ' ' || coalesce(${studyResources.sourceUrl}, '')`)))
      .orderBy(titleRank(sql`${studyResources.title}`), desc(studyResources.createdAt), studyResources.id).limit(limit) : [],
    wants('highlight') ? db.select({ id: studyAnnotations.id, text: sql<string>`left(${studyAnnotations.text}, 160)`, resource: studyResources.id, resourceTitle: studyResources.title, unit: studyUnits.id, page: studyAnnotations.page, snippet: snippet(sql`${studyAnnotations.text} || ' ' || ${studyAnnotations.comment}`), updatedAt: studyAnnotations.createdAt }).from(studyAnnotations)
      .innerJoin(studyResources, eq(studyResources.id, studyAnnotations.resourceId)).innerJoin(studyUnits, eq(studyUnits.id, studyAnnotations.unitId))
      .where(and(isNull(studyResources.deletedAt), isNull(studyUnits.deletedAt), liveTopic, matched(sql`${studyAnnotations.text} || ' ' || ${studyAnnotations.comment} || ' ' || ${studyResources.title}`)))
      .orderBy(titleRank(sql`${studyAnnotations.text}`), desc(studyAnnotations.createdAt), studyAnnotations.id).limit(limit) : [],
    wants('card') ? db.select({ id: recallCards.id, title: sql<string>`left(${recallCards.question}, 160)`, deck: recallCards.deck, tags: recallCards.tags, snippet: snippet(sql`${recallCards.question} || ' ' || ${recallCards.answer}`), updatedAt: recallCards.updatedAt }).from(recallCards)
      .where(matched(sql`${recallCards.question} || ' ' || ${recallCards.answer} || ' ' || ${recallCards.deck} || ' ' || array_to_string(${recallCards.tags}, ' ')`))
      .orderBy(titleRank(sql`${recallCards.question}`), desc(recallCards.updatedAt), recallCards.id).limit(limit) : [],
    wants('mistake') ? db.select({ id: learningMistakes.id, title: problems.title, slug: problems.slug, category: learningMistakes.category, resolved: learningMistakes.resolvedAt, snippet: snippet(sql`${learningMistakes.description} || ' ' || ${learningMistakes.followUp}`), updatedAt: learningMistakes.createdAt }).from(learningMistakes).innerJoin(problems, eq(problems.id, learningMistakes.problemId))
      .where(matched(sql`${learningMistakes.description} || ' ' || ${learningMistakes.followUp} || ' ' || ${problems.title} || ' ' || ${learningMistakes.category}`))
      .orderBy(titleRank(sql`${problems.title}`), desc(learningMistakes.createdAt), learningMistakes.id).limit(limit) : [],
    wants('code') ? db.select({ id: problemCode.problemId, title: problems.title, slug: problems.slug, track: problems.track, tags: problems.patternTags, snippet: snippet(sql`${problemCode.code}`), updatedAt: problemCode.updatedAt }).from(problemCode).innerJoin(problems, eq(problems.id, problemCode.problemId))
      .where(matched(sql`${problems.title} || ' ' || ${problemCode.code} || ' ' || array_to_string(${problems.patternTags}, ' ')`))
      .orderBy(titleRank(sql`${problems.title}`), desc(problemCode.updatedAt), problemCode.problemId).limit(limit) : [],
  ]);
  type Ranked = GlobalSearchResult & { updatedAt?: string };
  const rows: Ranked[] = [
    ...docs,
    ...resources.map((row): Ranked => {
      const params = new URLSearchParams(); if (row.unit) params.set('unit', row.unit);
      if (row.kind === 'youtube' && row.unit) { params.set('t', String(row.seconds ?? 0)); if (row.video) params.set('video', row.video); }
      if (row.kind === 'pdf' && row.unit) params.set('page', String(row.page || 1));
      return { id: `material:${row.id}`, title: row.title, kind: row.kind === 'topic' ? 'topic' : 'material', href: `/study/${row.id}${params.size ? `?${params}` : ''}`, folder: '', tags: [], snippet: clean(row.snippet),
        location: `${row.topic || 'Study library'}${row.kind === 'youtube' && row.unit ? ` · Resume at ${Math.floor((row.seconds || 0) / 60)}:${String((row.seconds || 0) % 60).padStart(2, '0')}` : row.kind === 'pdf' && row.unit ? ` · Page ${row.page || 1}` : ''}`, updatedAt: row.updatedAt.toISOString() };
    }),
    ...highlights.map((row): Ranked => ({ id: `highlight:${row.id}`, title: clean(row.text).slice(0, 100) || 'PDF bookmark', kind: 'highlight', href: `/study/${row.resource}?unit=${encodeURIComponent(row.unit)}&page=${row.page}&highlight=${encodeURIComponent(row.id)}`, folder: '', tags: [], snippet: clean(row.snippet), location: `${row.resourceTitle} · PDF page ${row.page}`, updatedAt: row.updatedAt.toISOString() })),
    ...cards.map((row): Ranked => ({ id: `card:${row.id}`, title: clean(row.title.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')) || 'Recall card', kind: 'card', href: searchFocus(`/cards?view=browse&card=${encodeURIComponent(row.id)}`, 'card', row.id), folder: '', tags: row.tags, snippet: clean(row.snippet), location: `Cards · ${row.deck}`, updatedAt: row.updatedAt.toISOString() })),
    ...mistakes.map((row): Ranked => ({ id: `mistake:${row.id}`, title: row.title, kind: 'mistake', href: searchFocus(`/problems/${row.slug}`, 'mistake', row.id), folder: '', tags: [], snippet: clean(row.snippet), location: `${MISTAKE_CATEGORIES[row.category]}${row.resolved ? ' · Resolved' : ' · Open'}`, updatedAt: row.updatedAt.toISOString() })),
    ...code.map((row): Ranked => ({ id: `code:${row.id}`, title: row.title, kind: 'code', href: searchFocus(`/problems/${row.slug}/${row.track === 'design' ? 'design' : 'solve'}`, 'code', String(row.id)), folder: '', tags: row.tags, snippet: row.snippet.replace(/\s+/g, ' ').trim(), location: 'Practice · saved working code', updatedAt: row.updatedAt.toISOString() })),
  ];
  const rank = (row: Ranked) => !text ? 0 : row.title.toLocaleLowerCase() === text ? 0 : row.title.toLocaleLowerCase().startsWith(text) ? 1 : row.title.toLocaleLowerCase().includes(text) ? 2 : 3;
  // Equal-rank indexed documents keep their existing recency ordering.
  return rows.map((row, order) => ({ row, order })).sort((a, b) => rank(a.row) - rank(b.row) || (b.row.updatedAt || '').localeCompare(a.row.updatedAt || '') || a.order - b.order).slice(0, limit)
    .map(({ row: { updatedAt, ...row } }) => { void updatedAt; return row; });
}
