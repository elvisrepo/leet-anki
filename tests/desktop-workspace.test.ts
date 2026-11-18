import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { appLocation, fitWindow, restoreWorkspace } from '../desktop/workspace-state.mjs';
import { MAX_TABS } from '../desktop/policy.mjs';
import { workspaceStore } from '../desktop/workspace-store.mjs';
const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });

describe('desktop workspace restoration', () => {
  it('migrates pane-only preferences and safely defaults damaged state', () => {
    const old = restoreWorkspace({ visible: false, ratio: 0.6 });
    expect(old.visible).toBe(false); expect(old.ratio).toBe(0.6);
    expect(old.appZoom).toBe(1);
    expect(old.tabs).toEqual(['https://www.google.com/']); expect(old.appPath).toBe('/');
    for (const invalid of [null, [], 'invalid', { ratio: Infinity, bounds: { x: 0 } }]) {
      expect(restoreWorkspace(invalid).ratio).toBe(0.42);
      expect(restoreWorkspace(invalid).bounds).toBeNull();
    }
  });
  it('remembers safe app routes across local port changes and excludes API/auth/external pages', () => {
    expect(appLocation('http://localhost:3210/notes/abc?view=recent#heading', 'http://localhost:3210')).toBe('/notes/abc?view=recent#heading');
    expect(restoreWorkspace({ appPath: '/problems/two-sum/solve?tab=solution' }).appPath).toBe('/problems/two-sum/solve?tab=solution');
    for (const url of ['https://evil.test/notes', '//evil.test/notes', '/api/import', '/login?token=secret', '/logout', 'javascript:alert(1)', '/\\evil.test/notes', '/notes\n']) expect(appLocation(url)).toBeNull();
    expect(appLocation('http://localhost:3000/notes', 'http://localhost:3210')).toBeNull();
  });
  it('retains order/duplicates, selected tab and hidden/empty panes while filtering unsafe URLs', () => {
    const saved = restoreWorkspace({ visible: false, ratio: 0.57, tabs: ['https://a.test', 'file:///etc/passwd', 'https://b.test', 'https://a.test'], activeTab: 2 });
    expect(saved.tabs).toEqual(['https://a.test/', 'https://b.test/', 'https://a.test/']);
    expect(saved.activeTab).toBe(1); expect(saved.visible).toBe(false);
    expect(restoreWorkspace({ visible: false, tabs: [] }).tabs).toEqual([]);
    expect(restoreWorkspace({ tabs: ['data:bad', 'https://user:password@a.test'] }).tabs).toEqual(['https://www.google.com/']);
    expect(restoreWorkspace({ tabs: Array(MAX_TABS + 2).fill('https://a.test'), activeTab: MAX_TABS + 1 }).tabs).toHaveLength(MAX_TABS);
    expect(restoreWorkspace({ tabs: ['https://a.test'], activeTab: 99 }).activeTab).toBe(0);
    expect(restoreWorkspace({ ratio: 3 }).ratio).toBe(0.65);
  });
  it('fits windows to available displays including removed and negative-coordinate monitors', () => {
    const primary = { x: 0, y: 0, width: 1920, height: 1040 }, left = { x: -1600, y: 0, width: 1600, height: 900 };
    const saved = { x: -1500, y: 50, width: 1100, height: 700 };
    expect(fitWindow(saved, [primary, left])).toMatchObject(saved);
    expect(fitWindow(saved, [primary])).toMatchObject({ x: 410, y: 170, width: 1100, height: 700 });
    const small = fitWindow({ x: 9000, y: 9000, width: 4000, height: 2000 }, [{ x: 0, y: 0, width: 800, height: 500 }]);
    expect(small).toEqual({ x: 0, y: 0, width: 800, height: 500, minWidth: 800, minHeight: 500 });
  });
  it('restores pinned tabs first and preserves the selected tab through filtering and sorting', async () => {
    const saved = restoreWorkspace({ tabs: ['https://a.test', 'file:///bad', 'https://b.test', 'https://c.test'], pinnedTabs: [false, true, true, 'true'], activeTab: 0 });
    expect(saved.tabs).toEqual(['https://b.test/', 'https://a.test/', 'https://c.test/']);
    expect(saved.pinnedTabs).toEqual([true, false, false]); expect(saved.activeTab).toBe(1);
    expect(restoreWorkspace(saved)).toEqual(saved);
    expect(restoreWorkspace({ tabs: ['https://a.test'] }).pinnedTabs).toEqual([false]);
    expect(restoreWorkspace({ visible: false, tabs: [] }).pinnedTabs).toEqual([]);
    const directory = await mkdtemp(path.join(tmpdir(), 'leetanki-pins-')); directories.push(directory);
    const store = workspaceStore(path.join(directory, 'workspace.json')); await store.save(saved);
    expect(await store.read()).toEqual(saved);
  });
  it('writes the newest complete snapshot atomically and tolerates truncated or oversized files', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'leetanki-workspace-')); directories.push(directory);
    const file = path.join(directory, 'workspace.json');
    const store = workspaceStore(file);
    expect((await store.read()).appPath).toBe('/');
    await Promise.all([
      store.save({ appPath: '/notes', tabs: ['https://a.test'], activeTab: 0 }),
      store.save({ appPath: '/study', appZoom: 1.25, visible: false, ratio: 0.51, tabs: ['https://b.test'], activeTab: 0, maximized: true, recording: true, timerRunning: true }),
    ]);
    expect(await store.read()).toMatchObject({ appPath: '/study', appZoom: 1.25, visible: false, ratio: 0.51, tabs: ['https://b.test/'], maximized: true });
    const data = JSON.parse(await readFile(file, 'utf8'));
    expect(data).not.toHaveProperty('recording'); expect(data).not.toHaveProperty('timerRunning');
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    await writeFile(file, '{'); expect((await store.read()).appPath).toBe('/');
    await writeFile(file, ' '.repeat(128_001)); expect((await store.read()).appPath).toBe('/');
    await store.save({ appPath: '/review' }); expect((await store.read()).appPath).toBe('/review');
    await mkdir(`${file}.tmp`);
    await expect(store.save({ appPath: '/analytics' })).rejects.toThrow();
    expect((await store.read()).appPath).toBe('/review');
    await rm(`${file}.tmp`, { recursive: true });
    await store.save({ appPath: '/analytics' }); expect((await store.read()).appPath).toBe('/analytics');
  });
});
