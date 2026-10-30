import { mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { browserToolsStore, saveBookmark } from '../desktop/browser-tools-store.mjs';
import { browserExtensions, extensionPage, inspectExtension } from '../desktop/browser-extensions.mjs';

describe('Desktop bookmarks and extensions', () => {
  it('persists serialized bookmark edits, folders, and deletions; rejects unsafe addresses and preserves corrupt files', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'leet-browser-'));
    try {
      const file = path.join(directory, 'browser-tools.json'), store = await browserToolsStore(file);
      await Promise.all(['First', 'Second'].map(title => store.change(value => saveBookmark(value, { title, url: `https://example.com/${title}`, folder: 'Study' }))));
      expect(store.state().bookmarks).toHaveLength(2);
      const id = store.state().bookmarks[0].id;
      await store.change(value => saveBookmark(value, { id, title: 'Renamed', url: 'https://example.com/', folder: '' }));
      const reopened = await browserToolsStore(file);
      expect(reopened.state().bookmarks[0]).toMatchObject({ id, title: 'Renamed', folder: '' });
      for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'https://user:secret@example.com/']) await expect(store.change(value => saveBookmark(value, { title: 'Unsafe', url, folder: '' }))).rejects.toThrow();
      expect(store.state().bookmarks).toHaveLength(2);
      await store.change(value => ({ ...value, bookmarks: value.bookmarks.filter(item => item.id !== id) }));
      expect((await browserToolsStore(file)).state().bookmarks).toHaveLength(1);
      await writeFile(file, 'broken settings');
      const broken = await browserToolsStore(file);
      expect(broken.state().error).toContain('preserved');
      await expect(broken.change(value => value)).rejects.toThrow('preserved');
      expect(await readFile(file, 'utf8')).toBe('broken settings');
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  it('loads enabled extensions at startup, reports failures, and persists enable/disable/remove', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'leet-extensions-'));
    try {
      const store = await browserToolsStore(path.join(directory, 'browser-tools.json'));
      const manifest = { manifest_version: 3, name: 'Fixture', version: '1.0', permissions: ['storage'], content_scripts: [{ matches: ['https://example.com/*'] }], action: { default_popup: 'popup.html' }, options_ui: { page: 'options.html' } };
      const folder = path.join(directory, 'fixture'); await mkdir(folder); await writeFile(path.join(folder, 'manifest.json'), JSON.stringify(manifest));
      const inspected = await inspectExtension(folder); expect(inspected.permissions).toEqual(['storage', 'https://example.com/*']);
      const api = { loadExtension: vi.fn(async () => ({ id: 'a'.repeat(32), name: 'Fixture', version: '1.0', manifest })), removeExtension: vi.fn() };
      const manager = await browserExtensions(store, api);
      await manager.change('install', inspected);
      expect(api.loadExtension).toHaveBeenCalledWith(folder, { allowFileAccess: false });
      expect(manager.state()[0]).toMatchObject({ loaded: true, enabled: true, popup: true, options: true });
      const id = manager.state()[0].id;
      expect(manager.page(id, 'popup')).toBe(`chrome-extension://${'a'.repeat(32)}/popup.html`);
      await expect(manager.change('install', inspected)).rejects.toThrow('already added');
      await manager.change('disable', { id });
      expect(manager.state()[0]).toMatchObject({ loaded: false, enabled: false }); expect(api.removeExtension).toHaveBeenCalled();
      await manager.change('enable', { id }); expect(manager.state()[0].loaded).toBe(true);
      const reloaded = await browserExtensions(await browserToolsStore(path.join(directory, 'browser-tools.json')), api);
      expect(reloaded.state()[0].loaded).toBe(true);
      const failing = await browserExtensions(store, { ...api, loadExtension: async () => { throw new Error('Unsupported extension'); } });
      expect(failing.state()[0]).toMatchObject({ loaded: false, enabled: true, error: 'Unsupported extension' });
      await failing.change('disable', { id }); expect(store.state().extensions[0].enabled).toBe(false);
      await manager.change('remove', { id }); expect(store.state().extensions).toEqual([]);
      expect(extensionPage({ id: 'abc', manifest: { action: { default_popup: 'https://evil.example/' } } }, 'popup')).toBeNull();
      expect(extensionPage({ id: 'abc', manifest: { options_page: 'javascript:alert(1)' } }, 'options')).toBeNull();
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
