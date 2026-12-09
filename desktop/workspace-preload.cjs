// Sandboxed Electron preloads use CommonJS. Only the local app receives this bridge.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('journalDictation', {
  transcribe: (id, wav) => ipcRenderer.invoke('workspace:journal-dictation', id, wav),
  cancel: id => ipcRenderer.send('workspace:journal-dictation-cancel', id),
});

// Give focused editors first use of their own find shortcut.
window.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey
    || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
  event.preventDefault();
  ipcRenderer.send('workspace:find-open');
});

contextBridge.exposeInMainWorld('workspacePresentation', {
  state: () => ipcRenderer.invoke('workspace:presentation', 'state'),
  setWorkspaceOnly: value => ipcRenderer.invoke('workspace:presentation', 'workspace', value),
  toggleFullscreen: () => ipcRenderer.invoke('workspace:presentation', 'fullscreen'),
  onState: callback => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('workspace:presentation-changed', listener);
    return () => ipcRenderer.removeListener('workspace:presentation-changed', listener);
  },
});
contextBridge.exposeInMainWorld('workspaceBrowser', {
  openGoogleExternal: url => ipcRenderer.invoke('workspace:open-google-external', url),
  openGoogleEditor: url => ipcRenderer.invoke('workspace:open-google-editor', url),
  claim: token => ipcRenderer.invoke('workspace:browser', { action: 'claim', token }),
  update: (token, opened, bounds) => ipcRenderer.invoke('workspace:browser', { action: 'update', token, opened, bounds }),
  release: token => ipcRenderer.invoke('workspace:browser', { action: 'release', token }),
  onAction: callback => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('workspace:browser-action', listener);
    return () => ipcRenderer.removeListener('workspace:browser-action', listener);
  },
});

contextBridge.exposeInMainWorld('workspaceTerminal', {
  request: request => ipcRenderer.invoke('workspace:terminal', request),
  onEvent: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('workspace:terminal-event', listener);
    return () => ipcRenderer.removeListener('workspace:terminal-event', listener);
  },
});
contextBridge.exposeInMainWorld('workspaceProjectFiles', {
  request: request => ipcRenderer.invoke('workspace:project-files', request),
  onShortcut: callback => {
    const listener = (_event, mode) => callback(mode);
    ipcRenderer.on('workspace:project-shortcut', listener);
    return () => ipcRenderer.removeListener('workspace:project-shortcut', listener);
  },
});
