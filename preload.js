const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openAdmin:       ()         => ipcRenderer.send('open-admin'),
  closeAdmin:      ()         => ipcRenderer.send('close-admin'),
  toggleFullscreen: ()        => ipcRenderer.send('toggle-fullscreen'),
});
