import { recallPresentation, validatePresentation } from './recall-presentation';
import { recallDeckName, recallMetadata, recallSourceUrl } from './recall-decks';
import { z } from 'zod';
export const RECALL_RATINGS = ['again', 'hard', 'good', 'easy'] as const;
export const recallRating = z.enum(RECALL_RATINGS);
export type RecallRating = z.infer<typeof recallRating>;
const key = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
export const recallSourceSchema = z.object({
  noteId: key.nullable().default(null), studyUnitId: key.nullable().default(null),
  blockId: z.string().max(100).nullable().default(null), annotationId: key.nullable().default(null),
  page: z.number().int().min(1).max(20000).nullable().default(null),
  seconds: z.number().int().min(0).max(604800).nullable().default(null),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/).nullable().default(null),
});
export type RecallSource = z.infer<typeof recallSourceSchema>;
export type RecallSourceInput = z.input<typeof recallSourceSchema>;
export const recallContentSchema = z.object({ question: z.string().trim().min(1).max(4000), answer: z.string().trim().min(1).max(16000) });
export const recallScheduleSchema = z.object({
  due: z.iso.datetime({ offset: true }), stability: z.number().min(0).max(1e9), difficulty: z.number().min(0).max(10),
  elapsed_days: z.number().min(0).max(1e9), scheduled_days: z.number().min(0).max(1e9),
  learning_steps: z.number().int().min(0).max(1000000), reps: z.number().int().min(0).max(100000000), lapses: z.number().int().min(0).max(100000000),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), last_review: z.iso.datetime({ offset: true }).optional(),
});
export type RecallSchedule = z.infer<typeof recallScheduleSchema>;
export const recallCardSchema = recallContentSchema.extend(recallMetadata.shape).extend({
  answer: z.string().trim().max(16000),
  presentation: recallPresentation.default({ format: 'plain', cloze: null }),
  sourceUrl: recallSourceUrl.nullable().default(null), importKey: z.string().max(300).nullable().default(null),
  id: z.uuid(), source: recallSourceSchema, sourceTitle: z.string().min(1).max(1000),
  schedule: recallScheduleSchema, suspended: z.boolean(), version: z.number().int().nonnegative(),
  createdAt: z.iso.datetime({ offset: true }), updatedAt: z.iso.datetime({ offset: true }),
});
export type RecallCard = z.infer<typeof recallCardSchema> & { sourceHref: string | null; intervals?: Record<RecallRating, string> };
export const recallReviewSchema = z.object({
  id: z.uuid(), cardId: z.uuid(), rating: recallRating, previousVersion: z.number().int().nonnegative(),
  reviewedAt: z.iso.datetime({ offset: true }), before: recallScheduleSchema, after: recallScheduleSchema,
});
export const recallBackupSchema = z.object({
  cards: z.array(recallCardSchema).max(20000),
  reviews: z.array(recallReviewSchema).max(200000),
  decks: z.array(recallDeckName).optional(),
}).superRefine((data, ctx) => {
  const cards = new Set(data.cards.map((card) => card.id)), reviews = new Set(data.reviews.map((review) => review.id));
  if (cards.size !== data.cards.length || reviews.size !== data.reviews.length) ctx.addIssue({ code: 'custom', message: 'Duplicate recall ids.' });
  for (const review of data.reviews) if (!cards.has(review.cardId)) ctx.addIssue({ code: 'custom', message: 'Recall review references a missing card.' });
  for (const card of data.cards) {
    try { validatePresentation(card.question, card.presentation); if (!card.presentation.cloze && !card.answer) throw new Error('Answer required.'); } catch { ctx.addIssue({ code: 'custom', message: 'Invalid recall card content or cloze marker.' }); }
  }
  for (const card of data.cards) if (card.source.noteId && card.source.studyUnitId) ctx.addIssue({ code: 'custom', message: 'Recall card has two different sources.' });
});
export type RecallBackup = z.infer<typeof recallBackupSchema>;
