/// <reference types="vite/client" />

interface Window {
  chaos: {
    appName: string
    platform: string
    providers: {
      list: () => Promise<Array<{ id: string; name: string; connected: boolean; selectedModel: string | null }>>
      connect: (providerId: string, apiKey: string) => Promise<{ connected: true; models: Array<{ id: string; name: string; description: string }>; selectedModel: string | null }>
      listModels: (providerId: string) => Promise<Array<{ id: string; name: string; description: string }>>
      setModel: (providerId: string, modelId: string) => Promise<{ saved: true; selectedModel: string }>
      disconnect: (providerId: string) => Promise<{ connected: false }>
      connectGemini: (apiKey: string) => Promise<{ connected: true }>
      getGeminiStatus: () => Promise<{ connected: boolean }>
      disconnectGemini: () => Promise<{ connected: false }>
    }
    chat: {
      generate: (providerId: string, modelId: string, prompt: string, onChunk: (chunk: string) => void) => Promise<{ text: string; providerId: string; modelId: string }>
      generateGemini: (prompt: string, onChunk: (chunk: string) => void) => Promise<{ text: string }>
    }
    usage: {
      getSummary: () => Promise<{ requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null; providers: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null; models: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }> }> }>
    }
    models: {
      listGemini: () => Promise<Array<{ id: string; name: string; description: string }>>
      listConnected: () => Promise<Array<{
        providerId: string
        providerName: string
        selectedModel: string | null
        models: Array<{ id: string; name: string; description: string }>
        error?: string
      }>>
    }
    compare: {
      gemini: (prompt: string, models: string[]) => Promise<Array<{ model: string; text: string; error?: string }>>
    }
    conversations: {
      list: () => Promise<Array<{ id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }>>
      save: (conversation: { id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }) => Promise<{ saved: true }>
      delete: (id: string) => Promise<{ deleted: true }>
    }
  }
}
