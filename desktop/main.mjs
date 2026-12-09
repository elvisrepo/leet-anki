import { app, BrowserWindow, WebContentsView, session, ipcMain, shell, dialog, desktopCapturer, Menu, screen, clipboard } from 'electron';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { access, readFile, writeFile } from 'node:fs/promises';
import { addressUrl, localAppUrl, webUrl, workspaceLayout, MAX_TABS, DEFAULT_BROWSER_URL, networkFailure, canCaptureDisplay, workspacePresentationPath } from './policy.mjs';
import { appLocation, fitWindow, orderedBrowserTabs } from './workspace-state.mjs';
import { workspaceStore } from './workspace-store.mjs';
import { desktopUpdates } from './updates.mjs';
import { desktopProfile } from './profile.mjs';
import { windowsOrigin, windowsRuntime } from './windows-runtime.mjs';
import { windowsUpdates } from './windows-updates.mjs';
import { quickCapture } from './quick-capture.mjs';
import { browserTools } from './browser-tools.mjs';
import { captureSelection } from '../lib/capture-selection.mjs';
import { browserFind } from './find-in-page.mjs';
import { closedTabs } from './closed-tabs.mjs';
import { randomUUID } from 'node:crypto';
import { browserDockLayout } from './browser-dock.mjs';
import { googleEditorReference, findGoogleEditorTab } from './google-editor.mjs';
import { TerminalManager, terminalId } from './terminals.mjs';
import { projectFiles, studyProjectScope } from './project-files.mjs';
import { selectedStudyContent } from './study-selection.mjs';
import { nextZoom, ZOOM_FACTORS } from './site-zoom.mjs';
import { transcribeJournalAudio } from './journal-dictation.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const packagedWindows = app.isPackaged && process.platform === 'win32';
const appOrigin = localAppUrl(packagedWindows ? windowsOrigin : process.env.LEETANKI_DESKTOP_URL);
const shellUrl = pathToFileURL(path.join(here, 'shell.html')).href;
const browserPaneUrl = `${shellUrl}?pane=1`;
const captureUrl = pathToFileURL(path.join(here, 'capture.html')).href;
const updatesUrl = pathToFileURL(path.join(here, 'updates.html')).href;
const updatesLink = 'leetanki-desktop://updates';
const healthLink = 'leetanki-desktop://health';
// Dedicated profile: never use an installed Chrome profile or expose Node to web pages.
const profile = desktopProfile();
if (packagedWindows) mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setName('LeetAnki Desktop');
app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal');
if (process.platform === 'linux') app.setDesktopName('leetanki.desktop');
if (packagedWindows) app.setAppUserModelId('com.leetanki.desktop');
const captureSmoke = process.argv.includes('--capture-smoke-test');
const workspacePhase = process.argv.includes('--workspace-smoke-write') ? 'write' : process.argv.includes('--workspace-smoke-read') ? 'read' : null;
const smoke = captureSmoke || process.argv.includes('--smoke-test') || Boolean(workspacePhase);
const installedSmoke = packagedWindows && process.argv.find(arg => ['--installed-smoke', '--installed-smoke=write', '--installed-smoke=read'].includes(arg));
if ((smoke || installedSmoke) && !process.env.LEETANKI_DESKTOP_PROFILE) throw new Error('Smoke tests require a disposable desktop profile.');
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
const securePreferences = { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false };
let win, appView, appFind, browserSession, appSession, picker = null;
let visible = true, ratio = 0.42, active = null, sequence = 0, dragging = false, closing = false;
let browserVisibleOutsideCards = null;
let notice = '', configTimer, dragTimer, resizeTimer;
let appPath = '/', maximized = false, restoring = true;
let appZoom = 1;
const tabs = new Map();
const recentlyClosed = closedTabs();
const preferencesFile = path.join(app.getPath('userData'), 'workspace.json');
const preferences = workspaceStore(preferencesFile);
const files = projectFiles(path.join(app.getPath('userData'), 'project-folders.json'));
let updatesWindow, captures, browserControls, terminals, healthRequested = false;
const runtime = packagedWindows ? windowsRuntime() : null;
let passcode, installRequested = false;
function updateChanged() {
  if (updatesWindow && !updatesWindow.isDestroyed()) updatesWindow.webContents.send('desktop:updates-changed');
  publish();
}
let updater = packagedWindows ? null : desktopUpdates({ root: path.dirname(here), node: process.env.LEETANKI_DESKTOP_NODE, onChange: updateChanged });

