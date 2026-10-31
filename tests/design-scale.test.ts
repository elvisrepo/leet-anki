import { describe, expect, it } from 'vitest';
import { calculateDesignScale, parseScaleNumber, SCALE_DEFAULTS } from '../lib/design-scale';
import { createRubricScores, isDesignReview } from '../lib/design';

describe('runbook capacity estimates', () => {
  it('derives traffic, retention, cache misses and servers from explicit assumptions', () => {
    const result = calculateDesignScale({ ...SCALE_DEFAULTS, dau: '86400', reads: '10', ratio: '10', peak: '2', bytes: '100', years: '1', hot: '25', hit: '80', per: '10' });
    expect(result).toEqual({ ok: true, avgReads: 10, avgWrites: 1, reads: 20, writes: 2, records: 31536000, storage: 3153600000, hotSet: 788400000, dbReads: expect.closeTo(4), servers: 3 });
  });
  it('supports suffixes and rejects invalid, infinite or impossible assumptions', () => {
    expect(parseScaleNumber(' 1.5M ')).toBe(1500000);
    for (const raw of ['-1', '1e10', 'abc', '']) expect(Number.isNaN(parseScaleNumber(raw))).toBe(true);
    expect(calculateDesignScale({ ...SCALE_DEFAULTS, ratio: '0', hit: '101', peak: '.5' })).toMatchObject({ ok: false, invalid: expect.arrayContaining(['ratio', 'hit', 'peak']) });
    expect(calculateDesignScale({ ...SCALE_DEFAULTS, hot: '0', hit: '100' })).toMatchObject({ ok: true, hotSet: 0, dbReads: 0 });
  });
});
it('preserves seven-phase reviews while versioning the nine-phase runbook', () => {
  const legacy = { rubric: createRubricScores(3), phaseTimes: [1, 2, 3, 4, 5, 6, 7], phasesCompleted: 7 };
  expect(isDesignReview(legacy)).toBe(true);
  const modern = { ...legacy, frameworkVersion: 2, phaseTimes: Array(9).fill(1), phasesCompleted: 9 };
  expect(isDesignReview(modern)).toBe(true);
  expect(isDesignReview({ ...modern, frameworkVersion: undefined })).toBe(false);
  expect(isDesignReview({ ...modern, frameworkVersion: 3 })).toBe(false);
});
