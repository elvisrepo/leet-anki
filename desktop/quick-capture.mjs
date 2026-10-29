import { BrowserWindow, globalShortcut } from 'electron';

export const CAPTURE_SHORTCUT = 'CommandOrControl+Shift+Space';
/** Local web UI with the app session, no preload or Node bridge. */
export function quickCapture({ origin, session, openSaved, register = true }) {
  let window;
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
  return { open, registered, dispose() { if (registered) globalShortcut.unregister(CAPTURE_SHORTCUT); if (window && !window.isDestroyed()) window.destroy(); } };
}
