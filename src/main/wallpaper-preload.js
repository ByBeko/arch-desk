// Video duvar kağıdı sayfasının tek yetkisi: masaüstü örtüldü bilgisini almak
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aura', {
  on: (channel, fn) => {
    if (channel === 'desktop:covered') ipcRenderer.on(channel, (_e, value) => fn(!!value));
  },
});
