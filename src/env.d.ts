/// <reference types="vite/client" />

interface Window {
  chaos: {
    appName: string
    platform: string
    providers: {
      connectGemini: (apiKey: string) => Promise<{ connected: true }>
      getGeminiStatus: () => Promise<{ connected: boolean }>
      disconnectGemini: () => Promise<{ connected: false }>
    }
    chat: {
      generateGemini: (prompt: string, onChunk: (chunk: string) => void) => Promise<{ text: string }>
    }
    usage: {
      getSummary: () => Promise<{ requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null; providers: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null; models: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }> }> }>
    }
    models: {
      listGemini: () => Promise<Array<{ id: string; name: string; description: string }>>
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
