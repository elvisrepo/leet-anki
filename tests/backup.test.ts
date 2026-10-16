import { describe, expect, it } from 'vitest';
import {
  parseAndValidate,
  summarize,
  validateExport,
  type ExportPayload,
} from '../lib/backup';

export function samplePayload(): ExportPayload {
  return {
    version: 1,
    exportedAt: '2026-10-16T12:00:00.000Z',
    settings: { timezone: 'Europe/Rome', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' },
    progress: [
      {
        problemSlug: 'two-sum',
        status: 'mastered',
        nextReviewDate: '2026-11-01',
        successStreak: 3,
        totalAttempts: 4,
        lastOutcome: 'independent',
        solvedAt: '2026-10-01T10:00:00.000Z',
        firstAttemptAt: '2026-09-20T09:00:00.000Z',
        lastAttemptAt: '2026-10-01T10:00:00.000Z',
        keyInsight: 'hash map',
        commonMistake: null,
        notes: null,
      },
    ],
    attempts: [
      {
        problemSlug: 'two-sum',
        attemptedAt: '2026-10-01T10:00:00.000Z',
        studyDate: '2026-10-01',
        outcome: 'independent',
        durationSeconds: 600,
        notes: 'clean',
      },
    ],
  };
}

describe('validateExport', () => {
  it('accepts a well-formed payload', () => {
    const result = validateExport(samplePayload());
    expect(result.ok).toBe(true);
  });

  it('accepts an empty-but-valid payload', () => {
    const result = validateExport({ ...samplePayload(), progress: [], attempts: [] });
    expect(result.ok).toBe(true);
  });

  it('rejects non-objects and bad versions', () => {
    expect(validateExport(null).ok).toBe(false);
    expect(validateExport([1, 2]).ok).toBe(false);
    expect(validateExport({ ...samplePayload(), version: 2 }).ok).toBe(false);
  });

  it('rejects malformed progress rows', () => {
    const payload = samplePayload();
    const bad = { ...payload, progress: [{ ...payload.progress[0], status: 'weird' }] };
    const result = validateExport(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('status');
  });

  it('rejects bad dates and outcomes in attempts', () => {
    const payload = samplePayload();
    const bad = { ...payload, attempts: [{ ...payload.attempts[0], studyDate: '10/01/2026' }] };
    const result = validateExport(bad);
    expect(result.ok).toBe(false);

    const badOutcome = { ...payload, attempts: [{ ...payload.attempts[0], outcome: 'nope' }] };
    expect(validateExport(badOutcome).ok).toBe(false);
  });

  it('rejects a missing settings object', () => {
    const rest: Record<string, unknown> = { ...samplePayload() };
    delete rest.settings;
    expect(validateExport(rest).ok).toBe(false);
  });

  it('caps the error list and keeps going', () => {
    const payload = samplePayload();
    const many = Array.from({ length: 50 }, () => ({ problemSlug: 1 }));
    const result = validateExport({ ...payload, progress: many });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeLessThanOrEqual(20);
  });
});

describe('parseAndValidate', () => {
  it('handles invalid JSON', () => {
    const result = parseAndValidate('{oops');
    expect(result).toEqual({ ok: false, errors: ['Not valid JSON'] });
  });

  it('round-trips a serialized payload', () => {
    const result = parseAndValidate(JSON.stringify(samplePayload()));
    expect(result.ok).toBe(true);
  });
});

describe('summarize', () => {
  it('counts rows', () => {
    const summary = summarize(samplePayload());
    expect(summary).toEqual({
      progress: 1,
      attempts: 1,
      settings: samplePayload().settings,
    });
  });
});
