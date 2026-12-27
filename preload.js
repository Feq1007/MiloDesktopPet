const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('miloAPI', {
  getGlb: () => ipcRenderer.invoke('get-glb'),
  getActions: () => ipcRenderer.invoke('get-actions'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setIgnoreMouse: ignore => ipcRenderer.send('set-ignore-mouse', ignore),
  setWalking: value => ipcRenderer.send('set-walking', value),
  dragStart: () => ipcRenderer.send('pet-drag-start'),
  dragEnd: () => ipcRenderer.send('pet-drag-end'),
  ready: () => ipcRenderer.send('pet-ready'),
  on: (channel, fn) => {
    const listener = (_, ...args) => fn(...args)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
})
