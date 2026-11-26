import { readFile, writeFile, mkdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { webUrl } from './policy.mjs';

/** @typedef {{ id: string, title: string, url: string, folder: string }} Bookmark */
/** @typedef {{ id: string, directory: string, name: string, enabled: boolean }} BrowserExtension */
/** @typedef {{ version: number, bookmarks: Bookmark[], extensions: BrowserExtension[], siteZoom: Record<string, number> }} BrowserSettings */

export const MAX_BOOKMARKS = 500, MAX_EXTENSIONS = 20;
/** @returns {BrowserSettings} */
export function validateBrowserTools(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.bookmarks) || !Array.isArray(value.extensions) || value.bookmarks.length > MAX_BOOKMARKS || value.extensions.length > MAX_EXTENSIONS) throw new Error('Invalid browser settings.');
  const ids = new Set();
  const bookmarks = value.bookmarks.map(item => {
    if (!item || typeof item.id !== 'string' || item.id.length > 80 || ids.has(item.id) || !webUrl(item.url) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 200 || typeof item.folder !== 'string' || item.folder.length > 80) throw new Error('Invalid bookmark.');
    ids.add(item.id); return { id: item.id, url: webUrl(item.url), title: item.title.trim(), folder: item.folder.trim() };
  });
  const directories = new Set();
  const extensions = value.extensions.map(item => {
    if (!item || typeof item.id !== 'string' || item.id.length > 80 || ids.has(item.id) || typeof item.directory !== 'string' || item.directory.length > 4096 || !path.isAbsolute(item.directory) || directories.has(item.directory) || typeof item.name !== 'string' || item.name.length > 200 || typeof item.enabled !== 'boolean') throw new Error('Invalid extension settings.');
    ids.add(item.id); directories.add(item.directory); return { id: item.id, directory: item.directory, name: item.name, enabled: item.enabled };
  });
  const siteZoom = {};
  if (value.siteZoom !== undefined && (!value.siteZoom || typeof value.siteZoom !== 'object' || Array.isArray(value.siteZoom) || Object.keys(value.siteZoom).length > 200)) throw new Error('Invalid site zoom settings.');
  for (const [origin, factor] of Object.entries(value.siteZoom || {})) {
    if (!webUrl(origin) || new URL(origin).origin !== origin || typeof factor !== 'number' || !Number.isFinite(factor) || factor < 0.5 || factor > 2) throw new Error('Invalid site zoom settings.');
    if (factor !== 1) siteZoom[origin] = factor;
  }
  return { version: 1, bookmarks, extensions, siteZoom };
}

/** Validate before an atomic replacement; failures leave the current file intact. */
export async function browserToolsStore(file) {
  /** @type {BrowserSettings} */
  let value = { version: 1, bookmarks: [], extensions: [], siteZoom: {} };
  let error = '', pending = Promise.resolve();
  try {
    if ((await stat(file)).size > 1_000_000) throw new Error('Too large');
    value = validateBrowserTools(JSON.parse(await readFile(file, 'utf8')));
  } catch (cause) {
    if (cause.code !== 'ENOENT') error = 'Browser settings could not be read. The existing file has been preserved. Check browser-tools.json in the desktop profile, then restart.';
  }
  const store = {
    state: () => ({ ...structuredClone(value), error }),
    /** @param {(value: BrowserSettings) => BrowserSettings} mutator */
    change(mutator) {
      const operation = pending.catch(() => {}).then(async () => {
        if (error) throw new Error(error);
        const next = validateBrowserTools(mutator(structuredClone(value)));
        if (Buffer.byteLength(JSON.stringify(next)) > 1_000_000) throw new Error('Browser settings are too large. Shorten bookmark addresses or remove unused items.');
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
        await rename(`${file}.tmp`, file); value = next;
      });
      pending = operation; return operation;
    },
  };
  const restore = path.join(path.dirname(file), 'browser-bookmarks.json.restore');
  if (!error) try {
    if ((await stat(restore)).size > 1_000_000) throw new Error('Too large');
    const { bookmarks } = JSON.parse(await readFile(restore, 'utf8'));
    await store.change(current => ({ ...current, bookmarks }));
    await unlink(restore);
  } catch (cause) {
    if (cause.code !== 'ENOENT') error = 'Restored bookmarks could not be applied. Check browser-bookmarks.json.restore in the desktop profile.';
  }
  return store;
}

export function saveBookmark(value, input) {
  if (!input || (input.id !== undefined && typeof input.id !== 'string') || !webUrl(input.url) || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200 || typeof input.folder !== 'string' || input.folder.length > 80) throw new Error('Use a title, an HTTP(S) address, and an optional folder name.');
  if (input.id && !value.bookmarks.some(item => item.id === input.id)) throw new Error('This bookmark no longer exists.');
  const item = { id: input.id || randomUUID(), title: input.title.trim(), url: webUrl(input.url), folder: input.folder.trim() };
  const exists = value.bookmarks.findIndex(row => row.id === item.id);
  if (exists >= 0) value.bookmarks[exists] = item; else value.bookmarks.push(item);
  if (value.bookmarks.length > MAX_BOOKMARKS) throw new Error(`Keep up to ${MAX_BOOKMARKS} bookmarks.`);
  return value;
}
