const { contextBridge, ipcRenderer } = require('electron');

// Narrow bridge for the shell UI only. Account tabs (webviews) never see this.
contextBridge.exposeInMainWorld('museAccounts', {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  clearAccountSession: (accountId) =>
    ipcRenderer.invoke('account:clear-session', accountId),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_event, action) => cb(action)),
});
