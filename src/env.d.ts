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
  }
}
