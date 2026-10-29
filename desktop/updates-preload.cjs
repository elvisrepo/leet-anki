// Only the bundled desktop update window receives this bridge.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('maintenance', {
  state: () => ipcRenderer.invoke('desktop:updates-state'),
  run: (action) => ipcRenderer.invoke('desktop:updates-run', action),
  onChange: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('desktop:updates-changed', listener);
    return () => ipcRenderer.removeListener('desktop:updates-changed', listener);
  },
});
