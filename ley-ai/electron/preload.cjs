const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('novaDesktop', {
  isDesktopApp: true,
  platform: process.platform,
})