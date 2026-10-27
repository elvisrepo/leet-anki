import { describe, expect, it } from 'vitest';
import { EMPTY_REVIEW, FOCUS, QUESTIONS, storyTemplate, validReview } from '../lib/behavioral/catalog';
import { validateBehavioralBackup } from '../lib/behavioral/backup';
import { validateBlocks } from '../lib/journal';

describe('behavioral preparation', () => {
  it('offers unique original prompts covering all eight focus areas and flexible answer types', () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    expect(new Set(QUESTIONS.flatMap((q) => q.focus)).size).toBe(FOCUS.length);
    for (const kind of ['star', 'introduction', 'motivation'] as const) expect(validateBlocks(storyTemplate(kind)).ok).toBe(true);
    expect(storyTemplate('introduction').some((b) => b.type === 'text' && b.text.includes('Situation'))).toBe(false);
  });
  it('accepts honest evidence ratings and rejects invented scores or oversized review text', () => {
    expect(validReview(EMPTY_REVIEW)).toBe(true);
    expect(validReview({ ...EMPTY_REVIEW, ratings: { motivation: 'not_observed', growth: 'positive' } })).toBe(true);
    expect(validReview({ ...EMPTY_REVIEW, ratings: { growth: 4 } })).toBe(false);
    expect(validReview({ ...EMPTY_REVIEW, ratings: { invented: 'positive' } })).toBe(false);
    expect(validReview({ ...EMPTY_REVIEW, improve: 'x'.repeat(10001) })).toBe(false);
  });
  it('requires story references and snapshot images to be restorable', () => {
    const empty = { stories: [], questions: [], links: [], attempts: [] };
    expect(validateBehavioralBackup(empty, [], {}).length).toBe(0);
    expect(validateBehavioralBackup({ ...empty, stories: [{ noteId: 'missing', level: 'senior', ready: true }] }, [], {}).length).toBeGreaterThan(0);
    expect(validateBehavioralBackup({ ...empty, links: [{ noteId: 'missing', questionId: 'mistake' }] }, [], {}).length).toBeGreaterThan(0);
  });
});
