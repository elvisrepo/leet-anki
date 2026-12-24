import { remapRecallImages } from './recall-assets';
import { and, asc, count, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from './db/client';
import { knowledgeNotes, recallCards, recallDecks, recallReviews, studyAnnotations, studyResources, studyUnits } from './db/schema';
import { studyHref } from './study';
import { recallBackupSchema } from './recall';
import type { RecallBackup, RecallCard } from './recall';
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export interface RecallScope { cardId?: string; noteId?: string; studyResourceId?: string; dueOnly?: boolean; deck?: string; tag?: string; search?: string }

export async function getReadyRecallCount() {
  const [result] = await db.select({ total: count() }).from(recallCards)
    .where(and(eq(recallCards.suspended, false), lte(recallCards.dueAt, sql`now()`)));
  return result.total;
}

export function storedRecall(row: typeof recallCards.$inferSelect) {
  const { noteId, studyUnitId, annotationId, blockId, page, seconds, videoId, dueAt, ...rest } = row;
  void dueAt;
  return { ...rest, source: { noteId, studyUnitId, annotationId, blockId, page, seconds, videoId }, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export async function listRecallCards(scope: RecallScope = {}, limit?: number): Promise<RecallCard[]> {
  const rows = await db.select({ card: recallCards, note: knowledgeNotes.id, unit: studyUnits.id, resourceId: studyResources.id })
    .from(recallCards).leftJoin(knowledgeNotes, and(eq(knowledgeNotes.id, recallCards.noteId), isNull(knowledgeNotes.deletedAt)))
    .leftJoin(studyUnits, and(eq(studyUnits.id, recallCards.studyUnitId), isNull(studyUnits.deletedAt)))
    .leftJoin(studyResources, and(eq(studyResources.id, studyUnits.resourceId), isNull(studyResources.deletedAt)))
    .where(and(scope.cardId ? eq(recallCards.id, scope.cardId) : undefined, scope.noteId ? eq(recallCards.noteId, scope.noteId) : undefined,
      scope.studyResourceId ? or(eq(studyResources.id, scope.studyResourceId), eq(studyResources.topicId, scope.studyResourceId)) : undefined,
      scope.search ? sql`(strpos(lower(${recallCards.question}), lower(${scope.search})) > 0 or strpos(lower(${recallCards.answer}), lower(${scope.search})) > 0)` : undefined,
      scope.deck ? eq(recallCards.deck, scope.deck) : undefined, scope.tag ? sql`${scope.tag} = any(${recallCards.tags})` : undefined,
      scope.dueOnly ? and(eq(recallCards.suspended, false), lte(recallCards.dueAt, new Date())) : undefined))
    .orderBy(asc(recallCards.dueAt), asc(recallCards.id)).limit(limit ?? (scope.dueOnly ? 100 : 500));
  return rows.map(({ card, note, unit, resourceId }) => {
    let href = note ? `/notes/${note}` : unit && resourceId ? studyHref(resourceId, unit, { page: card.page ?? undefined, seconds: card.seconds ?? undefined, annotation: card.annotationId ?? undefined }) : card.sourceUrl;
    if (href && card.blockId) href += `${href.includes('?') ? '&' : '?'}block=${encodeURIComponent(card.blockId)}`;
    if (href && card.videoId) href += `${href.includes('?') ? '&' : '?'}video=${encodeURIComponent(card.videoId)}`;
    return { ...storedRecall(card), sourceHref: href };
  });
}
export async function exportRecall(): Promise<RecallBackup> {
  const [cards, reviews, decks] = await Promise.all([
    db.select().from(recallCards),
    db.select().from(recallReviews),
    db.select().from(recallDecks).orderBy(asc(recallDecks.name)),
  ]);
  return {
    cards: cards.map(storedRecall),
    reviews: reviews.map((r) => ({ ...r, reviewedAt: r.reviewedAt.toISOString() })),
    decks: decks.map(({ name }) => name),
  };
}
export async function restoreRecall(tx: Transaction, input: RecallBackup, assetIds = new Map<number, number>()) {
  const backup = recallBackupSchema.parse(input);
  await tx.delete(recallCards);
  await tx.delete(recallDecks);
  for (const name of new Set(backup.decks)) await tx.insert(recallDecks).values({ name });
  const notes = new Set((await tx.select({ id: knowledgeNotes.id }).from(knowledgeNotes)).map((row) => row.id));
  const units = new Set((await tx.select({ id: studyUnits.id }).from(studyUnits)).map((row) => row.id));
  const annotations = new Map((await tx.select({ id: studyAnnotations.id, unitId: studyAnnotations.unitId }).from(studyAnnotations)).map((row) => [row.id, row.unitId]));
  for (const { source, createdAt, updatedAt, ...card } of backup.cards) {
    await tx.insert(recallCards).values({ ...card, question: card.presentation.format === 'markdown' ? remapRecallImages(card.question, assetIds) : card.question, answer: card.presentation.format === 'markdown' ? remapRecallImages(card.answer, assetIds) : card.answer, ...source, noteId: source.noteId && notes.has(source.noteId) ? source.noteId : null,
      studyUnitId: source.studyUnitId && units.has(source.studyUnitId) ? source.studyUnitId : null,
      annotationId: source.annotationId && annotations.get(source.annotationId) === source.studyUnitId ? source.annotationId : null,
      dueAt: new Date(card.schedule.due), createdAt: new Date(createdAt), updatedAt: new Date(updatedAt) });
  }
  for (const review of backup.reviews) await tx.insert(recallReviews).values({ ...review, reviewedAt: new Date(review.reviewedAt) });
}
