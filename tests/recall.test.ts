import { describe, expect, it } from 'vitest';
import { newRecallSchedule, scheduleRecall } from '../lib/recall-scheduler';
import { recallBackupSchema, recallContentSchema, recallScheduleSchema } from '../lib/recall';
const now = new Date('2026-10-27T12:00:00.000Z');
describe('FSRS recall scheduling and validation', () => {
  it('starts a new card due immediately and produces real intervals for all four grades', () => {
    const card = newRecallSchedule(now);
    expect(card.due).toBe(now.toISOString()); expect(card.reps).toBe(0);
    const again = scheduleRecall(card, 'again', now), hard = scheduleRecall(card, 'hard', now), good = scheduleRecall(card, 'good', now), easy = scheduleRecall(card, 'easy', now);
    expect(new Date(again.due).getTime()).toBeGreaterThan(now.getTime());
    expect(new Date(easy.due).getTime()).toBeGreaterThan(new Date(good.due).getTime());
    for (const result of [again, hard, good, easy]) { expect(result.reps).toBe(1); expect(result.last_review).toBe(now.toISOString()); expect(recallScheduleSchema.safeParse(JSON.parse(JSON.stringify(result))).success).toBe(true); }
    expect(card.reps).toBe(0);
  });
  it('continues from stored history instead of resetting a reviewed card', () => {
    let card = newRecallSchedule(now);
    for (let i = 0; i < 4; i++) card = scheduleRecall(card, 'good', new Date(card.due));
    expect(card.reps).toBe(4); expect(card.stability).toBeGreaterThan(0);
    const lapse = scheduleRecall(card, 'again', new Date(card.due));
    expect(lapse.reps).toBe(5); expect(lapse.lapses).toBeGreaterThan(card.lapses);
  });
  it('requires meaningful bounded questions and answers', () => {
    expect(recallContentSchema.safeParse({ question: ' ', answer: 'Something' }).success).toBe(false);
    expect(recallContentSchema.safeParse({ question: 'Why?', answer: 'x'.repeat(16001) }).success).toBe(false);
    expect(recallContentSchema.parse({ question: ' Why? ', answer: ' Because. ' })).toEqual({ question: 'Why?', answer: 'Because.' });
  });
  it('rejects corrupt schedules and invalid backup review relationships', () => {
    expect(recallScheduleSchema.safeParse({ ...newRecallSchedule(now), due: 'invalid' }).success).toBe(false);
    expect(recallScheduleSchema.safeParse({ ...newRecallSchedule(now), state: 9 }).success).toBe(false);
    expect(recallBackupSchema.safeParse({ cards: [], reviews: [{ id: crypto.randomUUID(), cardId: crypto.randomUUID(), previousVersion: 0, rating: 'good', reviewedAt: now.toISOString(), before: newRecallSchedule(now), after: newRecallSchedule(now) }] }).success).toBe(false);
  });
});
