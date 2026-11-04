import { expect, it } from 'vitest';
import { MAX_TABS } from '../desktop/policy.mjs';
import { closedTabs } from '../desktop/closed-tabs.mjs';

it('reopens in reverse closure order with only safe URL, pin state, and strip position', () => {
  const history = closedTabs();
  history.remember({ url: 'https://example.com/one', pinned: true, index: 0, form: 'do not retain' });
  history.remember({ url: 'https://example.com/two', pinned: false, index: 3 });
  const restored: { url: string; pinned: boolean; index: number }[] = [];
  history.reopen(value => { restored.push(value); return true; });
  history.reopen(value => { restored.push(value); return true; });
  expect(restored).toEqual([{ url: 'https://example.com/two', pinned: false, index: 3 }, { url: 'https://example.com/one', pinned: true, index: 0 }]);
  expect(history.count).toBe(0);
  expect(history.reopen(() => true)).toBeUndefined();
  for (const url of ['javascript:alert(1)', 'file:///tmp/a', 'https://user:secret@example.com']) history.remember({ url });
  expect(history.count).toBe(0);
});

it('bounds metadata and retains the last entry when a tab cannot be opened', () => {
  const history = closedTabs();
  for (let index = 0; index < 25; index++) history.remember({ url: `https://example.com/${index}`, index });
  expect(history.count).toBe(20);
  history.reopen(() => undefined); expect(history.count).toBe(20);
  expect(() => history.reopen(() => { throw new Error('creation failed'); })).toThrow(); expect(history.count).toBe(20);
  let last;
  history.reopen(value => { last = value; return true; });
  expect(last).toEqual({ url: 'https://example.com/24', index: Math.min(24, MAX_TABS - 1), pinned: false });
  expect(closedTabs().count).toBe(0);
});
