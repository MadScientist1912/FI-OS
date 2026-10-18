const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('fios', Object.freeze({
  status: () => ipcRenderer.invoke('fios:status'),
  importLicense: () => ipcRenderer.invoke('fios:import-license'),
  openProduct: () => ipcRenderer.invoke('fios:open-product'),
  openPortal: () => ipcRenderer.invoke('fios:open-portal'),
  openDemo: () => ipcRenderer.invoke('fios:open-demo'),
}));
