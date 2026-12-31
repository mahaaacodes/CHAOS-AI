import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('chaos', Object.freeze({
  appName: 'CHAOS AI',
  platform: process.platform
}))
