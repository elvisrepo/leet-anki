import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';
import { recallScheduleSchema, type RecallRating, type RecallSchedule } from './recall';
const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: true });
const grades = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;
function serialize(card: Card): RecallSchedule {
  return recallScheduleSchema.parse({ ...card, due: card.due.toISOString(), last_review: card.last_review?.toISOString() });
}
export function newRecallSchedule(now: Date): RecallSchedule { return serialize(createEmptyCard(now)); }
export function scheduleRecall(previous: RecallSchedule, rating: RecallRating, now: Date): RecallSchedule {
  const input = recallScheduleSchema.parse(previous);
  return serialize(scheduler.next(input, now, grades[rating]).card);
}
