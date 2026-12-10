const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('okestreWindow', {
  allowEditorClipboard: origin => ipcRenderer.invoke('editor-clipboard-origin', origin),
  minimize: () => ipcRenderer.send('window-action', 'minimize'),
  toggle_maximize: () => ipcRenderer.send('window-action', 'toggle_maximize'),
  close: () => ipcRenderer.send('window-action', 'close'),
});

contextBridge.exposeInMainWorld('okestreUpdates', {
  getState: () => ipcRenderer.invoke('updates-state'),
  check: () => ipcRenderer.invoke('updates-check'),
  install: () => ipcRenderer.invoke('updates-install'),
  subscribe: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('updates-changed', listener);
    return () => ipcRenderer.removeListener('updates-changed', listener);
  },
});
