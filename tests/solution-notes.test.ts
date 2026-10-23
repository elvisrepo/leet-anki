import { describe, expect, it } from 'vitest';
import { validateExport, type ExportPayload } from '../lib/backup';

const base: ExportPayload = {
  version: 1, exportedAt: '2026-10-23T10:00:00Z',
  settings: { timezone: 'Europe/Tirane', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' },
  progress: [], attempts: [],
};

describe('solution document backups', () => {
  it('accepts old backups, empty documents and all journal block types', () => {
    expect(validateExport(base).ok).toBe(true);
    expect(validateExport({ ...base, solutionNotes: [] }).ok).toBe(true);
    expect(validateExport({ ...base, solutionNotes: [{ problemSlug: 'two-sum', updatedAt: base.exportedAt, blocks: [
      { id: '1', type: 'text', text: '**My approach**' },
      { id: '2', type: 'code', language: 'python', code: 'print(42)' },
      { id: '3', type: 'board', scene: null },
      { id: '4', type: 'image', assetId: 7 },
      { id: '5', type: 'embed', url: 'https://youtu.be/abcdefghijk' },
      { id: '6', type: 'problem', problemId: 1 },
    ] }], journalAssets: { '7': { mimeType: 'image/png', bytes: 'AQID' } } }).ok).toBe(true);
  });

  it('rejects malformed documents and missing image data', () => {
    for (const solutionNotes of [null, {}, [{ problemSlug: '', updatedAt: 'bad', blocks: [] }], [{ problemSlug: 'two-sum', updatedAt: base.exportedAt, blocks: [{ id: '1', type: 'invalid' }] }], [{ problemSlug: 'two-sum', updatedAt: base.exportedAt, blocks: [{ id: '1', type: 'image', assetId: 7 }] }]]) {
      expect(validateExport({ ...base, solutionNotes }).ok).toBe(false);
    }
  });
});
