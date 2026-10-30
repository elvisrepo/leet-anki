import { expect, it } from 'vitest';
import { continueStudy, placeMaterial, studyMaterials, studyResumeHref } from '../lib/study-sequence';
import type { StudyResource } from '../lib/study';
const material = (id: string, extra: Partial<StudyResource> = {}): StudyResource => ({ id, title: id, topic: '', kind: 'external', sourceUrl: 'https://example.com', fileName: null, byteSize: 0, pageCount: null, outlineImported: false, lastUnitId: null, createdAt: '2026-01-01', topicId: 'topic', ...extra });
it('orders active siblings and places a material before/after without modifying the original order', () => {
  expect(studyMaterials([material('b', { sortOrder: 20 }), material('a'), material('gone', { deletedAt: '2026-01-01' }), material('other', { topicId: 'other' })], 'topic').map(item => item.id)).toEqual(['a', 'b']);
  const order = ['a', 'b', 'c'];
  expect(placeMaterial(order, 'c', 'a', 'before')).toEqual(['c', 'a', 'b']);
  expect(placeMaterial(order, 'a', 'b', 'after')).toEqual(['b', 'a', 'c']); expect(order).toEqual(['a', 'b', 'c']);
  expect(() => placeMaterial(order, 'a', 'outside', 'before')).toThrow('same topic');
});
it('continues recent unfinished work, starts in course order, and revisits a completed collection', () => {
  const materials = [material('a', { kind: 'pdf' }), material('b', { kind: 'youtube' }), material('c', { completed: true })];
  const targets = [
    { resourceId: 'a', hasOpened: true, updatedAt: '2026-01-01', lastPage: 17, lastSeconds: 0, unitTitle: 'Chapter two' },
    { resourceId: 'b', hasOpened: true, updatedAt: '2026-01-02', lastPage: 1, lastSeconds: 264, unitTitle: 'Lesson' },
    { resourceId: 'c', hasOpened: true, updatedAt: '2026-01-03', lastPage: 1, lastSeconds: 0, unitTitle: 'Finished' },
  ];
  expect(continueStudy(materials, targets)).toMatchObject({ material: { id: 'b' }, label: 'Continue', detail: '4:24' });
  expect(continueStudy(materials, [])).toMatchObject({ material: { id: 'a' }, label: 'Start' });
  expect(continueStudy(materials.map(item => ({ ...item, completed: true })), targets)).toMatchObject({ material: { id: 'c' }, label: 'Revisit' });
  expect(continueStudy([], [])).toBeNull(); expect(studyResumeHref('a b')).toBe('/study/a%20b?resume=1');
});
