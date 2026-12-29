// Bridge between the sandboxed page and the main process (file access, menu).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('spin2host', {
  isElectron: true,
  platform: process.platform,
  open: () => ipcRenderer.invoke('open-file'),
  save: (file, bytes) => file.path
    ? ipcRenderer.invoke('save-file', file.path, bytes)
    : ipcRenderer.invoke('save-file-as', file.name, bytes),
  saveAs: (file, bytes) => ipcRenderer.invoke('save-file-as', file.path || file.name, bytes),
  confirmDiscard: (name) => ipcRenderer.invoke('confirm-discard', name),
  initialFile: () => ipcRenderer.invoke('initial-file'),
  readDropped: (f) => ipcRenderer.invoke('read-path', webUtils.getPathForFile(f)),
  readNear: (basePath, name) => ipcRenderer.invoke('read-near', basePath, name),
  saveBinary: (file, name, bytes) => ipcRenderer.invoke('save-binary', file.path, name, bytes),
  setTitle: (t) => ipcRenderer.send('set-title', t),
  setDirty: (d) => ipcRenderer.send('set-dirty', d),
  closeNow: () => ipcRenderer.send('close-now'),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
});