function openUpdates(showHealth = false) {
  healthRequested = showHealth === true;
  if (updatesWindow && !updatesWindow.isDestroyed()) { updatesWindow.webContents.send('desktop:updates-changed', { focusHealth: healthRequested }); updatesWindow.show(); updatesWindow.focus(); return; }
  updatesWindow = new BrowserWindow({ parent: win, width: 800, height: 850, minWidth: 520, minHeight: 500,
    title: 'Desktop updates · LeetAnki', backgroundColor: '#0b0d12', autoHideMenuBar: true,
    webPreferences: { ...securePreferences, preload: path.join(here, 'updates-preload.cjs') } });
  updatesWindow.setMenu(null);
  updatesWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  updatesWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  updatesWindow.on('closed', () => { updatesWindow = null; });
  void updatesWindow.loadFile(path.join(here, 'updates.html'));
}
ipcMain.handle('desktop:updates-state', async (event) => {
  if (!trusted(event, updatesWindow?.webContents, updatesUrl)) throw new Error('Untrusted desktop update request.');
  const releases = await updater.releases?.();
  const appVersion = packagedWindows ? app.getVersion() : JSON.parse(await readFile(path.join(here, '../package.json'), 'utf8')).version;
  const log = runtime?.logFile || process.env.LEETANKI_DESKTOP_LOG;
  const logAvailable = Boolean(log && await access(log).then(() => true, () => false));
  return { ...updater.state(), ...releases, appVersion, electron: process.versions.electron,
    chromium: process.versions.chrome, node: process.versions.node, platform: `${process.platform} ${process.arch}`,
    runningBuild: packagedWindows ? appVersion : process.env.LEETANKI_DESKTOP_RUNNING_BUILD || null, logAvailable, focusHealth: healthRequested };
});
ipcMain.handle('desktop:diagnostics', async (event) => {
  if (!trusted(event, updatesWindow?.webContents, updatesUrl)) throw new Error('Untrusted diagnostic request.');
  try {
    const response = await appSession.fetch(`${appOrigin}/api/desktop/diagnostics`, { credentials: 'include', redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (response.status >= 300 && response.status < 400) throw new Error('Sign in to the workspace first, then check health again.');
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Health checks are unavailable. Reopen the latest app build, then try again.');
    return await response.json();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Sign in')) throw error;
    throw new Error('Cannot load health checks from the local server. Reopen the latest app build and check its diagnostic log.');
  }
});
ipcMain.handle('desktop:updates-run', async (event, action) => {
  if (!trusted(event, updatesWindow?.webContents, updatesUrl)) throw new Error('Untrusted desktop update request.');
  if (action === 'open-log') {
    const file = runtime?.logFile || process.env.LEETANKI_DESKTOP_LOG;
    if (!file) throw new Error('This terminal launch has no file log. Launch from the desktop icon to capture diagnostic logs.');
    const error = await shell.openPath(file);
    if (error) throw new Error('The diagnostic log could not be opened. Check the log file permissions.');
    return { ok: true };
  }
  if (action === 'cancel') { await updater.cancel?.(); return updater.state(); }
  return updater.run(action);
});

function trusted(event, contents, url) {
  return contents && !contents.isDestroyed() && event.sender === contents
    && event.senderFrame === contents.mainFrame && event.senderFrame.url === url;
}
let workspaceOnly = false, browserDock = null, dockControls = null;
function trustedApp(event) {
  const contents = appView?.webContents;
  return contents && !contents.isDestroyed() && event.sender === contents && event.senderFrame === contents.mainFrame && isApp(event.senderFrame.url);
}
let journalDictation;
ipcMain.handle('workspace:journal-dictation', async (event, id, wav) => {
  if (!trustedApp(event) || !/^\/journal\/\d+\/?$/.test(new URL(event.senderFrame.url).pathname)) {
    return { ok: false, error: 'Open a journal entry to use dictation.' };
  }
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return { ok: false, error: 'Invalid recording.' };
  if (journalDictation) return { ok: false, error: 'A recording is already being processed. Try again in a moment.' };
  const controller = new AbortController();
  journalDictation = { id, controller };
  try {
    return { ok: true, text: await transcribeJournalAudio(wav, controller.signal) };
  } catch (error) {
    return { ok: false, error: error.message };
  } finally {
    journalDictation = undefined;
  }
});
ipcMain.on('workspace:journal-dictation-cancel', (event, id) => {
  if (journalDictation && journalDictation.id === id && trustedApp(event)) journalDictation.controller.abort();
});
app.on('before-quit', () => journalDictation?.controller.abort());
ipcMain.handle('workspace:terminal', async (event, request) => {
  if (!trustedApp(event)) throw new Error('Untrusted terminal request.');
  try {
    if (!request || typeof request !== 'object' || !terminals) throw new Error('Terminal service is unavailable.');
    let value;
    if (request.action === 'clipboard-read' || request.action === 'clipboard-write') {
      if (!terminalId(request.id) || !request.token || terminals.sessions.get(request.id)?.token !== request.token) throw new Error('Select a terminal before using its clipboard.');
      if (request.action === 'clipboard-read') value = clipboard.readText();
      else { if (typeof request.data !== 'string' || request.data.length > 1024 * 1024) throw new Error('Clipboard selection is too large.'); clipboard.writeText(request.data); value = null; }
    } else if (request.action === 'list') value = terminals.list();
    else if (request.action === 'herdr-list') value = await terminals.herdrSessions();
    else if (request.action === 'folder') {
      const result = await dialog.showOpenDialog(win, { title: 'Choose terminal project folder', properties: ['openDirectory'], defaultPath: terminals.defaultCwd });
      value = result.canceled ? null : result.filePaths[0];
    } else if (request.action === 'start') value = await terminals.start(request);
    else if (request.action === 'herdr-stop' && terminalId(request.id)) value = await terminals.stopHerdr(request.id);
    else value = terminals.control(request);
    return { ok: true, value };
  } catch (error) { return { ok: false, error: error.message || 'Terminal request failed.' }; }
});
ipcMain.handle('workspace:project-files', async (event, request) => {
  if (!trustedApp(event)) throw new Error('Untrusted project file request.');
  const scope = studyProjectScope(new URL(event.senderFrame.url).pathname);
  if (!scope) throw new Error('Open a Study topic or material to browse project files.');
  try {
    let value;
    if (request?.action === 'current') value = await files.current(scope);
    else if (request?.action === 'choose') {
      const session = terminalId(request.terminalId) ? terminals?.sessions.get(request.terminalId) : null;
      const current = await files.current(scope);
      const result = await dialog.showOpenDialog(win, {
        title: 'Choose project folder',
        defaultPath: session?.cwd ?? current?.path ?? terminals?.defaultCwd,
        properties: ['openDirectory'],
      });
      value = result.canceled ? null : await files.select(scope, result.filePaths[0]);
    } else if (request?.action === 'list') value = await files.list(scope, request.folderId, request.relativePath);
    else if (request?.action === 'read') value = await files.read(scope, request.folderId, request.relativePath);
    else if (request?.action === 'changes') value = await files.changes(scope, request.folderId);
    else if (request?.action === 'diff') value = await files.diff(scope, request.folderId, request.relativePath, request.mode);
    else if (request?.action === 'paths') value = await files.paths(scope, request.folderId);
    else if (request?.action === 'search') value = await files.search(scope, request.folderId, request.query);
    else if (request?.action === 'history') value = await files.history(scope, request.folderId);
    else if (request?.action === 'commit-files') value = await files.commitFiles(scope, request.folderId, request.hash);
    else throw new Error('Invalid project file action.');
    return { ok: true, value };
  } catch (error) {
    const message = error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 'This file or folder has moved or been removed.' : error.code === 'EACCES' || error.code === 'EPERM' ? 'This file or folder could not be accessed.' : error.message;
    return { ok: false, error: message || 'Could not open project files.' };
  }
});
function browserAction(action) { appView?.webContents.send('workspace:browser-action', action); }
function projectShortcut(event, input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat || input.alt || !(input.control || input.meta)) return false;
  const key = input.key.toLowerCase();
  const mode = key === 'p' && !input.shift ? 'open' : key === 'f' && input.shift ? 'search' : null;
  const contents = appView?.webContents;
  const url = contents && !contents.isDestroyed() ? contents.getURL() : '';
  if (!mode || !isApp(url) || !studyProjectScope(new URL(url).pathname)) return false;
  event.preventDefault();
  contents.focus();
  contents.send('workspace:project-shortcut', mode);
  return true;
}
function ensureBrowserControls() {
  if (dockControls) return;
  dockControls = new WebContentsView({ webPreferences: { ...securePreferences, preload: path.join(here, 'preload.cjs') } });
  win.contentView.addChildView(dockControls); dockControls.setVisible(false);
  dockControls.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  dockControls.webContents.on('will-navigate', event => event.preventDefault());
  dockControls.webContents.on('did-finish-load', () => publish());
  dockControls.webContents.on('before-input-event', (event, input) => {
    if (projectShortcut(event, input)) return;
    const tab = tabs.get(active);
    if (tab) zoomKey(event, input, action => changeZoom(tab, action));
  });
  void dockControls.webContents.loadURL(browserPaneUrl);
}
ipcMain.handle('workspace:browser', (event, request) => {
  if (!trustedApp(event)) throw new Error('Untrusted browser pane request.');
  if (!request || typeof request.token !== 'string' || request.token.length > 160) throw new Error('Invalid browser pane request.');
  if (request.action === 'claim') {
    const wasVisible = visible;
    browserDock = { token: request.token, bounds: null }; ensureBrowserControls(); layout();
    return { visible: wasVisible };
  }
  if (browserDock?.token !== request.token) return { visible };
  if (request.action === 'release') { browserDock = null; layout(); }
  else if (request.action === 'update' && typeof request.opened === 'boolean') {
    const opening = request.opened && !visible;
    browserDock.bounds = request.bounds; visible = request.opened;
    if (opening && !tabs.size) newTab();
    layout(); remember();
  } else throw new Error('Invalid browser pane action.');
  return { visible };
});
ipcMain.handle('workspace:open-google-editor', (event, value) => {
  if (!trustedApp(event)) throw new Error('Untrusted Google editor request.');
  const reference = googleEditorReference(value);
  if (!reference) return { ok: false, error: 'Use the original Google Docs or Sheets edit/share link.' };
  const existing = findGoogleEditorTab(tabs.values(), reference);
  if (existing) {
    active = existing.id; visible = true;
    // Preserve loaded editors; a preview tab must navigate to the editing interface.
    if (!/\/edit\/?$/.test(new URL(existing.url).pathname)) void existing.view.webContents.loadURL(reference.url).catch(() => {});
    if (browserDock) browserAction('open');
    layout(); remember();
  } else if (!newTab(reference.url)) return { ok: false, error: `The browser has ${MAX_TABS} open tabs. Close a tab, then try Edit in browser pane again.` };
  return { ok: true };
});
ipcMain.handle('workspace:open-google-external', async (event, value) => {
  if (!trustedApp(event)) throw new Error('Untrusted Google editor request.');
  const reference = googleEditorReference(value);
  if (!reference) return { ok: false, error: 'Use the original Google Docs or Sheets edit/share link.' };
  try { await shell.openExternal(reference.url); return { ok: true }; }
  catch { return { ok: false, error: 'Could not open your default browser. Check your system browser settings.' }; }
});
function presentationState() { return { workspaceOnly, fullscreen: !!win?.isFullScreen() }; }
function publishPresentation() { if (appView && !appView.webContents.isDestroyed()) appView.webContents.send('workspace:presentation-changed', presentationState()); }
ipcMain.handle('workspace:presentation', (event, action, value) => {
  const contents = appView?.webContents;
  if (!contents || contents.isDestroyed() || event.sender !== contents || event.senderFrame !== contents.mainFrame || !isApp(event.senderFrame.url) || !workspacePresentationPath(new URL(event.senderFrame.url).pathname)) throw new Error('Untrusted workspace request.');
  if (action === 'workspace' && typeof value === 'boolean') { workspaceOnly = value; layout(); }
  else if (action === 'fullscreen') win.setFullScreen(!win.isFullScreen());
  else if (action !== 'state') throw new Error('Invalid workspace request.');
  publishPresentation(); return presentationState();
});
function snapshot() {
  const [width, height] = win.getContentSize();
  return {
    workspaceOnly, docked: !!browserDock, visible, ratio, active, dragging, maxTabs: MAX_TABS, notice, captureShortcut: Boolean(captures?.registered), bookmarks: browserControls?.state().bookmarks || [],
    updateAvailable: packagedWindows && ['available', 'downloading', 'ready'].includes(updater?.state().status),
    find: tabs.get(active)?.find?.state() || { open: false, text: '', matches: 0, active: 0, searching: false },
    appFind: appFind.state(),
    zoom: browserControls?.zoom.factor(tabs.get(active)?.url) ?? 1, appZoom,
    closedTabCount: recentlyClosed.count,
    layout: workspaceLayout(width, height, visible && !browserDock, ratio, tabs.get(active)?.find?.state().open === true, workspaceOnly, appFind.state().open),
    tabs: orderedBrowserTabs(tabs.values()).map((tab) => ({ id: tab.id, title: tab.title, url: tab.url, pinned: tab.pinned, error: tab.error, failures: tab.failures.length,
      back: tab.view.webContents.navigationHistory.canGoBack(), forward: tab.view.webContents.navigationHistory.canGoForward() })),
  };
}
function publish(extra = {}) {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) { const state = { ...snapshot(), ...extra }; win.webContents.send('desktop:state-changed', state); if (dockControls && !dockControls.webContents.isDestroyed()) dockControls.webContents.send('desktop:state-changed', state); }
}
function layout() {
  if (!win || win.isDestroyed()) return;
  const state = snapshot();
  appView.setBounds(state.layout.app); appView.setVisible(true);
  const dock = browserDock && browserDockLayout(browserDock.bounds, state.layout.app, appView.webContents.getZoomFactor(), state.find.open);
  dockControls?.setVisible(!!dock && visible);
  if (dock) dockControls.setBounds(dock.controls);
  for (const tab of tabs.values()) { tab.view.setBounds(dock ? dock.browser : state.layout.browser); tab.view.setVisible(visible && (!browserDock || !!dock && dock.browser.height > 0) && tab.id === active && !tab.error); }
  publish();
}
function queueLayout() {
  if (!resizeTimer) resizeTimer = setTimeout(() => { resizeTimer = null; layout(); }, 16);
}
function finishDrag() {
  if (!dragging) return;
  dragging = false; clearTimeout(dragTimer); clearTimeout(resizeTimer); resizeTimer = null; layout(); remember();
}
function armDragTimeout() {
  clearTimeout(dragTimer); dragTimer = setTimeout(finishDrag, 5000);
}
function beginDrag() {
  if (!visible) return;
  dragging = true;
  layout(); armDragTimeout();
}
function remember() {
  if (restoring || closing) return;
  clearTimeout(configTimer);
  configTimer = setTimeout(() => { void savePreferences(); }, 250);
}
function syncCardsBrowser(pathname) {
  const cards = pathname === '/cards' || pathname === '/cards/';
  if (cards && browserVisibleOutsideCards === null) {
    browserVisibleOutsideCards = visible;
    browserDock = null;
    visible = false;
    return true;
  }
  if (!cards && browserVisibleOutsideCards !== null) {
    visible = browserVisibleOutsideCards;
    browserVisibleOutsideCards = null;
    return true;
  }
  return false;
}
async function savePreferences() {
  if (!win || win.isDestroyed()) return;
  const ordered = orderedBrowserTabs(tabs.values());
  try { await preferences.save({ visible: browserVisibleOutsideCards ?? visible, ratio, appPath, appZoom, maximized, bounds: win.getNormalBounds(),
    tabs: ordered.map((tab) => tab.url), pinnedTabs: ordered.map((tab) => tab.pinned), activeTab: ordered.findIndex((tab) => tab.id === active) }); }
  catch { notice = 'Workspace could not be saved. Check available disk space and folder permissions.'; publish(); }
}
function external(url) { const safe = webUrl(url); if (safe) void shell.openExternal(safe).catch(() => { notice = 'Could not open your default browser.'; publish(); }); }
function isApp(url) { try { return new URL(url).origin === appOrigin; } catch { return false; } }
function attachNavigation(contents, local = false) {
  const protect = (event, url) => {
    if (local && [updatesLink, healthLink].includes(url)) { event.preventDefault(); openUpdates(url === healthLink); return; }
    if (local && isApp(url)) return;
    if (!webUrl(url)) { event.preventDefault(); return; }
    if (local) { event.preventDefault(); newTab(url); }
  };
  contents.on('will-navigate', protect);
  contents.on('will-redirect', protect);
  contents.setWindowOpenHandler(({ url }) => {
    if (local && [updatesLink, healthLink].includes(url)) { openUpdates(url === healthLink); return { action: 'deny' }; }
    if (local && webUrl(url)) { newTab(url); return { action: 'deny' }; }
    if (url !== 'about:blank' && !webUrl(url)) return { action: 'deny' };
    // Keep native popup semantics for sign-in flows and the Google editor's blank-window handoff.
    // Popups have no preload/desktop bridge, including those opened from about:blank.
    return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true,
      webPreferences: { ...securePreferences, ...(url === 'about:blank' ? {} : { session: browserSession }) } } };
  });
  contents.on('did-create-window', (child) => { child.setMenu(null); attachNavigation(child.webContents); });
  if (!local) contents.on('context-menu', (_event, params) => {
    const items = [];
    const selected = captureSelection(params.selectionText, contents.getURL(), contents.getTitle(), params.isEditable);
    if (selected) items.push({ label: 'Save selection…', click: () => { void sendBrowserSelection(contents, { text: params.selectionText, editable: params.isEditable, frame: params.frame }).catch(sendStudyFailed); } }, { label: 'Capture selected text…', click: () => { void captures?.selection(selected).catch(error => { notice = error.message; publish(); }); } }, { type: 'separator' });
    if (webUrl(params.linkURL)) items.push({ label: 'Open link in browser pane', click: () => newTab(params.linkURL) }, { label: 'Open link in default browser', click: () => external(params.linkURL) }, { type: 'separator' });
    if (params.isEditable) items.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    else if (params.selectionText) items.push({ role: 'copy' }, { role: 'selectAll' });
    if (!items.length) items.push({ label: 'Reload', click: () => contents.reload() }, { label: 'Open in default browser', click: () => external(contents.getURL()) });
    if (webUrl(contents.getURL())) items.push({ type: 'separator' }, { label: params.selectionText && !params.isEditable ? 'Send selection to Study…' : 'Send page to Study…', click: () => { void sendBrowserToStudy(contents, { text: params.selectionText, editable: params.isEditable, frame: params.frame }).catch(sendStudyFailed); } });
    Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(contents) ?? win });
  });
}
function newTab(url = DEFAULT_BROWSER_URL, pinned = false) {
  if (browserDock) browserAction('open');
  const safe = webUrl(url);
  if (!safe) return;
  if (tabs.size >= MAX_TABS) { notice = `Close a browser tab before opening another (maximum ${MAX_TABS}).`; publish(); return; }
  const view = new WebContentsView({ webPreferences: { ...securePreferences, session: browserSession, zoomMode: 'isolated' } });
  const tab = { id: ++sequence, view, title: 'Loading…', url: safe, error: '', failures: [], pinned: pinned === true };
  tabs.set(tab.id, tab); active = tab.id; notice = '';
  if (!restoring) visible = true;
  tab.find = browserFind(view.webContents, layout);
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (projectShortcut(event, input)) return;
    if (zoomKey(event, input, action => changeZoom(tab, action))) return;
    if ((input.control || input.meta) && !input.alt && input.key.toLowerCase() === 'f') { event.preventDefault(); openFind(tab); }
    else if (input.key === 'Escape' && tab.find.state().open) { event.preventDefault(); tab.find.close(); }
  });
  win.contentView.addChildView(view);
  attachNavigation(view.webContents);
  trackPaneDrag(view.webContents, () => view.getBounds().x);
  view.webContents.on('page-title-updated', (_event, title) => { tab.title = title; publish(); });
  const navigated = () => { tab.url = webUrl(view.webContents.getURL()) || tab.url; browserControls?.zoom.apply(view.webContents); publish(); remember(); };
  view.webContents.on('did-finish-load', () => browserControls?.zoom.apply(view.webContents));
  view.webContents.on('zoom-changed', (_event, direction) => changeZoom(tab, direction));
  view.webContents.on('did-navigate', navigated); view.webContents.on('did-navigate-in-page', navigated);
  view.webContents.on('did-start-loading', () => { tab.error = ''; layout(); });
  view.webContents.on('did-stop-loading', navigated);
  view.webContents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
    if (mainFrame && code !== -3) { tab.error = 'This website could not be loaded in the desktop browser.'; layout(); }
  });
  view.webContents.on('render-process-gone', () => { tab.error = 'This browser tab stopped. Reload to try again.'; layout(); });
  tab.loaded = view.webContents.loadURL(safe).catch(() => {});
  layout(); remember();
  return tab;
}
function openFind(tab = tabs.get(active)) {
  if (!tab) return;
  visible = true; if (browserDock) browserAction('open'); tab.find.open(); layout(); (browserDock ? dockControls : win)?.webContents.focus(); publish({ focusFind: true });
}
function openAppFind() {
  appFind.open();
  win.webContents.focus();
  publish({ focusFind: 'app' });
}
ipcMain.on('workspace:find-open', event => {
  if (trustedApp(event)) openAppFind();
});
async function sendBrowserToStudy(contents = tabs.get(active)?.view.webContents, context = {}) {
  const url = contents && !contents.isDestroyed() ? webUrl(contents.getURL()) : null;
  if (!url) throw new Error('Choose an HTTP(S) browser page to send to Study.');
  const selection = await selectedStudyContent(contents, context);
  const payload = { id: randomUUID(), url, title: (contents.getTitle() || new URL(url).hostname).slice(0, 200), ...(selection ? { selection } : {}) };
  if (win.isMinimized()) win.restore(); win.show(); win.focus(); appView.webContents.focus();
  const end = Date.now() + 15000;
  while (Date.now() < end && !appView.webContents.isDestroyed()) {
    const current = appView.webContents.getURL();
    if (current && new URL(current).pathname === '/login') throw new Error('Sign in to the workspace before sending a page to Study.');
    const ready = await appView.webContents.executeJavaScript(`document.documentElement.dataset.sendStudyReady === 'true'`).catch(() => false);
    if (ready) {
      const result = await appView.webContents.executeJavaScript(`(() => { const detail = ${JSON.stringify(payload)}; document.dispatchEvent(new CustomEvent('leetanki:send-study', { detail })); return { received: document.documentElement.dataset.sendStudyReceipt === detail.id, error: document.documentElement.dataset.sendStudyError }; })()`);
      if (!result.received) throw new Error(result.error || 'Could not open Send to Study. Try again.');
      notice = ''; publish(); return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('The workspace is still loading. Try Send to Study again when it is ready.');
}
async function sendBrowserSelection(contents = tabs.get(active)?.view.webContents, context = {}) {
  const url = contents && !contents.isDestroyed() ? webUrl(contents.getURL()) : null;
  const selection = url ? await selectedStudyContent(contents, context) : null;
  const source = selection && captureSelection(selection.text, url, contents.getTitle(), context.editable);
  if (!source) throw new Error('Select text from a browser page before choosing Save selection.');
  const payload = { id: randomUUID(), source: { ...source, ...(selection.html ? { html: selection.html } : {}) } };
  if (win.isMinimized()) win.restore(); win.show(); win.focus(); appView.webContents.focus();
  const end = Date.now()+15000;
  while (Date.now()<end && !appView.webContents.isDestroyed()) {
    const current = appView.webContents.getURL();
    if (!isApp(current) || new URL(current).pathname === '/login') throw new Error('Sign in to the workspace before saving a selection.');
    const ready = await appView.webContents.executeJavaScript(`document.documentElement.dataset.saveSelectionReady === 'true'`).catch(() => false);
    if (ready) {
      const result = await appView.webContents.executeJavaScript(`(() => { const detail = ${JSON.stringify(payload)}; document.dispatchEvent(new CustomEvent('leetanki:save-selection', { detail })); return { received: document.documentElement.dataset.saveSelectionReceipt === detail.id, error: document.documentElement.dataset.saveSelectionError }; })()`);
      if (!result.received) throw new Error(result.error || 'Could not open Save selection.');
      notice=''; publish(); return;
    }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('The workspace is still loading. Try Save selection again.');
}
function sendStudyFailed(error) { notice = error.message || 'Could not send this page to Study.'; publish(); }
function zoomFailed(error) { notice = error.message || 'Could not save site zoom.'; publish(); }
function changeZoom(tab, action) { if (tab) return browserControls?.zoom.change(tab.view.webContents.getURL(), action).catch(zoomFailed); }
function applyAppZoom() {
  if (Math.abs(appView.webContents.getZoomFactor() - appZoom) > 0.001) appView.webContents.setZoomFactor(appZoom);
}
function changeAppZoom(factor) {
  appZoom = factor;
  applyAppZoom();
  layout();
  remember();
}
function stepAppZoom(action) { changeAppZoom(nextZoom(appZoom, action)); }
function zoomKey(event, input, change) {
  if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return false;
  const action = ['+', '=', 'Add'].includes(input.key) ? 'in' : ['-', '_', 'Subtract'].includes(input.key) ? 'out' : input.key === '0' ? 'reset' : null;
  if (!action) return false;
  event.preventDefault(); void change(action); return true;
}
function closeTab(id) {
  const tab = tabs.get(id); if (!tab) return;
  const index = orderedBrowserTabs(tabs.values()).findIndex(item => item.id === id);
  recentlyClosed.remember({ url: tab.url, pinned: tab.pinned, index });
  tabs.delete(id); win.contentView.removeChildView(tab.view); tab.view.webContents.close();
  const remaining = orderedBrowserTabs(tabs.values());
  if (active === id) active = remaining[Math.min(index, remaining.length - 1)]?.id ?? null;
  if (!tabs.size && !browserDock) {
    visible = false;
    if (browserVisibleOutsideCards !== null) browserVisibleOutsideCards = false;
  }
  layout(); remember();
}
function reopenTab() {
  const restored = recentlyClosed.reopen(saved => {
    const tab = newTab(saved.url, saved.pinned); if (!tab) return;
    const ordered = orderedBrowserTabs(tabs.values()).filter(item => item.id !== tab.id);
    ordered.splice(Math.min(saved.index, ordered.length), 0, tab);
    tabs.clear(); for (const item of ordered) tabs.set(item.id, item);
    return tab;
  });
  if (restored) { layout(); remember(); restored.view.webContents.focus(); }
  return restored;
}
function pinTab(id, pinned) {
  const tab = tabs.get(id); if (!tab || typeof pinned !== 'boolean') return;
  tab.pinned = pinned; layout(); remember();
}
function tabMenu(id) {
  const tab = tabs.get(id); if (!tab) return;
  Menu.buildFromTemplate([
    { label: tab.pinned ? 'Unpin tab' : 'Pin tab', click: () => pinTab(id, !tab.pinned) },
    { type: 'separator' }, { label: 'Close tab', click: () => closeTab(id) },
    { label: 'Reopen closed tab', enabled: recentlyClosed.count > 0 && tabs.size < MAX_TABS, click: () => reopenTab() },
  ]).popup({ window: win });
}
function configureSession(ses) {
  const grants = new Set();
  const permissionKey = (origin, permission) => `${origin}|${permission}`;
  const captureAllowed = (contents, requestingUrl, isMainFrame) => canCaptureDisplay({
    appOrigin, requestingUrl, isMainFrame, sameSession: ses === appSession,
    sameContents: Boolean(appView && contents === appView.webContents),
  });
  ses.setPermissionCheckHandler((contents, permission, origin, details) => {
    if (!contents || contents.isDestroyed()) return false;
    if (permission === 'notifications') return ses === appSession && contents === appView?.webContents && isApp(contents.getURL());
    if (permission === 'display-capture') return captureAllowed(contents, details.requestingUrl || origin, details.isMainFrame);
    return grants.has(permissionKey(origin, permission));
  });
  ses.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    if (permission === 'notifications') { callback(ses === appSession && contents === appView?.webContents && isApp(contents.getURL())); return; }
    if (permission === 'display-capture') { callback(captureAllowed(contents, details.requestingUrl, details.isMainFrame)); return; }
    if (!['media', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write'].includes(permission)) { callback(false); return; }
    const url = webUrl(details.requestingUrl || contents.getURL());
    if (!url) { callback(false); return; }
    const origin = new URL(url).origin;
    const key = permissionKey(origin, permission);
    if (grants.has(key)) { callback(true); return; }
    if (permission === 'fullscreen' || permission === 'clipboard-sanitized-write') { callback(true); return; }
    try {
      const result = await dialog.showMessageBox(win, { type: 'question', title: 'Website permission',
        message: `${origin} wants to ${permission === 'media' ? 'use your microphone or camera' : 'select an audio output device'}.`,
        detail: 'Allow for this desktop session? You can still choose the input in the app’s microphone settings.', buttons: ['Allow', 'Don’t allow'], defaultId: 1, cancelId: 1 });
      if (result.response === 0 && !contents.isDestroyed()) { grants.add(key); callback(true); } else callback(false);
    } catch { callback(false); }
  });
  ses.setDisplayMediaRequestHandler((request, callback) => {
    if (ses !== appSession || !request.frame || request.frame !== appView.webContents.mainFrame || !isApp(request.securityOrigin) || !request.userGesture || picker) { callback(null); return; }
    const selection = captureSmoke ? Promise.resolve(request.frame) : chooseCapture(request);
    void selection.then((source) => {
      if (!request.frame || request.frame.isDestroyed()) { callback(null); return; }
      try { callback(source ? { video: source } : null); } catch { /* A closed recording page cannot receive the stream. */ }
    }).catch(() => callback(null));
  });
  if (ses === browserSession) {
    const record = (details) => {
      const failure = networkFailure(details);
      const tab = [...tabs.values()].find((tab) => tab.view.webContents.id === details.webContentsId);
      if (!failure || !tab) return;
      if (!tab.failures.some((row) => row.host === failure.host && row.path === failure.path && row.result === failure.result)) {
        tab.failures = [...tab.failures.slice(-11), failure]; publish();
      }
    };
    ses.webRequest.onCompleted(record);
    ses.webRequest.onErrorOccurred(record);
  }
  ses.on('will-download', (_event, item) => {
    item.setSaveDialogOptions({ title: 'Save download', defaultPath: path.join(app.getPath('downloads'), path.basename(item.getFilename())) });
    notice = `Downloading ${item.getFilename()}`; publish();
    item.once('done', (_event, state) => { notice = state === 'completed' ? `Saved ${item.getFilename()}` : state === 'cancelled' ? 'Download cancelled.' : 'Download interrupted. Try again.'; publish(); });
  });
}
async function chooseCapture() {
  // Linux/Wayland may display its own PipeWire portal while enumerating sources.
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 360, height: 220 } });
  if (!sources.length || win.isDestroyed() || picker) return null;
  return new Promise((resolve) => {
    const captureWindow = new BrowserWindow({ parent: win, modal: true, width: 840, height: 620, backgroundColor: '#0b0d12', autoHideMenuBar: true,
      webPreferences: { ...securePreferences, preload: path.join(here, 'capture-preload.cjs') } });
    picker = { window: captureWindow, sources, resolve };
    captureWindow.setMenu(null);
    captureWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    captureWindow.webContents.on('will-navigate', (event) => event.preventDefault());
    captureWindow.once('closed', () => { if (picker?.window === captureWindow) { picker = null; resolve(null); } });
    void captureWindow.loadFile(path.join(here, 'capture.html'));
  });
}
ipcMain.handle('desktop:capture-sources', (event) => {
  if (!picker || !trusted(event, picker.window.webContents, captureUrl)) throw new Error('Untrusted capture request.');
  return picker.sources.map((source) => ({ id: source.id, name: source.name, thumbnail: source.thumbnail.toDataURL() }));
});
ipcMain.on('desktop:capture-choose', (event, id) => {
  if (!picker || !trusted(event, picker.window.webContents, captureUrl)) return;
  const pending = picker; picker = null;
  pending.resolve(typeof id === 'string' ? pending.sources.find((source) => source.id === id) ?? null : null);
  pending.window.close();
});
/** Track native input across existing views; never hand the press to a new renderer. */
function trackPaneDrag(contents, offsetX) {
  contents.on('before-mouse-event', (event, input) => {
    if (!dragging) return;
    if (input.type === 'mouseUp') { finishDrag(); return; }
    if (input.type === 'mouseMove' && Number.isFinite(input.x)) {
      const [width] = win.getContentSize();
      ratio = Math.max(0.25, Math.min(0.65, (width - input.x - offsetX()) / width));
      armDragTimeout(); queueLayout(); event.preventDefault();
    }
  });
  contents.on('before-input-event', (event, input) => {
    if (dragging && input.key === 'Escape') { finishDrag(); event.preventDefault(); }
  });
}
ipcMain.handle('desktop:state', (event) => { if (!trusted(event, win?.webContents, shellUrl) && !trusted(event, dockControls?.webContents, browserPaneUrl)) throw new Error('Untrusted desktop request.'); return snapshot(); });
ipcMain.handle('desktop:command', (event, command) => {
  if (!trusted(event, win?.webContents, shellUrl) && !trusted(event, dockControls?.webContents, browserPaneUrl)) throw new Error('Untrusted desktop request.');
  if (!command || typeof command !== 'object') return { error: 'Invalid command.' };
  const tab = tabs.get(active), contents = tab?.view.webContents;
  const inApp = command.target === 'app' && event.sender === win.webContents;
  const find = inApp ? appFind : tab?.find;
  switch (command.type) {
    case 'save-selection': return sendBrowserSelection().then(() => ({ ok: true })).catch(error => { sendStudyFailed(error); return { error: error.message }; });
    case 'send-study': return sendBrowserToStudy().then(() => ({ ok: true })).catch(error => { sendStudyFailed(error); return { error: error.message }; });
    case 'tab-reopen': reopenTab(); break;
    case 'zoom-menu': if (tab) browserControls?.zoomMenu(tab.url, zoomFailed); break;
    case 'app-zoom-menu':
      Menu.buildFromTemplate(ZOOM_FACTORS.map(factor => ({
        label: factor === 1 ? '100% (reset)' : `${Math.round(factor * 100)}%`, type: 'radio',
        checked: factor === appZoom, click: () => changeAppZoom(factor),
      }))).popup({ window: win });
      break;
    case 'zoom-change': if (tab && ['in', 'out', 'reset'].includes(command.action)) return changeZoom(tab, command.action).then(() => ({ ok: true })); break;
    case 'tab-context': tabMenu(command.id); break;
    case 'tab-pin': pinTab(command.id, command.pinned); break;
    case 'find-open': if (inApp) openAppFind(); else openFind(); break;
    case 'find-close': find?.close(); (inApp ? appView.webContents : contents)?.focus(); break;
    case 'find-query':
    case 'find-step':
      if ((!inApp && command.tab !== active) || !find?.state().open) break;
      try { find.search(command.text, command.type === 'find-step', command.forward !== false); }
      catch (error) { return { error: error.message }; }
      break;
    case 'bookmarks': browserControls?.open('bookmarks'); break;
    case 'extensions': browserControls?.open('extensions'); break;
    case 'bookmark-current': {
      const url = webUrl(tab?.url);
      if (url) browserControls?.open('bookmarks', browserControls.state().bookmarks.find(item => item.url === url) || { title: (tab.title || new URL(url).hostname).slice(0, 200), url, folder: '' });
      break;
    }
    case 'bookmark-open': browserControls?.bookmark(command.id, command.newTab === true); break;
    case 'bookmark-folder': if (typeof command.folder === 'string') browserControls?.folder(command.folder); break;
    case 'bookmark-context': browserControls?.context(command.id); break;
    case 'capture': captures?.open(); break;
    case 'updates': openUpdates(); break;
    case 'toggle': if (browserDock) { browserAction('toggle'); break; } visible = !visible; if (visible && !tabs.size) newTab(); layout(); remember(); break;
    case 'chatgpt': {
      if (browserDock) browserAction('open');
      const existing = [...tabs.values()].find((item) => { try { return new URL(item.url).hostname === 'chatgpt.com'; } catch { return false; } });
      if (existing) { active = existing.id; visible = true; layout(); remember(); } else newTab('https://chatgpt.com/'); break;
    }
    case 'new': newTab(); break;
    case 'activate': if (tabs.has(command.id)) { active = command.id; layout(); remember(); } break;
    case 'close': closeTab(command.id); break;
    case 'navigate': {
      const url = addressUrl(command.url);
      if (!url) return { error: 'Enter an HTTP or HTTPS website address.' };
      if (!contents) newTab(url); else { tab.url = url; tab.error = ''; void contents.loadURL(url).catch(() => {}); publish(); remember(); }
      break;
    }
    case 'back': if (contents?.navigationHistory.canGoBack()) contents.navigationHistory.goBack(); break;
    case 'forward': if (contents?.navigationHistory.canGoForward()) contents.navigationHistory.goForward(); break;
    case 'reload': contents?.reload(); break;
    case 'external': if (tab) external(tab.url); break;
    case 'connection-info': if (tab) {
      const report = tab.failures.map((failure) => `${failure.result} · ${failure.host}${failure.path}`).join('\n');
      void dialog.showMessageBox(win, { type: 'info', title: 'Browser connection info', message: report ? 'Some website requests failed' : 'No failed requests captured in this tab',
        detail: `${report || 'Try the failed action once, then check this report again.'}\n\nThis report contains no cookies, headers, query strings, or message bodies. A loaded page does not guarantee its chat service will accept requests.`,
        buttons: ['Close', 'Open browser developer tools'], defaultId: 0, cancelId: 0,
      }).then((answer) => { if (answer.response === 1 && !contents.isDestroyed()) contents.openDevTools({ mode: 'detach' }); });
    } break;
    case 'resize': if (typeof command.ratio === 'number' && Number.isFinite(command.ratio)) { ratio = Math.max(0.25, Math.min(0.65, command.ratio)); if (dragging) { armDragTimeout(); queueLayout(); } else { layout(); remember(); } } break;
    case 'drag': if (command.active === true) beginDrag(); else finishDrag(); break;
    default: return { error: 'Unknown desktop action.' };
  }
  return { ok: true };
});

