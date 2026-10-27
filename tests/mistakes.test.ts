import { describe, expect, it } from 'vitest';
import { mistakeInput } from '../lib/mistakes';
import { validateExport, summarize, type ExportPayload } from '../lib/backup';
const entry = { id: 'd8ec5033-91f4-416d-a383-e9924458c783', problemId: 1, attemptId: 2, category: 'edge_case' as const, description: ' Missed empty input ', followUp: ' Enumerate boundary cases ', noteId: null, practiceProblemId: null, source: 'manual' as const };
const backup = (): ExportPayload => ({ version: 1, exportedAt: '2026-10-27T12:00:00.000Z', settings: { timezone: 'UTC', dailyNewTarget: 2, dailyReviewCap: 10, theme: 'dark' }, progress: [], attempts: [{ problemSlug: 'two-sum', attemptedAt: '2026-10-27T12:00:00.000Z', studyDate: '2026-10-27', outcome: 'hints', durationSeconds: 120, notes: null }], mistakes: [{ id: entry.id, problemSlug: 'two-sum', attemptIndex: 0, practiceProblemSlug: null, category: 'edge_case', description: 'Missed input', followUp: 'Test boundary', noteId: null, source: 'manual', createdAt: '2026-10-27T12:00:00.000Z', resolvedAt: null }] });
describe('mistake capture and portable validation', () => {
  it('requires actionable descriptions, valid categories and identifiers', () => {
    expect(mistakeInput.parse(entry).description).toBe('Missed empty input');
    expect(mistakeInput.safeParse({ ...entry, followUp: ' ' }).success).toBe(false);
    expect(mistakeInput.safeParse({ ...entry, category: 'anything' }).success).toBe(false);
    expect(mistakeInput.safeParse({ ...entry, description: 'x'.repeat(2001) }).success).toBe(false);
    expect(mistakeInput.safeParse({ ...entry, attemptId: -1 }).success).toBe(false);
  });
  it('includes learning points in portable backups and their preview', () => {
    const payload = backup();
    expect(validateExport(payload)).toMatchObject({ ok: true });
    expect(summarize(payload).mistakes).toBe(1);
    delete payload.mistakes;
    expect(validateExport(payload)).toMatchObject({ ok: true });
  });
  it('rejects duplicate records and cross-problem or missing attempt references', () => {
    const payload = backup();
    payload.mistakes![0].attemptIndex = 50;
    expect(validateExport(payload).ok).toBe(false);
    payload.mistakes![0].attemptIndex = 0;
    payload.mistakes![0].problemSlug = 'different-problem';
    expect(validateExport(payload).ok).toBe(false);
    payload.mistakes![0].problemSlug = 'two-sum';
    payload.mistakes!.push({ ...payload.mistakes![0] });
    expect(validateExport(payload).ok).toBe(false);
  });
});
