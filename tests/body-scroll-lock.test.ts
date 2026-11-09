import { afterEach, expect, it, vi } from 'vitest';
import { lockBodyScroll } from '../lib/body-scroll-lock';
afterEach(() => vi.unstubAllGlobals());
it.each([true, false])('keeps scrolling locked while search hands off to a notes preview (close search first: %s)', closeSearchFirst => {
  const style = { overflow: 'clip' };
  vi.stubGlobal('document', { body: { style } });
  const search = lockBodyScroll(), preview = lockBodyScroll();
  expect(style.overflow).toBe('hidden');
  const first = closeSearchFirst ? search : preview, last = closeSearchFirst ? preview : search;
  first(); first();
  expect(style.overflow).toBe('hidden');
  last();
  expect(style.overflow).toBe('clip');
});
