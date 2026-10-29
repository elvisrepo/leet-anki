import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from './db/client';
import { knowledgeNotes, learningMistakes, problems } from './db/schema';
import type { Mistake, MistakeBackup } from './mistakes';
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function listMistakes(scope: { mistakeId?: string; problemId?: number; attemptId?: number; openOnly?: boolean } = {}): Promise<Mistake[]> {
  const practice = alias(problems, 'practice_problem');
  const rows = await db.select({ mistake: learningMistakes, problemTitle: problems.title, problemSlug: problems.slug, track: problems.track,
    noteTitle: knowledgeNotes.title, practiceTitle: practice.title, practiceSlug: practice.slug, practiceTrack: practice.track,
  }).from(learningMistakes).innerJoin(problems, eq(problems.id, learningMistakes.problemId))
    .leftJoin(knowledgeNotes, and(eq(knowledgeNotes.id, learningMistakes.noteId), isNull(knowledgeNotes.deletedAt)))
    .leftJoin(practice, eq(practice.id, learningMistakes.practiceProblemId))
    .where(and(scope.mistakeId ? eq(learningMistakes.id, scope.mistakeId) : undefined,scope.problemId ? or(eq(learningMistakes.problemId, scope.problemId), eq(learningMistakes.practiceProblemId, scope.problemId)) : undefined,
      scope.attemptId ? eq(learningMistakes.attemptId, scope.attemptId) : undefined, scope.openOnly ? isNull(learningMistakes.resolvedAt) : undefined))
    .orderBy(sql`${learningMistakes.resolvedAt} is not null`, desc(learningMistakes.createdAt)).limit(500);
  return rows.map(({ mistake, ...links }) => ({ ...mistake, ...links, createdAt: mistake.createdAt.toISOString(), resolvedAt: mistake.resolvedAt?.toISOString() ?? null }));
}
export async function exportMistakes(attemptIds: number[]): Promise<MistakeBackup[]> {
  const rows = await db.select().from(learningMistakes);
  const catalog = await db.select({ id: problems.id, slug: problems.slug }).from(problems);
  const slugs = new Map(catalog.map((p) => [p.id, p.slug]));
  const indices = new Map(attemptIds.map((id, index) => [id, index]));
  return rows.map(({ problemId, attemptId, practiceProblemId, createdAt, resolvedAt, ...row }) => ({ ...row,
    problemSlug: slugs.get(problemId)!, attemptIndex: attemptId === null ? null : indices.get(attemptId) ?? null,
    practiceProblemSlug: practiceProblemId === null ? null : slugs.get(practiceProblemId) ?? null,
    createdAt: createdAt.toISOString(), resolvedAt: resolvedAt?.toISOString() ?? null,
  }));
}
export async function restoreMistakes(tx: Transaction, rows: MistakeBackup[], problemsBySlug: Map<string, number>, attemptsByIndex: Map<number, number>) {
  await tx.delete(learningMistakes);
  const notes = new Set((await tx.select({ id: knowledgeNotes.id }).from(knowledgeNotes)).map((n) => n.id));
  for (const { problemSlug, practiceProblemSlug, attemptIndex, createdAt, resolvedAt, ...row } of rows) {
    const problemId = problemsBySlug.get(problemSlug); if (!problemId) continue;
    await tx.insert(learningMistakes).values({ ...row, problemId,
      practiceProblemId: practiceProblemSlug ? problemsBySlug.get(practiceProblemSlug) ?? null : null,
      attemptId: attemptIndex === null ? null : attemptsByIndex.get(attemptIndex) ?? null,
      noteId: row.noteId && notes.has(row.noteId) ? row.noteId : null,
      createdAt: new Date(createdAt), resolvedAt: resolvedAt ? new Date(resolvedAt) : null,
    });
  }
}
