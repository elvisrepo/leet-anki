import { expect, it } from 'vitest';
import { browserDockLayout } from '../desktop/browser-dock.mjs';
import { readStudyLayout } from '../lib/study-dock-layout';
import { readPracticeLayout } from '../lib/practice-dock-layout';
import { readNotesLayout } from '../lib/notes-dock-layout';
it('positions browser and toolbar within the app surface, including zoom and find controls', () => {
  const app = { x: 0, y: 44, width: 1200, height: 900 };
  expect(browserDockLayout({ x: 100, y: 200, width: 500, height: 600 }, app)).toEqual({ controls: { x: 100, y: 244, width: 500, height: 118 }, browser: { x: 100, y: 362, width: 500, height: 482 } });
  expect(browserDockLayout({ x: 100, y: 200, width: 500, height: 600 }, app, 1.25, true)).toEqual({ controls: { x: 125, y: 294, width: 625, height: 158 }, browser: { x: 125, y: 452, width: 625, height: 492 } });
  expect(browserDockLayout({ x: -20, y: 880, width: 1500, height: 500 }, app)).toEqual({ controls: { x: 0, y: 924, width: 1200, height: 20 }, browser: { x: 0, y: 944, width: 1200, height: 0 } });
  for (const value of [null, {}, { x: NaN, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: -1, height: 10 }]) expect(browserDockLayout(value, app)).toBeNull();
});
it('restores browser references in each workspace without allowing arbitrary native components', () => {
  const grid = { root: { type: 'branch', data: [], size: 0 }, width: 1000, height: 700, orientation: 'HORIZONTAL' };
  const layout = (namespace: string) => ({ grid, panels: { browser: { id: 'browser', contentComponent: namespace, params: namespace === 'study' ? { kind: 'browser' } : { id: 'browser' } } } });
  expect(readStudyLayout({ version: 1, ownerId: 'note', layout: layout('study') }, 'note')).not.toBeNull();
  expect(readPracticeLayout({ version: 1, problemId: 1, layout: layout('practice') }, 1)).not.toBeNull();
  expect(readNotesLayout({ version: 1, workspaceId: 'notes', layout: layout('notes') })).not.toBeNull();
  expect(readNotesLayout({ version: 1, workspaceId: 'notes', layout: layout('native-webview') })).toBeNull();
});
