'use server';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db/client';
import { attempts, knowledgeNotes, learningMistakes, problems } from '@/lib/db/schema';
import { mistakeInput, type MistakeInput } from '@/lib/mistakes';
import { listMistakes } from '@/lib/mistake-storage';
import { requireAppAccess } from '@/lib/require-app-access';
const idSchema = z.uuid();
const scopeSchema = z.object({ mistakeId: z.uuid().optional(), problemId: z.number().int().positive().optional(), attemptId: z.number().int().positive().optional(), openOnly: z.boolean().optional() });
export async function loadMistakes(scope: { mistakeId?: string; problemId?: number; attemptId?: number; openOnly?: boolean } = {}) {
  await requireAppAccess();
  const parsed = scopeSchema.safeParse(scope); if (!parsed.success) throw new Error('Invalid mistake filter.');
  return listMistakes(parsed.data);
}
export async function findMistakeNotes(query: string) {
  await requireAppAccess();
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 200) return [];
  return db.select({ id: knowledgeNotes.id, title: knowledgeNotes.title }).from(knowledgeNotes)
    .where(and(isNull(knowledgeNotes.deletedAt), sql`position(lower(${query.trim()}) in lower(${knowledgeNotes.title})) > 0`)).limit(20);
}
export async function saveMistake(input: MistakeInput) {
  await requireAppAccess();
  const parsed = mistakeInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: 'Enter a mistake and follow-up task (up to 2,000 characters each), with valid links.' };
  const value = parsed.data;
  try {
    await db.transaction(async (tx) => {
      const [problem] = await tx.select({ id: problems.id }).from(problems).where(eq(problems.id, value.problemId));
      if (!problem) throw new Error('The original problem no longer exists.');
      if (value.attemptId) {
        const [attempt] = await tx.select({ problemId: attempts.problemId }).from(attempts).where(eq(attempts.id, value.attemptId));
        if (!attempt || attempt.problemId !== value.problemId) throw new Error('This attempt does not belong to the problem.');
      }
      if (value.noteId) {
        const [note] = await tx.select({ id: knowledgeNotes.id }).from(knowledgeNotes).where(and(eq(knowledgeNotes.id, value.noteId), isNull(knowledgeNotes.deletedAt)));
        if (!note) throw new Error('The linked note is unavailable. Choose another note.');
      }
      if (value.practiceProblemId) {
        const [practice] = await tx.select({ id: problems.id }).from(problems).where(eq(problems.id, value.practiceProblemId));
        if (!practice) throw new Error('The practice problem is unavailable.');
      }
      const [existing] = await tx.select().from(learningMistakes).where(eq(learningMistakes.id, value.id));
      if (existing && (existing.problemId !== value.problemId || existing.attemptId !== value.attemptId)) throw new Error('This mistake belongs to another attempt.');
      await tx.insert(learningMistakes).values(value).onConflictDoUpdate({ target: learningMistakes.id,
        set: { category: value.category, description: value.description, followUp: value.followUp, noteId: value.noteId, practiceProblemId: value.practiceProblemId },
      });
    });
    revalidatePath('/review'); revalidatePath('/problems', 'layout');
    return { ok: true as const };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save the mistake. Try again.' }; }
}
export async function resolveMistake(id: string, resolved: boolean) {
  await requireAppAccess();
  if (!idSchema.safeParse(id).success || typeof resolved !== 'boolean') return { ok: false as const, error: 'Invalid mistake.' };
  try {
    const rows = await db.update(learningMistakes).set({ resolvedAt: resolved ? new Date() : null }).where(eq(learningMistakes.id, id)).returning({ id: learningMistakes.id });
    if (!rows.length) return { ok: false as const, error: 'This mistake was removed.' };
    revalidatePath('/review'); revalidatePath('/problems', 'layout'); return { ok: true as const };
  } catch { return { ok: false as const, error: 'Could not update the mistake. Try again.' }; }
}
export async function removeMistake(id: string) {
  await requireAppAccess();
  if (!idSchema.safeParse(id).success) return { ok: false as const, error: 'Invalid mistake.' };
  try { await db.delete(learningMistakes).where(eq(learningMistakes.id, id)); revalidatePath('/review'); revalidatePath('/problems', 'layout'); return { ok: true as const }; }
  catch { return { ok: false as const, error: 'Could not remove the mistake. Try again.' }; }
}
export async function mistakeAttemptProblem(attemptId: number) {
  await requireAppAccess();
  if (!Number.isSafeInteger(attemptId) || attemptId <= 0) throw new Error('Invalid attempt.');
  const [row] = await db.select({ problemId: attempts.problemId }).from(attempts).where(eq(attempts.id, attemptId));
  if (!row) throw new Error('Attempt not found.');
  return row.problemId;
}
