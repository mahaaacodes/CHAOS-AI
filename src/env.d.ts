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
      getSummary: () => Promise<{ requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }>
    }
  }
}
