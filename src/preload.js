const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mbg', {
  suggest: q => ipcRenderer.invoke('suggest', q), search: q => ipcRenderer.invoke('search', q), home: () => ipcRenderer.invoke('home'), play: id => ipcRenderer.invoke('play', id),
  getCfg: () => ipcRenderer.invoke('cfg:get'), setCfg: p => ipcRenderer.invoke('cfg:set', p), mini: on => ipcRenderer.invoke('mini', on),
  version: () => ipcRenderer.invoke('version'), checkUpdate: () => ipcRenderer.invoke('update:check'), installUpdate: e => ipcRenderer.invoke('update:install', e),
  getCc: o => ipcRenderer.invoke('cc:get', o), download: o => ipcRenderer.invoke('download', o), reveal: f => ipcRenderer.invoke('reveal', f),
  onDl: f => ipcRenderer.on('dl-progress', (_e, v) => f(v)),
  favGet: () => ipcRenderer.invoke('fav:get'), favSet: f => ipcRenderer.invoke('fav:set', f),
  onMini: f => ipcRenderer.on('mini-state', (_e, v) => f(v))
});
