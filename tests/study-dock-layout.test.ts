import { expect, it } from 'vitest';
import { paneId, readStudyLayout } from '../lib/study-dock-layout';
const valid = { version: 1, ownerId: 'notebook', layout: { grid: { root: { type: 'branch', data: [], size: 0 }, width: 1000, height: 700, orientation: 'HORIZONTAL' }, panels: { source: { id: 'source', contentComponent: 'study', params: { kind: 'source' } }, 'block:diagram': { id: 'block:diagram', contentComponent: 'study', params: { kind: 'block', blockId: 'diagram' } } } } };
it('restores content references without embedding or duplicating notebook data', () => {
  expect(readStudyLayout(JSON.parse(JSON.stringify(valid)), 'notebook')).toEqual(valid);
  expect(paneId({ kind: 'block', blockId: 'diagram' })).toBe('block:diagram');
  expect(paneId({ kind: 'material', resourceId: 'book' })).toBe('material:book');
});
it('rejects other notebooks, unknown renderers, mismatched IDs and popout windows', () => {
  expect(readStudyLayout(valid, 'another')).toBeNull();
  expect(readStudyLayout({ ...valid, version: 2 }, 'notebook')).toBeNull();
  expect(readStudyLayout({ ...valid, layout: { ...valid.layout, panels: { source: { contentComponent: 'iframe', params: { kind: 'source' } } } } }, 'notebook')).toBeNull();
  expect(readStudyLayout({ ...valid, layout: { ...valid.layout, panels: { fake: { contentComponent: 'study', params: { kind: 'source' } } } } }, 'notebook')).toBeNull();
  expect(readStudyLayout({ ...valid, layout: { ...valid.layout, popoutGroups: [{}] } }, 'notebook')).toBeNull();
});
it('restores file viewer references scoped to a chosen folder', () => {
  const params = { kind: 'file' as const, folderId: '2d543a14-a489-42e2-8c81-5f2473299d57', relativePath: 'src/main.ts' };
  const id = paneId(params);
  const layout = { ...valid, layout: { ...valid.layout, panels: { [id]: { id, contentComponent: 'study', params } } } };
  expect(readStudyLayout(layout, 'notebook')).toEqual(layout);
  const invalid = { ...params, relativePath: '../main.ts' };
  expect(readStudyLayout({ ...layout, layout: { ...layout.layout, panels: { [paneId(invalid)]: { contentComponent: 'study', params: invalid } } } }, 'notebook')).toBeNull();
});
