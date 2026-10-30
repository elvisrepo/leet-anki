import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { expect, it, vi } from 'vitest';
import { browserToolsStore, validateBrowserTools } from '../desktop/browser-tools-store.mjs';
import { nextZoom, siteZoom, zoomOrigin } from '../desktop/site-zoom.mjs';

it('uses safe origins and bounded zoom steps, with backward-compatible settings', () => {
  expect(zoomOrigin('https://example.com/a?q=private#anchor')).toBe('https://example.com');
  expect(zoomOrigin('https://example.com:8443/a')).toBe('https://example.com:8443');
  expect(zoomOrigin('file:///tmp/a')).toBeNull();
  expect(nextZoom(1, 'in')).toBe(1.1); expect(nextZoom(1.1, 'in')).toBe(1.25);
  expect(nextZoom(2, 'in')).toBe(2); expect(nextZoom(0.5, 'out')).toBe(0.5);
  expect(nextZoom(1.5, 'reset')).toBe(1);
  const legacy = { version: 1, bookmarks: [], extensions: [] };
  expect(validateBrowserTools(legacy).siteZoom).toEqual({});
  for (const siteZoom of [{ 'https://example.com/path': 1.25 }, { 'https://example.com': 5 }, { 'https://example.com': NaN }, Object.fromEntries([['__proto__', 1.25]])]) {
    expect(() => validateBrowserTools({ ...legacy, siteZoom })).toThrow();
  }
});

it('persists changes, updates same-site views only, serializes shortcuts, and resets without retaining default entries', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'leet-zoom-'));
  try {
    const file = path.join(directory, 'browser-tools.json'), store = await browserToolsStore(file);
    const view = (url: string) => { let factor = 1; return { getURL: () => url, isDestroyed: () => false, getZoomFactor: () => factor, setZoomFactor: vi.fn((value: number) => { factor = value; }) }; };
    const a = view('https://example.com/a'), b = view('https://example.com/b'), other = view('https://another.test/a');
    const zoom = siteZoom(store, () => [a, b, other], vi.fn());
    await Promise.all([zoom.change(a.getURL(), 'in'), zoom.change(a.getURL(), 'in')]);
    expect(a.getZoomFactor()).toBe(1.25); expect(b.getZoomFactor()).toBe(1.25); expect(other.setZoomFactor).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(file, 'utf8')).siteZoom).toEqual({ 'https://example.com': 1.25 });
    const reloaded = siteZoom(await browserToolsStore(file), () => [], vi.fn()), restoredView = view('https://example.com/new');
    reloaded.apply(restoredView); expect(restoredView.getZoomFactor()).toBe(1.25);
    await expect(zoom.change(a.getURL(), 3)).rejects.toThrow('50%');
    await expect(zoom.change('javascript:alert(1)', 'in')).rejects.toThrow('HTTP(S)');
    await zoom.change(a.getURL(), 'reset'); expect(a.getZoomFactor()).toBe(1); expect(store.state().siteZoom).toEqual({});
  } finally { await rm(directory, { recursive: true, force: true }); }
});
