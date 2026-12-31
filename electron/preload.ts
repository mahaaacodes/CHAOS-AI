import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('chaos', Object.freeze({
  appName: 'CHAOS AI',
  platform: process.platform,
  providers: Object.freeze({
    list: () => ipcRenderer.invoke('providers:list'),
    connect: (providerId: string, apiKey: string) => ipcRenderer.invoke('providers:connect', { providerId, apiKey }),
    listModels: (providerId: string) => ipcRenderer.invoke('providers:list-models', providerId),
    setModel: (providerId: string, modelId: string) => ipcRenderer.invoke('providers:set-model', { providerId, modelId }),
    disconnect: (providerId: string) => ipcRenderer.invoke('providers:disconnect', providerId),
    connectGemini: (apiKey: string) => ipcRenderer.invoke('providers:connect-gemini', apiKey),
    getGeminiStatus: () => ipcRenderer.invoke('providers:gemini-status'),
    disconnectGemini: () => ipcRenderer.invoke('providers:disconnect-gemini')
  }),
  chat: Object.freeze({
    generate: (providerId: string, modelId: string, prompt: string, onChunk: (chunk: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, chunk: string) => onChunk(chunk)
      ipcRenderer.on('chat:provider-chunk', listener)
      return ipcRenderer.invoke('chat:generate', { providerId, modelId, prompt })
        .finally(() => ipcRenderer.removeListener('chat:provider-chunk', listener)) as Promise<{ text: string; providerId: string; modelId: string }>
    },
    generateGemini: (prompt: string, onChunk: (chunk: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, chunk: string) => onChunk(chunk)
      ipcRenderer.on('chat:gemini-chunk', listener)
      return ipcRenderer.invoke('chat:generate-gemini', prompt).finally(() => ipcRenderer.removeListener('chat:gemini-chunk', listener)) as Promise<{ text: string }>
    }
  }),
  usage: Object.freeze({
    getSummary: () => ipcRenderer.invoke('usage:get-summary')
  }),
  models: Object.freeze({
    listGemini: () => ipcRenderer.invoke('models:list-gemini'),
    listConnected: () => ipcRenderer.invoke('models:list-connected')
  }),
  compare: Object.freeze({
    gemini: (prompt: string, models: string[]) => ipcRenderer.invoke('chat:compare-gemini', { prompt, models })
  }),
  conversations: Object.freeze({
    list: () => ipcRenderer.invoke('conversations:list'),
    save: (conversation: { id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }) => ipcRenderer.invoke('conversations:save', conversation),
    delete: (id: string) => ipcRenderer.invoke('conversations:delete', id)
  })
}))
