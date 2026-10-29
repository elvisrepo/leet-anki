// Sandboxed Electron preloads require CommonJS; remote pages receive no preload.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('capture', {
  sources: () => ipcRenderer.invoke('desktop:capture-sources'),
  choose: (id) => ipcRenderer.send('desktop:capture-choose', id),
});
