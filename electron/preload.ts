import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('chaos', Object.freeze({
  appName: 'CHAOS AI',
  platform: process.platform,
  providers: Object.freeze({
    connectGemini: (apiKey: string) => ipcRenderer.invoke('providers:connect-gemini', apiKey),
    getGeminiStatus: () => ipcRenderer.invoke('providers:gemini-status'),
    disconnectGemini: () => ipcRenderer.invoke('providers:disconnect-gemini')
  })
}))
