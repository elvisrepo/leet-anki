import { expect, it } from 'vitest';
import { readNotesLayout } from '../lib/notes-dock-layout';
const valid = { version: 1, workspaceId: 'notes', layout: { grid: { root: { type: 'branch', data: [], size: 0 }, width: 1000, height: 700, orientation: 'HORIZONTAL' }, panels: { editor: { id: 'editor', contentComponent: 'notes', params: { id: 'editor' } }, graph: { id: 'graph', contentComponent: 'notes', params: { id: 'graph' } } } } };
it('shares a Notes arrangement across selected notes using view references only', () => {
  expect(readNotesLayout(JSON.parse(JSON.stringify(valid)))).toEqual(valid.layout);
  expect(readNotesLayout({ ...valid, workspaceId: 'practice' })).toBeNull();
  expect(readNotesLayout({ ...valid, version: 2 })).toBeNull();
  expect(readNotesLayout({ ...valid, layout: { ...valid.layout, panels: { editor: null } } })).toBeNull();
  expect(readNotesLayout({ ...valid, layout: { ...valid.layout, panels: { editor: { id: 'editor', contentComponent: 'practice', params: { id: 'editor' } } } } })).toBeNull();
  expect(readNotesLayout({ ...valid, layout: { ...valid.layout, popoutGroups: [{}] } })).toBeNull();
});
