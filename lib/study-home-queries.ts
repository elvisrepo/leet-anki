import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db/client';
import { recallCards, studyResources, studyUnits } from './db/schema';
import type { StudyHomeStats } from './study-home';
/** Aggregate metadata only: no PDF bytes, notebook bodies or knowledge snapshot reach the library. */
export async function getStudyHomeStats(): Promise<StudyHomeStats> {
  const owner = sql<string>`coalesce(${studyResources.topicId}, ${studyResources.id})`;
  const active = and(isNull(studyResources.deletedAt), isNull(studyUnits.deletedAt), sql`not exists (select 1 from study_resources parent where parent.id = ${studyResources.topicId} and parent.deleted_at is not null)`);
  const [units, cards, due] = await Promise.all([
    db.select({ id: owner,
      sections: sql<number>`count(*) filter (where ${studyResources.kind} <> 'topic')::int`,
      completed: sql<number>`count(*) filter (where ${studyResources.kind} <> 'topic' and ${studyUnits.completed})::int`,
      noteBlocks: sql<number>`coalesce(sum(jsonb_array_length(${studyUnits.blocks})) filter (where ${studyResources.kind} = 'topic' or ${studyResources.topicId} is null), 0)::int`,
      lastActivity: sql<string | null>`(max(${studyUnits.updatedAt}) filter (where ${studyResources.lastUnitId} = ${studyUnits.id} or (${studyResources.kind} = 'topic' and jsonb_array_length(${studyUnits.blocks}) > 0)))::text`,
    }).from(studyUnits).innerJoin(studyResources, eq(studyUnits.resourceId, studyResources.id)).where(active).groupBy(owner),
    db.select({ id: owner, cards: sql<number>`count(*)::int` }).from(recallCards).innerJoin(studyUnits, eq(recallCards.studyUnitId, studyUnits.id)).innerJoin(studyResources, eq(studyUnits.resourceId, studyResources.id)).where(active).groupBy(owner),
    db.select({ count: sql<number>`count(*) filter (where not ${recallCards.suspended} and ${recallCards.dueAt} <= now())::int` }).from(recallCards),
  ]);
  const counts = new Map(cards.map(row => [row.id, row.cards]));
  return { summaries: units.map(row => ({ ...row, cards: counts.get(row.id) ?? 0, lastActivity: row.lastActivity ? new Date(row.lastActivity).toISOString() : null })), dueCards: due[0]?.count ?? 0 };
}

export async function getStudyRecallCount(resourceId: string): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(recallCards)
    .innerJoin(studyUnits, eq(recallCards.studyUnitId, studyUnits.id)).innerJoin(studyResources, eq(studyUnits.resourceId, studyResources.id))
    .where(and(isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt), sql`(${studyResources.id} = ${resourceId} or ${studyResources.topicId} = ${resourceId})`));
  return row?.count ?? 0;
}

export async function getStudyVideoMarkers(resourceId: string) {
  return db.select({ id: recallCards.id, unitId: studyUnits.id, label: recallCards.question, seconds: recallCards.seconds, videoId: recallCards.videoId }).from(recallCards)
    .innerJoin(studyUnits, eq(recallCards.studyUnitId, studyUnits.id)).innerJoin(studyResources, eq(studyUnits.resourceId, studyResources.id))
    .where(and(eq(studyResources.id, resourceId), isNull(studyResources.deletedAt), isNull(studyUnits.deletedAt), sql`${recallCards.seconds} is not null`));
}
