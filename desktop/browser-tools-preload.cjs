// Only the bundled bookmarks/extensions manager receives this bridge.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('browserTools', {
  state: () => ipcRenderer.invoke('browser-tools:state'),
  run: (action, input) => ipcRenderer.invoke('browser-tools:run', action, input),
  onChange: callback => {
    const listener = () => callback(); ipcRenderer.on('browser-tools:changed', listener);
    return () => ipcRenderer.removeListener('browser-tools:changed', listener);
  },
});
