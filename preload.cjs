const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tcWin', {
  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMax: () => ipcRenderer.send('win:toggle-max'),
  close: () => ipcRenderer.send('win:close'),
  onState: (cb) => ipcRenderer.on('win:state', (_e, state) => cb(state)),
  standalone: /standalone/i.test(process.execPath || ''),
  installUpdate: (opts) => ipcRenderer.invoke('update:install', opts),
});