async function createWindow() {
  terminals = await new TerminalManager({ file: path.join(app.getPath('userData'), 'terminal-sessions.json'), defaultCwd: process.cwd(), emit: event => {
    if (appView && !appView.webContents.isDestroyed()) appView.webContents.send('workspace:terminal-event', event);
  } }).initialize();
  const saved = await preferences.read();
  visible = saved.visible; ratio = saved.ratio; appPath = saved.appPath; maximized = saved.maximized;
  appZoom = saved.appZoom;
  if (smoke && !workspacePhase) visible = true;
  else syncCardsBrowser(new URL(appPath, appOrigin).pathname);
  appSession = session.fromPartition('persist:leetanki-app'); browserSession = session.fromPartition('persist:leetanki-browser');
  configureSession(appSession); configureSession(browserSession);
  if (passcode) await appSession.cookies.set({ url: appOrigin, name: 'leet_anki_pass', value: passcode, httpOnly: true, sameSite: 'strict' });
  const primary = screen.getPrimaryDisplay();
  const areas = [primary, ...screen.getAllDisplays().filter((display) => display.id !== primary.id)].map((display) => display.workArea);
  win = new BrowserWindow({ ...fitWindow(saved.bounds, areas), title: 'LeetAnki Desktop', backgroundColor: '#0b0d12', show: !smoke && !installedSmoke,
    icon: path.join(here, 'assets/leetanki.png'),
    webPreferences: { ...securePreferences, preload: path.join(here, 'preload.cjs') } });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  appView = new WebContentsView({ webPreferences: { ...securePreferences, backgroundThrottling: false, zoomMode: 'isolated', session: appSession, preload: path.join(here, 'workspace-preload.cjs') } });
  appFind = browserFind(appView.webContents, layout);
  win.contentView.addChildView(appView); attachNavigation(appView.webContents, true);
  trackPaneDrag(appView.webContents, () => appView.getBounds().x);
  trackPaneDrag(win.webContents, () => 0);
  appView.webContents.on('did-fail-load', (_event, code, _desc, _url, mainFrame) => { if (mainFrame && code !== -3) { notice = 'Workspace unavailable. Check that the local app server is running.'; publish(); } });
  appView.webContents.on('before-input-event', (event, input) => {
    if (projectShortcut(event, input)) return;
    if (zoomKey(event, input, stepAppZoom)) return;
    if (input.type === 'keyDown' && input.key === 'Escape' && appFind.state().open) {
      event.preventDefault();
      appFind.close();
    }
  });
  appView.webContents.on('zoom-changed', (_event, direction) => stepAppZoom(direction));
  appView.webContents.on('did-finish-load', () => { applyAppZoom(); layout(); });
  const rememberAppPage = () => {
    if (appFind.state().open) appFind.close();
    const current = appLocation(appView.webContents.getURL(), appOrigin);
    const pathname = current ? new URL(current, appOrigin).pathname : '';
    const browserChanged = syncCardsBrowser(pathname);
    if (!workspacePresentationPath(pathname)) { workspaceOnly = false; layout(); publishPresentation(); }
    else if (browserChanged) layout();
    if (current) { appPath = current; remember(); }
  };
  appView.webContents.on('did-navigate', rememberAppPage);
  appView.webContents.on('did-navigate-in-page', (_event, _url, mainFrame) => { if (mainFrame) rememberAppPage(); });
  win.on('enter-full-screen', () => { layout(); publishPresentation(); });
  win.on('leave-full-screen', () => { layout(); publishPresentation(); });
  appView.webContents.on('render-process-gone', () => { workspaceOnly = false; browserDock = null; terminals?.detachAll(); layout(); });
  appView.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) { browserDock = null; terminals?.detachAll(); layout(); } });
  win.on('resize', () => { layout(); remember(); });
  win.on('move', remember);
  win.on('maximize', () => { maximized = true; remember(); });
  win.on('unmaximize', () => { maximized = false; remember(); });
  if (maximized) win.maximize();
  appView.webContents.on('will-prevent-unload', (event) => {
    const response = dialog.showMessageBoxSync(win, { type: 'warning', message: 'Leave the workspace?', detail: 'A recording or unsaved work may still be active.', buttons: ['Keep working', 'Leave workspace'], defaultId: 0, cancelId: 0 });
    if (response === 1) event.preventDefault();
    else installRequested = false;
  });
  appView.webContents.once('destroyed', () => { closing = true; clearTimeout(configTimer); void savePreferences().finally(() => { if (!win.isDestroyed()) win.close(); }); });
  win.on('close', (event) => {
    if (closing) return;
    if (updater.state().busy) {
      event.preventDefault();
      const answer = dialog.showMessageBoxSync(win, { type: 'question', message: 'An update is still running.',
        detail: 'Keep the workspace open, or cancel the update before closing.', buttons: ['Keep open', 'Cancel update and close'], defaultId: 0, cancelId: 0 });
      if (answer === 1) void updater.cancel().then(() => win.close());
      return;
    }
    // Existing recording/draft beforeunload handlers decide whether it is safe to close.
    event.preventDefault();
    appView.webContents.close({ waitForBeforeUnload: true });
  });
  win.on('closed', () => {
    void terminals?.dispose();
    captures?.dispose();
    browserControls?.dispose();
    if (updatesWindow && !updatesWindow.isDestroyed()) updatesWindow.close();
    clearTimeout(configTimer); clearTimeout(dragTimer); clearTimeout(resizeTimer);
    if (dockControls && !dockControls.webContents.isDestroyed()) dockControls.webContents.close();
    for (const tab of tabs.values()) if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    tabs.clear(); if (picker) picker.window.close(); void finishDesktop();
  });
  browserControls = await browserTools({ file: path.join(app.getPath('userData'), 'browser-tools.json'), session: browserSession, parent: win, changed: publish, views: () => [...tabs.values()].map(tab => tab.view.webContents), smoke, navigate: (url, fresh = false) => {
    const tab = tabs.get(active);
    visible = true; if (browserDock) browserAction('open');
    if (fresh || !tab) newTab(url); else { tab.url = url; void tab.view.webContents.loadURL(url).catch(() => {}); layout(); remember(); }
  } });
  win.webContents.on('before-input-event', (event, input) => {
    if (projectShortcut(event, input)) return;
    const tab = visible && tabs.get(active);
    zoomKey(event, input, tab ? action => changeZoom(tab, action) : stepAppZoom);
  });
  captures = quickCapture({ origin: appOrigin, session: appSession, register: !smoke, openSaved: url => {
    if (win.isMinimized()) win.restore(); win.show(); win.focus(); void appView.webContents.loadURL(url); appView.webContents.focus();
  } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Workspace', submenu: [
      { label: 'Quick capture (Ctrl/⌘+Shift+Space)', click: () => captures.open() },
      { label: 'Bookmark current browser page', accelerator: 'CommandOrControl+D', click: () => { const tab = tabs.get(active); const url = webUrl(tab?.url); if (url) browserControls.open('bookmarks', browserControls.state().bookmarks.find(item => item.url === url) || { title: (tab.title || new URL(url).hostname).slice(0, 200), url, folder: '' }); } },
      { label: 'Bookmarks toolbar', click: () => browserControls.open('bookmarks') },
      { label: 'Browser extensions', click: () => browserControls.open('extensions') },
      { label: 'Send current browser page to Study', click: () => { void sendBrowserToStudy().catch(sendStudyFailed); } },
      { label: 'Find in workspace page', click: openAppFind },
      { label: 'Find in browser page (Ctrl/⌘+F in browser)', click: () => openFind() },
      { label: 'Pin/unpin current browser tab', click: () => { const tab = tabs.get(active); if (tab) pinTab(tab.id, !tab.pinned); } },
      { label: 'Reopen closed browser tab', accelerator: 'CommandOrControl+Shift+T', click: () => reopenTab() },
      { label: 'Desktop updates & recovery', click: openUpdates },
      { label: 'Toggle browser pane', accelerator: 'CommandOrControl+Shift+B', click: () => { if (browserDock) { browserAction('toggle'); return; } visible = !visible; if (visible && !tabs.size) newTab(); layout(); remember(); } },
      { label: 'Website address', accelerator: 'CommandOrControl+L', click: () => { visible = true; if (browserDock) browserAction('open'); if (!tabs.size) newTab(); layout(); remember(); publish({ focusAddress: true }); (browserDock ? dockControls : win)?.webContents.focus(); } },
      { label: 'Reload workspace', accelerator: 'CommandOrControl+Shift+R', click: () => appView.webContents.reload() },
      { type: 'separator' }, { role: 'quit' },
    ] }, { role: 'editMenu' }, { role: 'viewMenu' },
  ]));
  win.on('blur', finishDrag);
  win.webContents.on('render-process-gone', finishDrag);
  await win.loadFile(path.join(here, 'shell.html'));
  if (smoke && !workspacePhase) newTab(webUrl(process.env.LEETANKI_DESKTOP_SMOKE_URL) || `${appOrigin}/api/desktop/health`);
  else {
    const restored = saved.tabs.map((url, index) => newTab(url, saved.pinnedTabs[index]));
    active = restored[saved.activeTab]?.id ?? restored[0]?.id ?? null;
  }
  layout();
  await appView.webContents.loadURL(`${appOrigin}${smoke && !workspacePhase ? '/' : appPath}`);
  restoring = false;
  remember();
  if (captureSmoke) await captureSmokeTest();
  else if (workspacePhase) await workspaceSmokeTest(saved);
  else if (smoke) await smokeTest();
}
/** Two real launches with the same disposable profile; no user documents edited. */
async function workspaceSmokeTest(saved) {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const waitFor = async (condition) => {
    const deadline = Date.now() + 5000;
    while (!condition() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    assert(condition(), 'Window/navigation state did not settle.');
  };
  const expectedPath = '/study';
  const first = `${appOrigin}/api/desktop/health?restore-tab=first`;
  const second = `${appOrigin}/api/desktop/health?restore-tab=second`;
  if (workspacePhase === 'write') {
    win.show(); win.unmaximize(); win.setSize(1180, 780);
    await waitFor(() => !win.isMaximized() && win.getNormalBounds().width === 1180);
    await appView.webContents.loadURL(`${appOrigin}/notes`);
    await appView.webContents.executeJavaScript(`new Promise(resolve => setTimeout(resolve, 600))`);
    await appView.webContents.executeJavaScript(`window.__workspaceCheck = true; document.querySelector('a[href="/study"]').click()`);
    await waitFor(() => appPath === expectedPath);
    assert(await appView.webContents.executeJavaScript(`window.__workspaceCheck === true`), 'App page change must exercise client-side navigation.');
    for (const id of [...tabs.keys()]) closeTab(id);
    const a = newTab(first), b = newTab(second), removed = newTab(`${appOrigin}/api/desktop/health?closed=1`);
    closeTab(removed.id);
    await Promise.all([a.loaded, b.loaded]);
    await appView.webContents.executeJavaScript(`document.querySelector('a[href="/cards"]').click()`);
    await waitFor(() => appPath === '/cards');
    assert(!visible && !b.view.getVisible() && tabs.get(b.id) === b, 'Entering Cards should hide the browser and keep its tabs open.');
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'toggle' })`);
    await appView.webContents.executeJavaScript(`history.replaceState(history.state, '', '/cards?view=study')`);
    await waitFor(() => appPath === '/cards?view=study');
    assert(visible && b.view.getVisible(), 'Manually opening the browser should work throughout a Cards visit.');
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'toggle' })`);
    await appView.webContents.executeJavaScript(`document.querySelector('a[href="/study"]').click()`);
    await waitFor(() => appPath === expectedPath);
    assert(visible && b.view.getVisible(), 'Leaving Cards should restore the previous browser visibility.');
    await appView.webContents.loadURL(`${appOrigin}/docs`);
    const zoomKeyOnApp = async (keyCode, factor) => {
      appView.webContents.focus();
      const modifiers = [process.platform === 'darwin' ? 'meta' : 'control'];
      appView.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      appView.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
      await waitFor(() => Math.abs(appView.webContents.getZoomFactor() - factor) < 0.001);
    };
    await zoomKeyOnApp('+', 1.1);
    await zoomKeyOnApp('+', 1.25);
    await zoomKeyOnApp('-', 1.1);
    await zoomKeyOnApp('0', 1);
    appView.webContents.emit('zoom-changed', {}, 'in');
    await waitFor(() => Math.abs(appView.webContents.getZoomFactor() - 1.1) < 0.001);
    await zoomKeyOnApp('0', 1);
    await zoomKeyOnApp('+', 1.1);
    assert(b.view.webContents.getZoomFactor() === 1 && win.webContents.getZoomFactor() === 1, 'App zoom must leave the browser and shell at their original scale.');
    assert(await win.webContents.executeJavaScript(`document.getElementById('app-zoom').textContent === 'Zoom 110%'`), 'The toolbar should show the app zoom.');
    await appView.webContents.loadURL(`${appOrigin}${expectedPath}`);
    assert(Math.abs(appView.webContents.getZoomFactor() - 1.1) < 0.001, 'Navigating to another page should retain the app zoom.');
    const originalAppZoom = appView.webContents.getZoomFactor();
    await browserControls.zoom.change(second, 'in'); await browserControls.zoom.change(second, 'in');
    assert(Math.abs(b.view.webContents.getZoomFactor() - 1.25) < 0.001 && appView.webContents.getZoomFactor() === originalAppZoom, 'Site zoom must apply to the browser only.');
    const originalView = b.view.webContents.id;
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'tab-pin', id: ${b.id}, pinned: true })`);
    assert(b.pinned && b.view.webContents.id === originalView, 'Pinning must preserve the existing browser view.');
    const pinnedState = await win.webContents.executeJavaScript(`window.desktop.state()`);
    assert(pinnedState.tabs[0].id === b.id && pinnedState.tabs[0].pinned, 'Pinned tabs must appear first.');
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'tab-pin', id: ${b.id}, pinned: false })`);
    assert(!b.pinned && b.view.webContents.id === originalView, 'Unpinning must preserve the browser view.');
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'tab-pin', id: ${b.id}, pinned: true })`);
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'activate', id: ${a.id} })`);
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'resize', ratio: 0.57 })`);
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'toggle' })`);
    win.maximize(); await waitFor(() => win.isMaximized() && maximized);
    await savePreferences();
  } else {
    win.show(); await waitFor(() => win.isMaximized());
    assert(saved.appPath === expectedPath && appView.webContents.getURL() === `${appOrigin}${expectedPath}`, `Last app page and SPA location must restore (saved=${saved.appPath}, loaded=${appView.webContents.getURL()}).`);
    assert(!visible && ratio === 0.57, 'Hidden pane and width must restore.');
    assert(saved.maximized && maximized && win.isMaximized(), 'Maximized window must restore.');
    assert(saved.bounds.width === 1180 && saved.bounds.height === 780, 'Normal window size must survive maximizing.');
    assert(JSON.stringify(orderedBrowserTabs(tabs.values()).map((tab) => tab.url)) === JSON.stringify([second, first]), 'Pinned-first browser tab order and closed tabs must restore.');
    assert(saved.pinnedTabs[0] === true && orderedBrowserTabs(tabs.values())[0].pinned, 'Pinned status must survive a real app restart.');
    await win.webContents.executeJavaScript(`new Promise((resolve, reject) => { const end = Date.now() + 5000; const check = () => { const node = document.querySelector('#tabs .tab.pinned'); if (node && !node.querySelector('.close') && node.querySelector('[aria-label^="Pinned tab:"]')) resolve(); else if (Date.now() > end) reject(new Error('Pinned tab UI did not restore')); else setTimeout(check, 50); }; check(); })`);
    assert(tabs.get(active)?.url === first, 'Selected browser tab must restore.');
    await Promise.all([...tabs.values()].map((tab) => tab.loaded));
    assert(Math.abs(browserControls.zoom.factor(first) - 1.25) < 0.001 && [...tabs.values()].every(tab => Math.abs(tab.view.webContents.getZoomFactor() - 1.25) < 0.001), 'Saved site zoom must restore in every matching tab after restart.');
    assert(saved.appZoom === 1.1 && Math.abs(appView.webContents.getZoomFactor() - 1.1) < 0.001, 'App zoom must restore independently of browser zoom.');
    assert(!visible && ratio === 0.57, 'Background tab loads must retain pane state.');
    win.unmaximize();
    await waitFor(() => !win.isMaximized() && win.getBounds().width === 1180 && win.getBounds().height === 780);
    await win.webContents.executeJavaScript(`window.desktop.command({ type: 'toggle' })`);
    await win.webContents.executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    await writeFile('/tmp/leetanki-pinned-tabs.png', (await win.webContents.capturePage()).toPNG());
  }
  console.log(`DESKTOP_WORKSPACE_${workspacePhase.toUpperCase()}_OK`);
  win.close();
}
/** End-to-end permission/capture/encode/replay check. No file, upload, microphone or system screen. */
async function captureSmokeTest() {
  win.show();
  const result = await appView.webContents.executeJavaScript(`(async () => {
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 12 }, audio: false });
      const chunks = [];
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
      const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = reject; });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.start(250);
      await new Promise((resolve) => setTimeout(resolve, 2000));
      recorder.stop(); await stopped;
      const blob = new Blob(chunks, { type: recorder.mimeType });
      const video = document.createElement('video'); video.muted = true;
      const url = URL.createObjectURL(blob); video.src = url;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Replay metadata timed out')), 5000);
        video.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
        video.onerror = () => { clearTimeout(timer); reject(new Error('Recorded video could not be decoded')); };
      });
      const result = { bytes: blob.size, width: video.videoWidth, height: video.videoHeight, type: blob.type };
      video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
      return result;
    } finally { stream?.getTracks().forEach((track) => track.stop()); }
  })()`, true);
  if (!(result.bytes > 0 && result.width > 0 && result.height > 0)) throw new Error('Captured recording did not contain playable video.');
  // A remote view at the same loopback origin still uses a separate session: deny it.
  const remote = tabs.get(active)?.view.webContents;
  if (remote) {
    const denied = await remote.executeJavaScript(`navigator.mediaDevices.getDisplayMedia({ video: true }).then(stream => { stream.getTracks().forEach(track => track.stop()); return false; }, () => true)`, true);
    if (!denied) throw new Error('External browser view unexpectedly received screen capture access.');
  }
  console.log(`DESKTOP_CAPTURE_OK ${JSON.stringify({ ...result, externalViewDenied: true, uploaded: false, saved: false })}`);
  closing = true; appView.webContents.close(); win.close();
}
async function smokeTest() {
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'terminal-workspace') {
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_TERMINAL_FIXTURE) throw new Error('Terminal workspace smoke requires an isolated fixture.');
    const { terminalWorkspaceSmoke } = await import('./terminal-workspace-smoke.mjs');
    await terminalWorkspaceSmoke({ win, appView, origin: appOrigin, terminals, tabs });
    console.log('DESKTOP_TERMINAL_WORKSPACE_SMOKE_OK'); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'browser-dock') {
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_BROWSER_DOCK_FIXTURE) throw new Error('Browser docking smoke requires an isolated fixture.');
    const { browserDockSmoke } = await import('./browser-dock-smoke.mjs');
    await browserDockSmoke({ win, appView, origin: appOrigin, tabs, active: () => active, dock: () => browserDock, controls: () => dockControls });
    console.log('DESKTOP_BROWSER_DOCK_SMOKE_OK'); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'video-workspace') {
    const fixture = JSON.parse(process.env.LEETANKI_VIDEO_WORKSPACE_FIXTURE || '{}');
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !['video', 'unit', 'next'].every(key => /^[a-f0-9-]{36}$/i.test(fixture[key] || ''))) throw new Error('Video workspace smoke requires an isolated fixture.');
    const result = await (await import('./video-workspace-smoke.mjs')).videoWorkspaceSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_VIDEO_WORKSPACE_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'pdf-workspace') {
    const fixture = JSON.parse(process.env.LEETANKI_PDF_WORKSPACE_FIXTURE || '{}');
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !['pdf', 'chapter', 'next'].every(key => /^[a-f0-9-]{36}$/i.test(fixture[key] || ''))) throw new Error('PDF workspace smoke requires an isolated fixture.');
    const result = await (await import('./pdf-workspace-smoke.mjs')).pdfWorkspaceSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_PDF_WORKSPACE_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'study-home') {
    const fixture = JSON.parse(process.env.LEETANKI_STUDY_HOME_FIXTURE || '{}');
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !['topic', 'video', 'destination'].every(key => /^[a-f0-9-]{36}$/i.test(fixture[key] || ''))) throw new Error('Study home smoke requires an isolated fixture.');
    const result = await (await import('./study-home-smoke.mjs')).studyHomeSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_STUDY_HOME_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'rich-text-media') {
    const fixture = process.env.LEETANKI_RICH_TEXT_MEDIA_FIXTURE;
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !/^[a-f0-9-]{36}$/i.test(fixture || '')) throw new Error('Rich text smoke requires an isolated fixture.');
    const result = await (await import('./rich-text-media-smoke.mjs')).richTextMediaSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_RICH_TEXT_MEDIA_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'notebook-tables') {
    const fixture = process.env.LEETANKI_NOTEBOOK_TABLES_FIXTURE;
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !/^[a-f0-9-]{36}$/i.test(fixture || '')) throw new Error('Tables smoke requires an isolated fixture.');
    const result = await (await import('./notebook-tables-smoke.mjs')).notebookTablesSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_NOTEBOOK_TABLES_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'notebook-containers') {
    const fixture = process.env.LEETANKI_NOTEBOOK_CONTAINERS_FIXTURE;
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !/^[a-f0-9-]{36}$/i.test(fixture || '')) throw new Error('Containers smoke requires an isolated fixture.');
    const result = await (await import('./notebook-containers-smoke.mjs')).notebookContainersSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_NOTEBOOK_CONTAINERS_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'text-colors') {
    const fixture = process.env.LEETANKI_TEXT_COLORS_FIXTURE;
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !/^[a-f0-9-]{36}$/i.test(fixture || '')) throw new Error('Text colors smoke requires an isolated fixture.');
    const result = await (await import('./text-colors-smoke.mjs')).textColorsSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_TEXT_COLORS_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'design-runbook') {
    if (!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Runbook smoke requires an isolated database.');
    const result = await (await import('./design-runbook-smoke.mjs')).designRunbookSmoke({ shell: win, appView, origin: appOrigin });
    console.log(`DESKTOP_DESIGN_RUNBOOK_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'study-sequence') {
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_STUDY_SEQUENCE_FIXTURE) throw new Error('Study sequence smoke requires an isolated database fixture.');
    const fixture = JSON.parse(process.env.LEETANKI_STUDY_SEQUENCE_FIXTURE);
    if (!['topicId', 'a', 'b', 'c', 'chapterId'].every(key => /^[a-f0-9-]{36}$/i.test(fixture[key]))) throw new Error('Invalid Study sequence fixture.');
    const result = await (await import('./study-sequence-smoke.mjs')).studySequenceSmoke({ shell: win, appView, origin: appOrigin, fixture });
    console.log(`DESKTOP_STUDY_SEQUENCE_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'browser-selection') {
    const fixture = JSON.parse(process.env.LEETANKI_BROWSER_SELECTION_FIXTURE || '{}');
    if (!process.env.KNOWLEDGE_ISOLATED_DB || !Number.isInteger(fixture.problemId) || !/^[a-z0-9-]+$/.test(fixture.slug || '')) throw new Error('Browser selection smoke requires an isolated fixture.');
    const result = await (await import('./browser-selection-smoke.mjs')).browserSelectionSmoke({ shell: win, appView, origin: appOrigin, browser: tabs.get(active).view.webContents, fixture });
    console.log(`DESKTOP_BROWSER_SELECTION_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }

  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'send-study') {
    const result = await (await import('./send-study-smoke.mjs')).sendStudySmoke({ shell: win, appView, origin: appOrigin, browser: tabs.get(active).view.webContents });
    console.log(`DESKTOP_SEND_STUDY_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'closed-tabs') {
    const result = await (await import('./closed-tabs-smoke.mjs')).closedTabsSmoke({ shell: win, origin: appOrigin, activeTab: () => tabs.get(active), createTab: url => newTab(url) });
    console.log(`DESKTOP_CLOSED_TABS_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'zoom') {
    const result = await (await import('./zoom-smoke.mjs')).zoomSmoke({ shell: win, appView, origin: appOrigin, activeContents: () => tabs.get(active).view.webContents, createTab: url => newTab(url) });
    console.log(`DESKTOP_ZOOM_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  if (process.env.LEETANKI_DESKTOP_SMOKE_ONLY === 'find') {
    const result = await (await import('./find-smoke.mjs')).findSmoke({ shell: win, appContents: appView.webContents, origin: appOrigin, activeContents: () => tabs.get(active).view.webContents, createTab: () => newTab(`${appOrigin}/api/desktop/health?find-other=1`) });
    console.log(`DESKTOP_FIND_SMOKE_OK ${JSON.stringify(result)}`);
    closing = true; appView.webContents.close(); win.close(); return;
  }
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const context = await appView.webContents.executeJavaScript(`({ title: document.title, node: typeof process, bridge: typeof window.desktop, width: innerWidth,
    display: getComputedStyle(document.body).display, background: getComputedStyle(document.body).backgroundColor })`);
  assert(context.display === 'flex' && context.background === 'rgb(11, 13, 18)', 'The workspace theme and Tailwind layout styles must load.');
  assert(context.node === 'undefined' && context.bridge === 'undefined', 'App renderer must not have Node or desktop IPC.');
  const tab = tabs.get(active);
  await tab.loaded;
  const remote = await tab.view.webContents.executeJavaScript(`({ title: document.title, node: typeof process, bridge: typeof window.desktop })`);
  assert(remote.node === 'undefined' && remote.bridge === 'undefined', 'Browser renderer must not have Node or desktop IPC.');
  assert(appSession !== browserSession, 'App and external browser must have separate sessions.');
  const shellState = await win.webContents.executeJavaScript(`window.desktop.state()`);
  assert(shellState.tabs.length === 1 && shellState.visible, 'Shell preload must communicate with the main process.');
  const invalid = await win.webContents.executeJavaScript(`window.desktop.command({ type: 'navigate', url: 'javascript:alert(1)' })`);
  assert(!!invalid.error, 'IPC navigation must reject executable URLs.');
  const before = appView.webContents.id;
  visible = false; layout(); const fullWidth = appView.getBounds().width;
  visible = true; ratio = 0.5; layout();
  assert(appView.webContents.id === before && fullWidth > appView.getBounds().width, 'Layout must resize without remounting the app.');
  const dragAppId = appView.webContents.id, dragBrowserId = tab.view.webContents.id;
  // Exercise the real renderer handlers; pressed metadata is intentionally absent.
  await win.webContents.executeJavaScript(`document.getElementById('divider').dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert(dragging, 'Divider pointer-down must begin dragging.');
  assert(appView.getVisible() && tab.view.getVisible(), 'Both pages must stay visible during dragging.');
  for (const x of [850, 950, 1050]) {
    await win.webContents.executeJavaScript(`document.getElementById('divider').dispatchEvent(new PointerEvent('pointermove', { buttons: 0, clientX: ${x}, bubbles: true }))`);
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert(dragging, 'Movement without pressed-button metadata must not cancel dragging.');
    assert(Math.abs(ratio - (win.getContentSize()[0] - x) / win.getContentSize()[0]) < 0.01, 'Drag movement must change the split.');
  }
  const browserX = tab.view.getBounds().x + 50;
  tab.view.webContents.emit('before-mouse-event', { preventDefault() {} }, { type: 'mouseMove', x: 50, y: 100 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert(dragging && Math.abs(ratio - (win.getContentSize()[0] - browserX) / win.getContentSize()[0]) < 0.01, 'Dragging must continue across the browser view with its native offset.');
  tab.view.webContents.emit('before-mouse-event', { preventDefault() {} }, { type: 'mouseUp', button: 'left', x: 50, y: 100, clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert(!dragging && appView.getVisible() && tab.view.getVisible(), 'Mouse release in either pane must finish dragging without hiding pages.');
  assert(appView.webContents.id === dragAppId && tab.view.webContents.id === dragBrowserId, 'Dragging must retain both page instances.');
  const blocked = await tab.view.webContents.executeJavaScript(`fetch('file:///etc/passwd').then(()=>false,()=>true)`);
  assert(blocked, 'Remote content must not read local files.');
  visible = false; layout();
  const routes = [];
  for (const route of ['/notes', '/study', '/cards', '/problems/contains-duplicate/solve']) {
    await appView.webContents.loadURL(`${appOrigin}${route}`);
    const result = await appView.webContents.executeJavaScript(`({ path: location.pathname, title: document.title, error: !!document.querySelector('nextjs-error-overlay'), media: typeof navigator.mediaDevices?.getDisplayMedia, recorder: typeof MediaRecorder })`);
    assert(!result.error && result.path === route, `App route failed: ${route}`);
    routes.push(result);
  }
  const editors = await appView.webContents.executeJavaScript(`(async () => {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && (!document.querySelector('.monaco-editor') || !document.querySelector('.excalidraw'))) await new Promise(r => setTimeout(r, 250));
    return { monaco: !!document.querySelector('.monaco-editor'), excalidraw: !!document.querySelector('.excalidraw') };
  })()`);
  assert(editors.monaco && editors.excalidraw, 'Monaco and Excalidraw must mount in the Solve workspace.');
  const worker = await appView.webContents.executeJavaScript(`new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob(['onmessage = () => postMessage(42)'], { type: 'text/javascript' }));
    const worker = new Worker(url); const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); resolve(false); }, 5000);
    worker.onmessage = (event) => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); resolve(event.data === 42); }; worker.postMessage('run');
  })`);
  assert(worker, 'Web workers must run inside the app.');
  const python = await appView.webContents.executeJavaScript(`new Promise((resolve) => {
    const worker = new Worker('/pyodide-worker.js', { type: 'module' });
    const finish = (value) => { clearTimeout(timer); worker.terminate(); resolve(value); };
    const timer = setTimeout(() => finish({ ok: false, error: 'Python runtime timed out' }), 90000);
    worker.onmessage = (event) => { if (!event.data.phase) finish(event.data); };
    worker.onerror = () => finish({ ok: false, error: 'Python worker could not load' });
    worker.postMessage({ id: 1, code: 'print(2 + 3)' });
  })`);
  assert(python.ok && python.output === '5', `Python execution failed: ${python.error || python.output}`);
  await appView.webContents.loadURL(`${appOrigin}/settings#desktop`);
  const opened = await appView.webContents.executeJavaScript(`(async () => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const link = document.querySelector('a[href="leetanki-desktop://updates"]');
      if (link) { link.click(); return true; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  })()`);
  assert(opened, 'Settings must provide a desktop updates entry.');
  const updatesDeadline = Date.now() + 10000;
  while (Date.now() < updatesDeadline && (!updatesWindow || updatesWindow.webContents.isLoading() || updatesWindow.webContents.getURL() !== updatesUrl)) await new Promise(resolve => setTimeout(resolve, 50));
  assert(updatesWindow && updatesWindow.webContents.getURL() === updatesUrl, 'The trusted native updates window must open from Settings.');
  const updateInfo = await updatesWindow.webContents.executeJavaScript(`window.maintenance.state()`);
  assert(updateInfo.electron === process.versions.electron && updateInfo.chromium === process.versions.chrome && !updateInfo.busy, 'Desktop versions and release state must load.');
  if (process.env.LEETANKI_DESKTOP_LOG) assert(updateInfo.logAvailable, 'The desktop launcher diagnostic log must be available.');
  const health = await updatesWindow.webContents.executeJavaScript(`window.maintenance.health()`);
  assert(health.database.status === 'ok', 'The diagnostic database probe must succeed.');
  assert(health.workers.journal.status === 'ok', 'The daily-journal worker must report a completed check.');
  assert(['ok', 'warning'].includes(health.workers.ai.status), 'The AI worker must be running or explicitly disabled.');
  assert(health.storage.length === 2 && health.storage.every((row) => row.freeBytes > 0), 'Configured recording/PDF storage must report free disk space.');
  assert(health.build.running === process.env.LEETANKI_DESKTOP_RUNNING_BUILD && health.build.status === 'ok', 'The diagnostic must compare the actual running and selected build.');
  await updatesWindow.webContents.executeJavaScript(`document.getElementById('health-tab').click()`);
  const healthDeadline = Date.now() + 10000;
  while (Date.now() < healthDeadline && !await updatesWindow.webContents.executeJavaScript(`document.querySelectorAll('.health-row').length === 6`)) await new Promise(resolve => setTimeout(resolve, 50));
  assert(await updatesWindow.webContents.executeJavaScript(`document.querySelectorAll('.health-row').length === 6 && !document.getElementById('health-panel').hidden`), 'The native health panel must render all checks.');
  const rejected = await updatesWindow.webContents.executeJavaScript(`window.maintenance.run('invalid-action').then(() => false, () => true)`);
  assert(rejected, 'Update commands must reject unknown actions.');
  assert(await appView.webContents.executeJavaScript(`typeof window.maintenance === 'undefined'`), 'App pages must not have the privileged update bridge.');
  assert(await tab.view.webContents.executeJavaScript(`typeof window.maintenance === 'undefined'`), 'External pages must not have the privileged update bridge.');
  await writeFile('/tmp/leetanki-desktop-updates-smoke.png', (await updatesWindow.webContents.capturePage()).toPNG());
  updatesWindow.close();
  win.show();
  await new Promise(resolve => setTimeout(resolve, 200));
  await appView.webContents.loadURL(`${appOrigin}/settings#backups`);
  await appView.webContents.executeJavaScript(`new Promise(resolve => setTimeout(resolve, 400))`);
  const inventory = await appView.webContents.executeJavaScript(`fetch('/api/export?inspect=1').then(async response => ({ ok: response.ok, value: await response.json() }))`);
  assert(inventory.ok && inventory.value.estimatedBytes > 0 && typeof inventory.value.recordings === 'number', `Workspace backup inspection must work: ${inventory.value.error || ''}`);
  await appView.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(button => button.textContent === 'Check contents & size').click()`);
  const backupDeadline = Date.now() + 30000;
  while (Date.now() < backupDeadline && !await appView.webContents.executeJavaScript(`document.getElementById('portable-backup-title').parentElement.parentElement.textContent.includes('Estimated ')`)) await new Promise(resolve => setTimeout(resolve, 100));
  assert(await appView.webContents.executeJavaScript(`document.getElementById('portable-backup-title').parentElement.parentElement.textContent.includes('Estimated ')`), 'Backup UI must display the checked contents and size.');
  await writeFile('/tmp/leetanki-workspace-backup-export.png', (await appView.webContents.capturePage()).toPNG());
  const { ZipWriter, Uint8ArrayWriter, TextReader, Uint8ArrayReader } = await import('@zip.js/zip.js');
  const fixture = { format: 'leetanki-backup', version: 2, pdfSizes: {}, payload: { version: 1, exportedAt: '2026-10-29T00:00:00Z', settings: { timezone: 'UTC', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' }, progress: [], attempts: [{ problemSlug: 'two-sum', attemptedAt: '2026-10-29T00:00:00Z', studyDate: '2026-10-29', outcome: 'independent', durationSeconds: 5, notes: null }] }, workspace: { recordings: { '11111111-1111-4111-8111-111111111111': { target: 'coding', attempt: 0, mimeType: 'video/webm', durationSeconds: 5, byteSize: 3 } }, workingCode: [], desktop: { appPath: '/notes', tabs: ['https://example.com'] } } };
  const fixtureZip = new ZipWriter(new Uint8ArrayWriter(), { level: 0, useWebWorkers: false });
  await fixtureZip.add('manifest.json', new TextReader(JSON.stringify(fixture)));
  await fixtureZip.add('recordings/11111111-1111-4111-8111-111111111111.bin', new Uint8ArrayReader(new Uint8Array([1, 2, 3])));
  const fixtureBytes = Buffer.from(await fixtureZip.close()).toString('base64');
  await appView.webContents.executeJavaScript(`(() => { const file = new File([Uint8Array.from(atob(${JSON.stringify(fixtureBytes)}), c => c.charCodeAt(0))], 'workspace-preview-fixture.zip', { type: 'application/zip' }); const transfer = new DataTransfer(); transfer.items.add(file); const input = document.querySelector('input[aria-label="Choose backup file"]'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const previewDeadline = Date.now() + 10000;
  while (Date.now() < previewDeadline && !await appView.webContents.executeJavaScript(`document.body.textContent.includes('Restore desktop layout, app page and browser tab URLs')`)) await new Promise(resolve => setTimeout(resolve, 100));
  assert(await appView.webContents.executeJavaScript(`document.body.textContent.includes('Restore desktop layout, app page and browser tab URLs') && document.body.textContent.includes('Recording files')`), 'Restore preview must show recordings and optional desktop layout before any data is changed.');
  await appView.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(button => button.textContent === 'Replace data & import').scrollIntoView({ block: 'center' })`);
  await writeFile('/tmp/leetanki-workspace-backup-preview.png', (await appView.webContents.capturePage()).toPNG());
  const search = await (await import('./search-smoke.mjs')).searchSmoke(appView, win);
  const quickCapture = await (await import('./quick-capture-smoke.mjs')).captureSmoke(win, appSession, captures);
  const browserTools = await (await import('./browser-tools-smoke.mjs')).browserToolsSmoke({ shell: win, controls: browserControls, appView, browserSession, directory: app.getPath('userData'), origin: appOrigin, activeContents: () => tabs.get(active).view.webContents });
  const find = await (await import('./find-smoke.mjs')).findSmoke({ shell: win, origin: appOrigin, activeContents: () => tabs.get(active).view.webContents, createTab: () => newTab(`${appOrigin}/api/desktop/health?find-other=1`) });
  console.log(`DESKTOP_SMOKE_OK ${JSON.stringify({ app: context.title, appIsolated: true, browserIsolated: true, separateSessions: true, paneResize: true, dividerDrag: true, webWorker: true, editors, python: true, browserPage: remote.title, networkFailures: tab.failures, routes, search, quickCapture, browserTools, find })}`);
  closing = true; appView.webContents.close(); win.close();
}
async function finishDesktop() {
  try { await runtime?.stop(); }
  catch (error) {
    dialog.showErrorBox('LeetAnki could not stop PostgreSQL', error.message);
    app.exit(1);
    return;
  }
  if (installRequested) {
    updater.install();
    // NSIS takes over asynchronously. Exit with a failure if it could not be launched.
    setTimeout(() => app.exit(1), 3000).unref();
  } else app.quit();
}

app.on('window-all-closed', () => { if (!packagedWindows) app.quit(); });
app.whenReady().then(async () => {
  if (packagedWindows) {
    passcode = await runtime.start();
    const release = JSON.parse(await readFile(path.join(here, '../windows-release.json'), 'utf8'));
    let engine;
    if (release.updates && !installedSmoke) {
      try {
        const moduleUrl = pathToFileURL(path.join(here, 'windows-update-engine.cjs')).href;
        engine = (await import(moduleUrl)).default.autoUpdater;
      } catch (error) { runtime.log(`Updater could not start: ${error.message}\n`); }
    }
    updater = windowsUpdates({ engine, onChange: updateChanged, log: runtime.log,
      requestRestart: () => { installRequested = true; win.close(); } });
  }
  await createWindow();
  if (installedSmoke) {
    const response = await appSession.fetch(`${appOrigin}/api/desktop/diagnostics`, { credentials: 'include' });
    const report = await response.json();
    if (!response.ok || report.database.status !== 'ok' || report.build.running !== app.getVersion()) throw new Error('Installed workspace health check failed.');
    if (new URL(appView.webContents.getURL()).origin !== appOrigin || !await appView.webContents.executeJavaScript(`document.querySelector('section[aria-label$=" roadmap"]') !== null`)) {
      throw new Error('Installed workspace did not render.');
    }
    const fixture = path.join(app.getPath('userData'), 'smoke-pdf-id');
    if (installedSmoke.endsWith('=write')) {
      const upload = await appSession.fetch(`${appOrigin}/api/study/pdf?title=Installer%20smoke`, {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/pdf' }, body: '%PDF-1.4\n%%EOF\n',
      });
      if (!upload.ok) throw new Error('Could not save the smoke PDF.');
      const resource = await upload.json();
      if (!resource.id) throw new Error('Smoke PDF did not receive an ID.');
      await writeFile(fixture, resource.id);
    } else if (installedSmoke.endsWith('=read')) {
      const id = await readFile(fixture, 'utf8');
      const pdf = await appSession.fetch(`${appOrigin}/api/study/pdf/${id}`, { credentials: 'include' });
      if (!pdf.ok || await pdf.text() !== '%PDF-1.4\n%%EOF\n') throw new Error('The Windows upgrade did not retain the smoke PDF.');
    }
    runtime.log(`LEETANKI_WINDOWS_SMOKE_OK ${app.getVersion()}\n`);
    win.close();
  } else if (packagedWindows) {
    void updater.run('check');
    setInterval(() => {
      if (['current', 'failed'].includes(updater.state().status)) void updater.run('check');
    }, 6 * 60 * 60 * 1000).unref();
  }
}).catch(async error => {
  console.error(`Desktop could not start: ${error.message}`);
  runtime?.log(`Desktop could not start: ${error.message}\n`);
  await runtime?.stop().catch(() => {});
  if (packagedWindows && !installedSmoke) dialog.showErrorBox('LeetAnki could not start', `${error.message}\n\nLog: ${runtime.logFile}`);
  app.exit(1);
});
