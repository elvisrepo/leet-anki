import { describe, expect, it } from 'vitest';
import { orderedStudyUnits, safeSourceUrl, studyHref, youtubeId, youtubePlaylistId, type StudyBackup } from '../lib/study';
import { validateStudyBackup } from '../lib/study-backup';
import { canonicalDocumentHref, documentLinks, type KnowledgeDocument } from '../lib/knowledge';
import { documentResolver, extractDocumentReferences } from '../lib/knowledge-index-model';
const rid = '11111111-1111-4111-8111-111111111111', uid = '22222222-2222-4222-8222-222222222222';
function backup(): StudyBackup {
  const bytes = Buffer.from('%PDF-1.4\n%%EOF\n');
  return { resources: [{ id: rid, title: 'Book', topic: 'Systems', kind: 'pdf', sourceUrl: null, fileName: `${rid}.pdf`, byteSize: bytes.length, pageCount: 3, outlineImported: true, lastUnitId: uid, createdAt: '2026-10-24T00:00:00Z' }], units: [{ id: uid, resourceId: rid, parentId: null, title: 'Chapter', sortOrder: 0, pageStart: 1, pageEnd: 3, sourceUrl: null, lastPage: 2, lastSeconds: 0, lastVideoId: null, completed: false, tags: [], blocks: [], updatedAt: '2026-10-24T00:00:00Z' }], annotations: [], pdfs: { [rid]: bytes.toString('base64') } };
}
describe('Study resources and references', () => {
  it('recognizes supported video URLs without accepting unrelated hosts or unsafe protocols', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=3')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubePlaylistId('https://www.youtube.com/playlist?list=PL1234567890')).toBe('PL1234567890');
    expect(youtubePlaylistId('https://youtu.be/dQw4w9WgXcQ?list=PL1234567890')).toBe('PL1234567890');
    expect(safeSourceUrl('javascript:alert(1)')).toBeNull(); expect(safeSourceUrl('https://user:password@example.com')).toBeNull();
  });
  it('orders chapters and nested course modules and exposes invalid cycles', () => {
    const units = [{ id: 'lesson', parentId: 'module', sortOrder: 2 }, { id: 'module', parentId: null, sortOrder: 1 }, { id: 'overview', parentId: null, sortOrder: -1 }];
    expect(orderedStudyUnits(units).map(({ unit, depth }) => [unit.id, depth])).toEqual([['overview', 0], ['module', 0], ['lesson', 1]]);
    expect(orderedStudyUnits([{ id: 'a', parentId: 'b', sortOrder: 1 }, { id: 'b', parentId: 'a', sortOrder: 2 }])).toEqual([]);
  });
  it('resolves page and timestamp citations to their chapter for explicit backlinks', () => {
    const href = studyHref(rid, uid, { page: 2, annotation: 'highlight' });
    expect(canonicalDocumentHref(href)).toBe(studyHref(rid, uid));
    const document: KnowledgeDocument = { id: `study:${uid}`, title: 'Book · Chapter', href: studyHref(rid, uid), kind: 'study', folder: '', tags: [], searchText: '', updatedAt: '', outgoing: [], unresolved: [] };
    const blocks = [{ id: 'text', type: 'text' as const, text: `[Source](<${href}>)` }];
    expect(documentLinks(blocks, [document]).outgoing).toEqual([document.id]);
    expect(documentResolver([document])(extractDocumentReferences(blocks)).outgoing).toEqual([document.id]);
    expect(studyHref(rid, uid, { seconds: 63 })).toContain('t=63');
  });
});
describe('portable Study backups', () => {
  it('includes original PDF bytes, positions and notes', () => { expect(validateStudyBackup(backup(), {})).toEqual([]); });
  it('rejects missing/mismatched PDF bytes and orphaned notes', () => {
    const missing = backup(); missing.pdfs = {}; expect(validateStudyBackup(missing, {}).length).toBeGreaterThan(0);
    const mismatch = backup(); mismatch.resources[0].byteSize++; expect(validateStudyBackup(mismatch, {}).length).toBeGreaterThan(0);
    const orphan = backup(); orphan.units[0].resourceId = uid; expect(validateStudyBackup(orphan, {}).length).toBeGreaterThan(0);
  });
  it('rejects cycles, invalid page ranges and unsafe lesson links', () => {
    const cycle = backup(); cycle.units[0].parentId = uid; expect(validateStudyBackup(cycle, {}).some((error) => error.includes('cycle'))).toBe(true);
    const page = backup(); page.units[0].pageEnd = 4; expect(validateStudyBackup(page, {}).length).toBeGreaterThan(0);
    const url = backup(); url.units[0].sourceUrl = 'javascript:alert(1)'; expect(validateStudyBackup(url, {}).length).toBeGreaterThan(0);
  });
  it('checks annotation ownership and preserves the native portable highlight payload', () => {
    const valid = backup(); valid.annotations.push({ id: 'highlight', resourceId: rid, unitId: uid, page: 2, text: 'Selected text', comment: 'My annotation', kind: 'annotation', color: '#facc15', data: { annotation: { id: 'highlight', pageIndex: 1, type: 9, rect: { origin: { x: 10, y: 10 }, size: { width: 20, height: 10 } } } }, createdAt: '2026-10-24T00:00:00Z' });
    expect(validateStudyBackup(valid, {})).toEqual([]); valid.annotations[0].unitId = rid; expect(validateStudyBackup(valid, {}).length).toBeGreaterThan(0);
  });
});
