import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { browserFind } from '../desktop/find-in-page.mjs';
import { workspaceLayout } from '../desktop/policy.mjs';

it('keeps searches per tab, ignores stale results, clears highlights, and searches again after navigation', () => {
  let sequence = 0;
  const contents = Object.assign(new EventEmitter(), { findInPage: vi.fn(() => ++sequence), stopFindInPage: vi.fn(), isDestroyed: () => false });
  const changed = vi.fn(), find = browserFind(contents, changed);
  find.open(); find.search('quartz');
  contents.emit('found-in-page', {}, { requestId: 1, matches: 3, activeMatchOrdinal: 1, finalUpdate: true });
  expect(find.state()).toMatchObject({ open: true, text: 'quartz', matches: 3, active: 1, searching: false });
  find.search('another');
  contents.emit('found-in-page', {}, { requestId: 1, matches: 10, activeMatchOrdinal: 2, finalUpdate: true });
  expect(find.state().matches).toBe(0);
  contents.emit('found-in-page', {}, { requestId: 2, matches: 1, activeMatchOrdinal: 1, finalUpdate: true });
  expect(find.state().matches).toBe(1);
  find.search('another', true, false);
  expect(contents.findInPage).toHaveBeenLastCalledWith('another', { forward: false, findNext: false });
  find.search(''); expect(contents.stopFindInPage).toHaveBeenCalledWith('clearSelection');
  find.search('quartz'); contents.emit('did-navigate'); expect(find.state().searching).toBe(true);
  contents.emit('did-finish-load'); expect(contents.findInPage).toHaveBeenLastCalledWith('quartz', { forward: true, findNext: true });
  find.close(); contents.emit('found-in-page', {}, { requestId: sequence, matches: 99, activeMatchOrdinal: 99, finalUpdate: true });
  expect(find.state()).toMatchObject({ open: false, matches: 0, searching: false });
  expect(() => find.search('x'.repeat(2001))).toThrow('2,000');
  const other = browserFind(Object.assign(new EventEmitter(), { findInPage: vi.fn(), stopFindInPage: vi.fn(), isDestroyed: () => false }), vi.fn());
  expect(other.state()).toMatchObject({ open: false, text: '' });
});

it('reserves space for find controls without changing the app pane bounds', () => {
  const normal = workspaceLayout(1440, 900, true), find = workspaceLayout(1440, 900, true, 0.42, true);
  expect(find.app).toEqual(normal.app);
  expect(find.browser.y).toBe(normal.browser.y + 40);
  expect(find.browser.height).toBe(normal.browser.height - 40);
});
