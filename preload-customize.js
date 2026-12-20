'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petsApi', {
  list: () => ipcRenderer.invoke('pets-list'),
  use: (id) => ipcRenderer.invoke('pets-use', id),
  save: (pet) => ipcRenderer.invoke('pets-save', pet),
  remove: (id) => ipcRenderer.invoke('pets-remove', id),
  openFolder: () => ipcRenderer.send('pets-folder'),
});
