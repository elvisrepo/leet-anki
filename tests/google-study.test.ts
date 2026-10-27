import { describe, expect, it } from 'vitest';
import { googleStudySource } from '../lib/google-study';
import { validateStudyBackup } from '../lib/study-backup';

describe('Google Study sources', () => {
  it('keeps private edit links out of iframes and preserves the selected sheet', () => {
    expect(googleStudySource('https://docs.google.com/document/d/private-file/edit?usp=sharing')).toEqual({ kind: 'google_docs', published: false, openUrl: 'https://docs.google.com/document/d/private-file/edit', embedUrl: null });
    expect(googleStudySource('https://docs.google.com/spreadsheets/u/0/d/private-sheet/edit#gid=123')?.openUrl).toBe('https://docs.google.com/spreadsheets/d/private-sheet/edit#gid=123');
    expect(googleStudySource('https://docs.google.com/a/example.org/document/d/private-file/preview')?.embedUrl).toBeNull();
  });
  it('embeds only supplied published URLs with constrained display parameters', () => {
    expect(googleStudySource('https://docs.google.com/document/d/e/published-file/pub')?.embedUrl).toBe('https://docs.google.com/document/d/e/published-file/pub?embedded=true');
    expect(googleStudySource('https://docs.google.com/spreadsheets/d/e/published-sheet/pubhtml?gid=123&single=true&unknown=remove')?.embedUrl).toBe('https://docs.google.com/spreadsheets/d/e/published-sheet/pubhtml?gid=123&single=true&widget=true&headers=false');
    expect(googleStudySource('https://docs.google.com/spreadsheets/d/legacy-sheet/pubhtml')?.published).toBe(true);
  });
  it('rejects arbitrary iframe origins, credentials, unsupported products and fabricated publication paths', () => {
    for (const url of ['javascript:alert(1)', 'http://docs.google.com/document/d/test/edit', 'https://docs.google.com.evil.test/document/d/test/pub', 'https://user:pass@docs.google.com/document/d/test/pub', 'https://docs.google.com:444/document/d/test/pub', 'https://docs.google.com/forms/d/test/pub', 'https://docs.google.com/document/d/e/test/edit', 'https://docs.google.com/spreadsheets/d/test/pub', 'https://docs.google.com/document/d/test/pubhtml', 'https://docs.google.com/document/d/test/pub/extra']) expect(googleStudySource(url)).toBeNull();
  });
  it('preserves Google source and section preview links in validated backups', () => {
    const resourceId = '00000000-0000-4000-8000-000000000001', unitId = '00000000-0000-4000-8000-000000000002';
    const data = { resources: [{ id: resourceId, title: 'Notes', topic: '', kind: 'google_docs', sourceUrl: 'https://docs.google.com/document/d/private-file/edit', fileName: null, byteSize: 0, pageCount: null, outlineImported: false, lastUnitId: null, createdAt: '2026-10-27T00:00:00Z' }], units: [{ id: unitId, resourceId, parentId: null, title: 'Notes', sortOrder: 0, pageStart: null, pageEnd: null, sourceUrl: 'https://docs.google.com/document/d/e/published-file/pub', lastPage: 1, lastSeconds: 0, completed: false, blocks: [], tags: [], updatedAt: '2026-10-27T00:00:00Z' }], annotations: [], pdfs: {} };
    expect(validateStudyBackup(JSON.parse(JSON.stringify(data)), {})).toEqual([]);
    data.units[0].sourceUrl = 'https://docs.google.com/spreadsheets/d/e/published-sheet/pubhtml';
    expect(validateStudyBackup(data, {})).toContain('study: invalid Google section URL');
    data.resources[0].sourceUrl = 'https://example.com/document';
    expect(validateStudyBackup(data, {})).toContain('study: invalid Google document URL');
  });
});
