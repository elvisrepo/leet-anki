import { expect, it, vi } from 'vitest';
import { createAppHistory } from '../lib/app-history';

function fixture() {
  const entries: { state: unknown; url?: string | URL | null }[] = [{ state: { __NA: true, tree: ['notes'] }, url: '/notes' }];
  let index = 0;
  const history = {
    get state() { return entries[index].state; },
    pushState(state: unknown, _unused: string, url?: string | URL | null) { entries.splice(index + 1); entries.push({ state, url }); index++; },
    replaceState(state: unknown, _unused: string, url?: string | URL | null) { entries[index] = { state, url: url ?? entries[index].url }; },
    back: vi.fn(() => { index--; }), forward: vi.fn(() => { index++; }),
  };
  const saved = new Map<string, string>();
  const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } };
  const navigation = createAppHistory(history, storage, 'session', vi.fn());
  return { history, storage, navigation, entries };
}
it('supports back, forward, replacement and branching without losing Next history state', () => {
  const { history, navigation, entries } = fixture();
  expect(navigation.snapshot()).toBe('0:0'); navigation.back(); expect(history.back).not.toHaveBeenCalled();
  history.replaceState({ __NA: true, tree: ['expanded-graph'] }, '', '/notes?graph=expanded');
  expect(navigation.snapshot()).toBe('0:0');
  history.pushState({ __NA: true, tree: ['problem-note'] }, '', '/notes/problem/16');
  expect(navigation.snapshot()).toBe('1:0');
  expect(history.state).toMatchObject({ __NA: true, tree: ['problem-note'] });
  navigation.back(); navigation.pop();
  expect(navigation.snapshot()).toBe('0:1'); expect(entries[0].url).toBe('/notes?graph=expanded');
  navigation.forward(); navigation.pop(); expect(navigation.snapshot()).toBe('1:0');
  navigation.back(); navigation.pop(); history.pushState({}, '', '/cards');
  expect(entries).toHaveLength(2); expect(navigation.snapshot()).toBe('1:0'); navigation.forward(); expect(history.forward).toHaveBeenCalledTimes(1);
});
it('restores navigation availability across reload and works when storage is blocked', () => {
  const { history, storage, navigation } = fixture();
  history.pushState({}, '', '/study'); history.pushState({}, '', '/notes');
  navigation.back(); navigation.pop();
  const restored = createAppHistory(history, storage, 'new-session', vi.fn());
  expect(restored.snapshot()).toBe('1:1');
  const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  expect(() => createAppHistory(history, denied, 'private', vi.fn())).not.toThrow();
});
