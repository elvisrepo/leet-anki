import { readFile, stat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { MAX_EXTENSIONS } from './browser-tools-store.mjs';

export async function inspectExtension(directory) {
  const resolved = await realpath(directory), file = path.join(resolved, 'manifest.json');
  if ((await stat(file)).size > 1_000_000) throw new Error('The extension manifest is too large.');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  if (![2, 3].includes(manifest.manifest_version) || typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 200) throw new Error('Choose an unpacked extension folder containing a valid manifest.json.');
  const permissions = [...(Array.isArray(manifest.permissions) ? manifest.permissions : []), ...(Array.isArray(manifest.host_permissions) ? manifest.host_permissions : []), ...(Array.isArray(manifest.content_scripts) ? manifest.content_scripts.flatMap(script => Array.isArray(script.matches) ? script.matches : []) : [])].filter(item => typeof item === 'string');
  return { directory: resolved, name: manifest.name, permissions: [...new Set(permissions)].slice(0, 60), manifest };
}

export function extensionPage(extension, kind) {
  const manifest = extension.manifest;
  const page = kind === 'popup' ? (manifest.action || manifest.browser_action)?.default_popup : manifest.options_ui?.page || manifest.options_page;
  if (typeof page !== 'string' || !page) return null;
  try { const url = new URL(page, `chrome-extension://${extension.id}/`); return url.protocol === 'chrome-extension:' && url.hostname === extension.id ? url.href : null; } catch { return null; }
}

/** Extensions are loaded only into the remote browser session, never the app. */
export async function browserExtensions(store, api) {
  const loaded = new Map(), errors = new Map(); let pending = Promise.resolve();
  async function load(item) {
    const extension = await api.loadExtension(item.directory, { allowFileAccess: false });
    loaded.set(item.id, extension); errors.delete(item.id); return extension;
  }
  for (const item of store.state().extensions.filter(row => row.enabled)) {
    try { await load(item); } catch (error) { errors.set(item.id, String(error.message).slice(0, 600)); }
  }
  return {
    state: () => store.state().extensions.map(item => ({ ...item, loaded: loaded.has(item.id), error: errors.get(item.id) || '',
      version: loaded.get(item.id)?.version || '', popup: loaded.has(item.id) && Boolean(extensionPage(loaded.get(item.id), 'popup')), options: loaded.has(item.id) && Boolean(extensionPage(loaded.get(item.id), 'options')) })),
    page(id, kind) { const item = loaded.get(id); return item ? extensionPage(item, kind) : null; },
    change(action, input) {
      const operation = pending.catch(() => {}).then(async () => {
        if (action === 'install') {
          if (store.state().extensions.length >= MAX_EXTENSIONS) throw new Error(`Keep up to ${MAX_EXTENSIONS} extensions.`);
          if (store.state().extensions.some(item => item.directory === input.directory)) throw new Error('This extension is already added.');
          const item = { id: randomUUID(), directory: input.directory, name: input.name, enabled: true };
          const extension = await load(item); item.name = extension.name.slice(0, 200);
          try { await store.change(value => ({ ...value, extensions: [...value.extensions, item] })); }
          catch (error) { api.removeExtension(extension.id); loaded.delete(item.id); throw error; }
          return;
        }
        const item = store.state().extensions.find(row => row.id === input.id);
        if (!item) throw new Error('This extension no longer exists.');
        if (action === 'enable') {
          if (loaded.has(item.id)) return;
          let extension;
          try {
            extension = await load(item);
            await store.change(value => ({ ...value, extensions: value.extensions.map(row => row.id === item.id ? { ...row, enabled: true, name: extension.name.slice(0, 200) } : row) }));
          } catch (error) { if (extension) { api.removeExtension(extension.id); loaded.delete(item.id); } errors.set(item.id, String(error.message).slice(0, 600)); throw error; }
        } else if (action === 'disable' || action === 'remove') {
          await store.change(value => ({ ...value, extensions: action === 'remove' ? value.extensions.filter(row => row.id !== item.id) : value.extensions.map(row => row.id === item.id ? { ...row, enabled: false } : row) }));
          if (loaded.has(item.id)) api.removeExtension(loaded.get(item.id).id);
          loaded.delete(item.id); errors.delete(item.id);
        } else throw new Error('Unknown extension action.');
      });
      pending = operation; return operation;
    },
  };
}
