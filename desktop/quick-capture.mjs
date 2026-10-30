import { BrowserWindow, globalShortcut } from 'electron';
import { randomUUID } from 'node:crypto';
import { captureSelection } from '../lib/capture-selection.mjs';

export const CAPTURE_SHORTCUT = 'CommandOrControl+Shift+Space';
/** Local web UI with the app session, no preload or Node bridge. */
export function quickCapture({ origin, session, openSaved, register = true }) {
  let window, delivery = Promise.resolve();
  const open = () => {
    if (window && !window.isDestroyed()) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); return window; }
    window = new BrowserWindow({ width: 580, height: 740, minWidth: 380, minHeight: 500, title: 'Quick capture · LeetAnki',
      backgroundColor: '#0b0d12', alwaysOnTop: true, autoHideMenuBar: true,
      webPreferences: { session, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
    window.setMenu(null);
    window.webContents.on('before-input-event', (event, input) => { if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); window.hide(); } });
    window.webContents.on('will-navigate', (event, url) => {
      const target = new URL(url);
      if (target.origin !== origin || !['/capture', '/login', '/'].includes(target.pathname)) event.preventDefault();
    });
    window.webContents.on('will-redirect', (event, url) => { if (new URL(url).origin !== origin) event.preventDefault(); });
    window.webContents.on('did-navigate', (_event, url) => { if (url === `${origin}/`) void window.loadURL(`${origin}/capture`); });
    window.webContents.setWindowOpenHandler(({ url }) => {
      const target = new URL(url);
      if (target.origin === origin && /^\/(notes|study)\/[a-zA-Z0-9_-]+$/.test(target.pathname)) { openSaved(target.href); window.hide(); }
      return { action: 'deny' };
    });
    window.on('close', event => { event.preventDefault(); window.hide(); });
    void window.loadURL(`${origin}/capture`);
    return window;
  };
  let registered = false;
  try { registered = register && globalShortcut.register(CAPTURE_SHORTCUT, open); } catch { /* The shell button remains available. */ }
  return { open, registered,
    selection(input) {
      const safe = captureSelection(input?.text, input?.url, input?.title);
      if (!safe) return Promise.reject(new Error('Choose up to 90,000 characters from an HTTP(S) page.'));
      const target = open(), id = randomUUID();
      const operation = delivery.catch(() => {}).then(async () => {
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline && !target.isDestroyed()) {
          // Wait for hydration, recovered drafts, and any save already in progress.
          const ready = await target.webContents.executeJavaScript(`location.pathname === '/capture' && document.documentElement.dataset.captureReady === 'true'`).catch(() => false);
          if (ready) {
            const result = await target.webContents.executeJavaScript(`(() => { const id = ${JSON.stringify(id)}; document.dispatchEvent(new CustomEvent('leetanki:capture-selection', { detail: { id, selection: ${JSON.stringify(safe)} } })); return { received: document.documentElement.dataset.captureReceipt === id, error: document.documentElement.dataset.captureError }; })()`);
            if (!result.received) throw new Error(result.error || 'Capture was not added. Save the current draft, then try again.');
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('Quick Capture is not ready. Sign in to the workspace if needed, then capture the text again.');
      });
      delivery = operation; return operation;
    },
    dispose() { if (registered) globalShortcut.unregister(CAPTURE_SHORTCUT); if (window && !window.isDestroyed()) window.destroy(); } };
}
