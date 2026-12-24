'use server';
import { createHash } from 'node:crypto';
import { clozeNumbers, recallPresentation, validatePresentation, type RecallMode, type RecallPresentation } from '@/lib/recall-presentation';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recallDeckName, recallMetadata } from '@/lib/recall-decks';
import { db } from '@/lib/db/client';
import { knowledgeNotes, recallCards, recallDecks, recallReviews, studyAnnotations, studyResources, studyUnits } from '@/lib/db/schema';
import { recallContentSchema, recallRating, recallSourceSchema, type RecallSourceInput } from '@/lib/recall';
import { listRecallCards, type RecallScope } from '@/lib/recall-storage';
import { newRecallSchedule, scheduleRecall } from '@/lib/recall-scheduler';
import { requireAppAccess } from '@/lib/require-app-access';
const uuid = z.uuid();
const scopeSchema = z.object({ cardId: z.uuid().optional(), noteId: z.string().min(1).max(80).optional(), studyResourceId: z.string().min(1).max(80).optional(), dueOnly: z.boolean().optional(), deck: recallDeckName.optional(), tag: z.string().max(50).optional(), search: z.string().max(200).optional() });
export async function loadRecallCards(scope: RecallScope = {}) {
  await requireAppAccess();
  const rows = await listRecallCards(scopeSchema.parse(scope));
  if (!scope.dueOnly) return rows;
  const now = new Date();
  return rows.map((card) => ({ ...card, intervals: Object.fromEntries(['again', 'hard', 'good', 'easy'].map((rating) => [rating, scheduleRecall(card.schedule, rating as 'again' | 'hard' | 'good' | 'easy', now).due])) as Record<'again' | 'hard' | 'good' | 'easy', string> }));
}
export async function createRecallCard(input: { id: string; question: string; answer: string; source: RecallSourceInput; deck?: string; tags?: string[]; presentation?: RecallPresentation; mode?: RecallMode }) {
  await requireAppAccess();
  const parsed = recallContentSchema.extend({ answer: z.string().trim().max(16000), deck: recallDeckName.optional(), tags: recallMetadata.shape.tags, mode: z.enum(['basic', 'reversed', 'cloze']).default('basic'), presentation: recallPresentation.default({ format: 'plain', cloze: null }), id: uuid, source: recallSourceSchema }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: 'Enter a question (up to 4,000 characters) and answer (up to 16,000 characters).' };
  const { source, mode, ...value } = parsed.data;
  if (mode !== 'cloze' && !value.answer) return { ok: false as const, error: 'Enter an answer.' };
  const indices = mode === 'cloze' ? clozeNumbers(value.question) : [null];
  if (!indices.length || indices.length > 20) return { ok: false as const, error: 'Add between 1 and 20 cloze numbers using {{c1::answer}}.' };
  if (mode === 'reversed' && value.answer.length > 4000) return { ok: false as const, error: 'The back must be under 4,000 characters to use it as a reversed front.' };
  if (source.noteId && source.studyUnitId) return { ok: false as const, error: 'Choose one note or study source.' };
  try {
    await db.transaction(async (tx) => {
      let title = 'Standalone recall card', suggestedDeck = 'General', blocks: { id: string }[] = [];
      if (source.noteId) {
        if (source.annotationId || source.page !== null || source.seconds !== null || source.videoId) throw new Error('This source does not belong to a note.');
        const [note] = await tx.select().from(knowledgeNotes).where(and(eq(knowledgeNotes.id, source.noteId), isNull(knowledgeNotes.deletedAt)));
        if (!note) throw new Error('The source note is unavailable.');
        title = note.title || 'Untitled note'; blocks = note.blocks;
      } else if (source.studyUnitId) {
        const [row] = await tx.select({ unit: studyUnits, resource: studyResources }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId))
          .where(and(eq(studyUnits.id, source.studyUnitId!), isNull(studyUnits.deletedAt), isNull(studyResources.deletedAt)));
        if (!row) throw new Error('The study source is unavailable.');
        title = `${row.resource.title} · ${row.unit.title}`; blocks = row.unit.blocks;
        const [topic] = row.resource.topicId ? await tx.select({ title: studyResources.title }).from(studyResources).where(eq(studyResources.id, row.resource.topicId)) : [];
        suggestedDeck = (topic?.title ?? row.resource.title).trim().replace(/[\x00-\x1f]/g, ' ').slice(0, 120) || 'General';
        if (source.page !== null && row.resource.kind !== 'pdf') throw new Error('Pages apply to PDF sources.');
        if ((source.seconds !== null || source.videoId) && row.resource.kind !== 'youtube') throw new Error('Timestamps apply to video sources.');
        if (source.annotationId) {
          const [annotation] = await tx.select().from(studyAnnotations).where(and(eq(studyAnnotations.id, source.annotationId), eq(studyAnnotations.unitId, source.studyUnitId!)));
          if (!annotation || annotation.page !== source.page) throw new Error('The source highlight is unavailable.');
        }
      }
      if (!source.noteId && !source.studyUnitId && (source.blockId || source.annotationId || source.page !== null || source.seconds !== null || source.videoId)) throw new Error('Source anchors need a note or study source.');
      if (source.blockId && !blocks.some((block) => block.id === source.blockId)) throw new Error('Save this block before creating a recall card.');
      const now = new Date(), schedule = newRecallSchedule(now);
      const variants = mode === 'reversed' ? [{ ...value }, { ...value, question: value.answer, answer: value.question }] : indices.map((cloze) => ({ ...value, presentation: { ...value.presentation, cloze } }));
      for (const [i, variant] of variants.entries()) {
        const digest = createHash('sha256').update(`${value.id}:${i}`).digest('hex');
        const id = i === 0 ? value.id : `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
        validatePresentation(variant.question, variant.presentation);
        const inserted = await tx.insert(recallCards).values({ ...variant, id, deck: value.deck ?? suggestedDeck, ...source, sourceTitle: title.slice(0, 1000), schedule, dueAt: now }).onConflictDoNothing().returning({ id: recallCards.id });
        if (!inserted.length) {
          const [existing] = await tx.select().from(recallCards).where(eq(recallCards.id, id));
          if (!existing || existing.question !== variant.question || existing.answer !== variant.answer || (existing.presentation.format !== variant.presentation.format || existing.presentation.cloze !== variant.presentation.cloze) || Object.entries(source).some(([key, expected]) => existing[key as keyof typeof source] !== expected)) throw new Error('This card already exists with different content or source.');
        }
      }
    });
    revalidatePath('/review'); return { ok: true as const };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save the card.' }; }
}
export async function editRecallCard(input: { id: string; version: number; question: string; answer: string; suspended: boolean; deck?: string; tags?: string[]; presentation?: RecallPresentation }) {
  await requireAppAccess();
  const parsed = recallContentSchema.extend({ answer: z.string().trim().max(16000), id: uuid, version: z.number().int().nonnegative(), suspended: z.boolean(), presentation: recallPresentation.optional(), deck: recallDeckName.optional(), tags: recallMetadata.shape.tags.optional() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: 'Invalid card. Check the question and answer.' };
  try {
    const { id, version, ...value } = parsed.data;
    const [previous] = await db.select().from(recallCards).where(eq(recallCards.id, id));
    if (!previous) throw new Error('Card unavailable.');
    validatePresentation(value.question, value.presentation ?? previous.presentation);
    if (!(value.presentation ?? previous.presentation).cloze && !value.answer) throw new Error('Enter an answer.');
    const rows = await db.update(recallCards).set({ ...value, version: version + 1, updatedAt: new Date() }).where(and(eq(recallCards.id, id), eq(recallCards.version, version))).returning({ id: recallCards.id });
    if (!rows.length) return { ok: false as const, error: 'This card changed or was removed. Reload before editing; your text is retained.' };
    revalidatePath('/review'); return { ok: true as const };
  } catch { return { ok: false as const, error: 'Could not save the edit. Try again.' }; }
}
export async function gradeRecallCard(input: { id: string; cardId: string; version: number; rating: z.infer<typeof recallRating> }) {
  await requireAppAccess();
  const parsed = z.object({ id: uuid, cardId: uuid, version: z.number().int().nonnegative(), rating: recallRating }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: 'Invalid review rating.' };
  const value = parsed.data;
  try {
    const due = await db.transaction(async (tx) => {
      const [card] = await tx.select().from(recallCards).where(eq(recallCards.id, value.cardId)).for('update');
      if (!card) throw new Error('This card was removed. Reload the queue.');
      const [repeated] = await tx.select().from(recallReviews).where(eq(recallReviews.id, value.id));
      if (repeated) {
        if (repeated.cardId !== value.cardId || repeated.rating !== value.rating || repeated.previousVersion !== value.version) throw new Error('Review request conflicts with a previous rating.');
        return repeated.after.due;
      }
      if (card.version !== value.version || card.suspended) throw new Error('This card changed or is suspended. Reload the queue before rating.');
      const now = new Date(), after = scheduleRecall(card.schedule, value.rating, now);
      await tx.insert(recallReviews).values({ id: value.id, cardId: card.id, rating: value.rating, previousVersion: card.version, before: card.schedule, after, reviewedAt: now });
      await tx.update(recallCards).set({ schedule: after, dueAt: new Date(after.due), version: card.version + 1, updatedAt: now }).where(eq(recallCards.id, card.id));
      return after.due;
    });
    revalidatePath('/review'); return { ok: true as const, due };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save the rating. Try again.' }; }
}
export async function deleteRecallCard(id: string) {
  await requireAppAccess();
  if (!uuid.safeParse(id).success) return { ok: false as const, error: 'Invalid card.' };
  try { await db.delete(recallCards).where(eq(recallCards.id, id)); revalidatePath('/review'); return { ok: true as const }; }
  catch { return { ok: false as const, error: 'Could not remove the card.' }; }
}

export async function createRecallDeck(name: string) {
  await requireAppAccess();
  const parsed = recallDeckName.safeParse(name);
  if (!parsed.success) return { ok: false as const, error: 'Use a single-line deck name of 1–120 characters.' };
  const deck = parsed.data;
  const duplicate = { ok: false as const, error: 'A deck with that name already exists.' };
  if (deck === 'General') return duplicate;

  try {
    const [existing] = await db.select({ id: recallCards.id }).from(recallCards).where(eq(recallCards.deck, deck)).limit(1);
    if (existing) return duplicate;
    const [created] = await db.insert(recallDecks).values({ name: deck }).onConflictDoNothing().returning();
    return created ? { ok: true as const } : duplicate;
  } catch {
    return { ok: false as const, error: 'Could not create the deck. Try again.' };
  }
}

export async function recallDeckOptions(source?: RecallSourceInput) {
  await requireAppAccess();
  const names = db.$with('deck_names').as(
    db.select({ name: recallDecks.name }).from(recallDecks)
      .union(db.select({ name: recallCards.deck }).from(recallCards)),
  );
  const decks = await db.with(names).select({
    name: names.name,
    total: sql<number>`count(${recallCards.id})::int`,
    due: sql<number>`count(*) filter (where not ${recallCards.suspended} and ${recallCards.dueAt} <= now())::int`,
    new: sql<number>`count(*) filter (where not ${recallCards.suspended} and (${recallCards.schedule}->>'state')::int = 0)::int`,
    learning: sql<number>`count(*) filter (where not ${recallCards.suspended} and (${recallCards.schedule}->>'state')::int in (1,3))::int`,
    review: sql<number>`count(*) filter (where not ${recallCards.suspended} and (${recallCards.schedule}->>'state')::int = 2 and ${recallCards.dueAt} <= now())::int`,
  }).from(names).leftJoin(recallCards, eq(recallCards.deck, names.name)).groupBy(names.name).orderBy(asc(names.name));
  if (!decks.some((d) => d.name === 'General')) decks.unshift({ name: 'General', total: 0, due: 0, new: 0, learning: 0, review: 0 });
  let suggested = 'General';
  const parsed = source ? recallSourceSchema.safeParse(source) : null;
  if (parsed?.success && parsed.data.studyUnitId) {
    const [row] = await db.select({ resource: studyResources }).from(studyUnits).innerJoin(studyResources, eq(studyResources.id, studyUnits.resourceId)).where(eq(studyUnits.id, parsed.data.studyUnitId));
    if (row) { const [topic] = row.resource.topicId ? await db.select({ title: studyResources.title }).from(studyResources).where(eq(studyResources.id, row.resource.topicId)) : []; suggested = (topic?.title ?? row.resource.title).replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 120) || 'General'; }
  }
  return { decks, suggested };
}
export async function renameRecallDeck(oldName: string, newName: string) {
  await requireAppAccess();
  const old = recallDeckName.safeParse(oldName), next = recallDeckName.safeParse(newName);
  if (!old.success || !next.success) return { ok: false as const, error: 'Use a deck name of 1–120 characters.' };
  try {
    await db.transaction(async (tx) => {
      if (old.data !== next.data) {
        const [registered] = await tx.delete(recallDecks).where(eq(recallDecks.name, old.data)).returning();
        if (registered && next.data !== 'General') await tx.insert(recallDecks).values({ name: next.data }).onConflictDoNothing();
      }
      await tx.update(recallCards).set({ deck: next.data, version: sql`${recallCards.version} + 1`, updatedAt: new Date() }).where(eq(recallCards.deck, old.data));
    });
    revalidatePath('/review');
    return { ok: true as const };
  }
  catch { return { ok: false as const, error: 'Could not move the deck. Try again.' }; }
}

export async function undoRecallRating(input: { reviewId: string; cardId: string }) {
  await requireAppAccess();
  if (!uuid.safeParse(input.reviewId).success || !uuid.safeParse(input.cardId).success) return { ok: false as const, error: 'Invalid rating.' };
  try {
    const version = await db.transaction(async (tx) => {
      const [card] = await tx.select().from(recallCards).where(eq(recallCards.id, input.cardId)).for('update');
      const [review] = await tx.select().from(recallReviews).where(eq(recallReviews.id, input.reviewId));
      if (!card) throw new Error('This card was removed.');
      if (!review) return null;
      if (review.cardId !== card.id || card.version !== review.previousVersion + 1) throw new Error('This card changed after that rating. Reload before continuing.');
      await tx.update(recallCards).set({ schedule: review.before, dueAt: new Date(review.before.due), version: card.version + 1, updatedAt: new Date() }).where(eq(recallCards.id, card.id));
      await tx.delete(recallReviews).where(eq(recallReviews.id, review.id));
      return card.version + 1;
    });
    revalidatePath('/cards'); revalidatePath('/review'); return { ok: true as const, version };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not undo the rating.' }; }
}
