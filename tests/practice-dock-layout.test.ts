import { expect, it } from 'vitest';
import { readPracticeLayout } from '../lib/practice-dock-layout';
const valid = { version: 1, problemId: 7, layout: { grid: { root: { type: 'branch', data: [], size: 0 }, width: 1000, height: 700, orientation: 'HORIZONTAL' }, panels: { code: { id: 'code', contentComponent: 'practice', params: { id: 'code' } } } } };
it('restores only known panes for the matching problem', () => {
  expect(readPracticeLayout(valid, 7)).toEqual(valid);
  expect(readPracticeLayout({ ...valid, layout: { ...valid.layout, panels: { code: null } } }, 7)).toBeNull();
  expect(readPracticeLayout(valid, 8)).toBeNull();
  expect(readPracticeLayout({ ...valid, version: 2 }, 7)).toBeNull();
  expect(readPracticeLayout({ ...valid, layout: { ...valid.layout, panels: { code: { id: 'code', contentComponent: 'external', params: { id: 'code' } } } } }, 7)).toBeNull();
  expect(readPracticeLayout({ ...valid, layout: { ...valid.layout, panels: { notes: valid.layout.panels.code } } }, 7)).toBeNull();
  expect(readPracticeLayout({ ...valid, layout: { ...valid.layout, popoutGroups: [{}] } }, 7)).toBeNull();
});
it('restores a study reference pane alongside the existing practice panes', () => {
  const saved = { ...valid, layout: { ...valid.layout, panels: { ...valid.layout.panels, reference: { id: 'reference', contentComponent: 'practice', params: { id: 'reference' } } } } };
  expect(readPracticeLayout(saved, 7)).toEqual(saved);
});
