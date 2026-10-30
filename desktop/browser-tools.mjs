import { BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { browserToolsStore, saveBookmark } from './browser-tools-store.mjs';
import { browserExtensions, inspectExtension } from './browser-extensions.mjs';
import { siteZoom, ZOOM_FACTORS } from './site-zoom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), page = pathToFileURL(path.join(here, 'browser-tools.html')).href;
export async function browserTools({ file, session, parent, navigate, changed, views = () => [], smoke = false }) {
  const store = await browserToolsStore(file), extensions = await browserExtensions(store, session.extensions);
  const zoom = siteZoom(store, views, changed);
  let window, section = 'bookmarks', edit = null, request = 0;
  const popups = new Set();
  const state = () => ({ bookmarks: store.state().bookmarks, extensions: extensions.state(), error: store.state().error, section, edit, request });
  const publish = () => { changed(); if (window && !window.isDestroyed()) window.webContents.send('browser-tools:changed'); };
  function open(next = 'bookmarks', bookmark = null) {
    section = next; edit = bookmark; request++;
    if (window && !window.isDestroyed()) { window.show(); window.focus(); window.webContents.send('browser-tools:changed'); return; }
    window = new BrowserWindow({ parent, width: 760, height: 760, minWidth: 480, minHeight: 480, title: 'Bookmarks & extensions · LeetAnki', backgroundColor: '#0b0d12', autoHideMenuBar: true,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: path.join(here, 'browser-tools-preload.cjs') } });
    window.setMenu(null);
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.on('closed', () => { window = null; });
    void window.loadFile(path.join(here, 'browser-tools.html'));
  }
  const trusted = event => window && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page;
  async function confirmExtension(info) {
    const result = await dialog.showMessageBox(window, { type: 'warning', title: 'Enable browser extension?', message: `Enable ${info.name}?`,
      detail: `This extension can read or change browser pages according to its permissions. Only enable extensions you trust.\n\nRequested access:\n${info.permissions.map(item => item.slice(0, 200)).join('\n').slice(0, 6000) || 'No permissions declared.'}\n\nElectron supports only some Chrome extension APIs; this extension may not work fully.`, buttons: ['Cancel', 'Enable extension'], defaultId: 0, cancelId: 0 });
    return result.response === 1;
  }
  function openExtension(id, kind) {
    const url = extensions.page(id, kind);
    if (!url) throw new Error('This extension has no available page of that type.');
    const origin = new URL(url).host;
    const popup = new BrowserWindow({ parent, width: kind === 'popup' ? 430 : 850, height: kind === 'popup' ? 600 : 750, title: 'Browser extension', autoHideMenuBar: true,
      webPreferences: { session, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
    popups.add(popup); popup.on('closed', () => popups.delete(popup)); popup.setMenu(null);
    const protect = (event, target) => { const value = new URL(target); if (value.protocol !== 'chrome-extension:' || value.host !== origin) event.preventDefault(); };
    popup.webContents.on('will-navigate', protect); popup.webContents.on('will-redirect', protect);
    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    void popup.loadURL(url).catch(() => {});
  }
  ipcMain.handle('browser-tools:state', event => { if (!trusted(event)) throw new Error('Untrusted browser settings request.'); return state(); });
  ipcMain.handle('browser-tools:run', async (event, action, input) => {
    if (!trusted(event)) throw new Error('Untrusted browser settings request.');
    try {
      if (action === 'bookmark-save') { await store.change(value => saveBookmark(value, input)); edit = null; }
      else if (action === 'bookmark-remove') { await store.change(value => ({ ...value, bookmarks: value.bookmarks.filter(item => item.id !== input?.id) })); edit = null; }
      else if (action === 'extension-add') {
        const selected = await dialog.showOpenDialog(window, { title: 'Choose unpacked extension folder', properties: ['openDirectory'] });
        if (selected.canceled) return { ok: true, cancelled: true };
        const info = await inspectExtension(selected.filePaths[0]);
        if (await confirmExtension(info)) await extensions.change('install', info); else return { ok: true, cancelled: true };
      } else if (action === 'extension-enable') {
        const item = extensions.state().find(row => row.id === input?.id);
        if (!item) throw new Error('This extension no longer exists.');
        if (await confirmExtension(await inspectExtension(item.directory))) await extensions.change('enable', item); else return { ok: true, cancelled: true };
      } else if (action === 'extension-disable' || action === 'extension-remove') {
        await extensions.change(action.slice(10), { id: input?.id });
        for (const popup of popups) popup.close();
      } else if (action === 'extension-popup' || action === 'extension-options') openExtension(input?.id, action.slice(10));
      else throw new Error('Unknown browser settings action.');
      publish(); return { ok: true };
    } catch (error) { publish(); return { ok: false, error: String(error.message).slice(0, 1000) }; }
  });
  return {
    state, open, zoom,
    zoomMenu(url, failed) {
      Menu.buildFromTemplate(ZOOM_FACTORS.map(factor => ({ label: factor === 1 ? '100% (reset)' : `${Math.round(factor * 100)}%`, type: 'radio', checked: Math.abs(zoom.factor(url) - factor) < 0.001,
        click: () => { void zoom.change(url, factor).catch(failed); } }))).popup({ window: parent });
    },
    ...(smoke ? { testing: { store, extensions } } : {}),
    folder(name) {
      const items = store.state().bookmarks.filter(item => item.folder === name);
      if (!items.length) return;
      Menu.buildFromTemplate(items.map(item => ({ label: item.title.replaceAll('&', '&&'), click: () => navigate(item.url) }))).popup({ window: parent });
    },
    context(id) {
      const item = store.state().bookmarks.find(row => row.id === id); if (!item) return;
      Menu.buildFromTemplate([{ label: 'Open in new tab', click: () => navigate(item.url, true) }, { label: 'Edit bookmark', click: () => open('bookmarks', item) },
        { label: 'Remove bookmark', click: () => { void store.change(value => ({ ...value, bookmarks: value.bookmarks.filter(row => row.id !== id) })).then(publish).catch(() => { open(); }); } }]).popup({ window: parent });
    },
    bookmark(id, newTab = false) { const item = store.state().bookmarks.find(row => row.id === id); if (item) navigate(item.url, newTab); },
    dispose() { ipcMain.removeHandler('browser-tools:state'); ipcMain.removeHandler('browser-tools:run'); if (window && !window.isDestroyed()) window.destroy(); for (const popup of popups) popup.destroy(); },
  };
}
