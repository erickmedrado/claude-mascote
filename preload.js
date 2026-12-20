'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mascotApi', {
  init: () => ipcRenderer.invoke('get-init'),
  onStatus: (cb) => ipcRenderer.on('status', (_e, s) => cb(s)),
  onConfig: (cb) => ipcRenderer.on('config', (_e, c) => cb(c)),
  onCursor: (cb) => ipcRenderer.on('cursor', (_e, p) => cb(p)),
  dragStart: (grab) => ipcRenderer.send('drag-start', grab),
  dragEnd: () => ipcRenderer.send('drag-end'),
  setIgnore: (ignore) => ipcRenderer.send('set-ignore', !!ignore),
  contextMenu: () => ipcRenderer.send('context-menu'),
  poke: () => ipcRenderer.send('poke'),
});
