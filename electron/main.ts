import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { readFile, rm, writeFile } from 'node:fs/promises'

const allowedExternalHosts = new Set(['accounts.google.com', 'supabase.com'])
const geminiCredentialFile = () => join(app.getPath('userData'), 'provider-gemini.enc')
const usageFile = () => join(app.getPath('userData'), 'usage-summary.json')
const conversationsFile = () => join(app.getPath('userData'), 'conversations.enc')

type Conversation = { id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }

type UsageBucket = { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }
type UsageSummary = UsageBucket & { providers: Record<string, UsageBucket & { models: Record<string, UsageBucket> }> }
type UsageMetadata = { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
type GeminiModel = { id: string; name: string; description: string }

async function fetchGeminiModels(apiKey: string): Promise<GeminiModel[]> {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) throw new Error(`Could not load Gemini models (HTTP ${response.status}).`)
  const payload = await response.json() as { models?: Array<{ name?: string; displayName?: string; description?: string; supportedGenerationMethods?: string[] }> }
  return (payload.models ?? [])
    .filter(model => model.name && model.supportedGenerationMethods?.includes('generateContent'))
    .map(model => ({ id: model.name!.replace(/^models\//, ''), name: model.displayName || model.name!.replace(/^models\//, ''), description: model.description || '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

const emptyUsageBucket = (): UsageBucket => ({ requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, lastRequestAt: null })

async function readUsage(): Promise<UsageSummary> {
  try {
    const stored = JSON.parse(await readFile(usageFile(), 'utf8')) as Partial<UsageSummary>
    const overall = { ...emptyUsageBucket(), ...stored }
    if (stored.providers) return { ...overall, providers: stored.providers }
    const historical = { ...emptyUsageBucket(), ...stored }
    return { ...overall, providers: overall.requests ? { Gemini: { ...historical, models: { 'Earlier requests (model not recorded)': historical } } } : {} }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...emptyUsageBucket(), providers: {} }
    throw error
  }
}

let usageWriteQueue = Promise.resolve()
function recordUsage(metadata: UsageMetadata | undefined, provider: string, model: string): Promise<void> {
  usageWriteQueue = usageWriteQueue.catch(() => undefined).then(async () => {
  const usage = await readUsage()
  const now = new Date().toISOString()
  const add = (bucket: UsageBucket) => {
    bucket.requests += 1
    bucket.inputTokens += metadata?.promptTokenCount ?? 0
    bucket.outputTokens += metadata?.candidatesTokenCount ?? 0
    bucket.totalTokens += metadata?.totalTokenCount ?? 0
    bucket.lastRequestAt = now
  }
  add(usage)
  const providerUsage = usage.providers[provider] ?? { ...emptyUsageBucket(), models: {} }
  usage.providers[provider] = providerUsage
  add(providerUsage)
  const modelUsage = providerUsage.models[model] ?? emptyUsageBucket()
  providerUsage.models[model] = modelUsage
  add(modelUsage)
  await writeFile(usageFile(), JSON.stringify(usage, null, 2), { mode: 0o600 })
  })
  return usageWriteQueue
}

async function readConversations(): Promise<Conversation[]> {
  try {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure storage is unavailable.')
    const encrypted = await readFile(conversationsFile())
    const decoded = safeStorage.decryptString(encrypted)
    const parsed = JSON.parse(decoded)
    return Array.isArray(parsed) ? parsed as Conversation[] : []
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function writeConversations(conversations: Conversation[]): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure storage is unavailable.')
  await writeFile(conversationsFile(), safeStorage.encryptString(JSON.stringify(conversations)), { mode: 0o600 })
}

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const frame = event.senderFrame
  if (!frame) throw new Error('Untrusted renderer')

  let parsed: URL
  try {
    parsed = new URL(frame.url)
  } catch {
    throw new Error('Untrusted renderer')
  }

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  let isDev = false
  if (rendererUrl) {
    try {
      isDev = parsed.origin === new URL(rendererUrl).origin
    } catch {
      isDev = false
    }
  }

  const isPackaged = parsed.protocol === 'file:'
  if (!isDev && !isPackaged) throw new Error('Untrusted renderer')
}

async function readGeminiKey(): Promise<string | null> {
  try {
    const data = await readFile(geminiCredentialFile())
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure credential storage is unavailable on this device')
    return safeStorage.decryptString(data)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

ipcMain.handle('providers:connect-gemini', async (event, candidate: unknown) => {
  assertTrustedSender(event)
  if (typeof candidate !== 'string' || candidate.trim().length < 20 || candidate.length > 512) {
    throw new Error('Enter a valid Gemini API key.')
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure credential storage is unavailable.')

  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
    headers: { 'x-goog-api-key': candidate.trim() },
    signal: AbortSignal.timeout(12_000)
  })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('Gemini rejected this key. Check it and try again.')
    if (response.status === 429) throw new Error('Gemini rate limited the validation request. Try again shortly.')
    throw new Error(`Gemini could not validate the key (HTTP ${response.status}).`)
  }

  await writeFile(geminiCredentialFile(), safeStorage.encryptString(candidate.trim()), { mode: 0o600 })
  return { connected: true }
})

ipcMain.handle('providers:gemini-status', async event => {
  assertTrustedSender(event)
  const key = await readGeminiKey()
  return { connected: key !== null }
})

ipcMain.handle('providers:disconnect-gemini', async event => {
  assertTrustedSender(event)
  await rm(geminiCredentialFile(), { force: true })
  return { connected: false }
})

ipcMain.handle('usage:get-summary', async event => {
  assertTrustedSender(event)
  return readUsage()
})

ipcMain.handle('models:list-gemini', async event => {
  assertTrustedSender(event)
  const apiKey = await readGeminiKey()
  if (!apiKey) throw new Error('Connect Gemini on the Providers page first.')
  return fetchGeminiModels(apiKey)
})

ipcMain.handle('chat:compare-gemini', async (event, value: unknown) => {
  assertTrustedSender(event)
  if (!value || typeof value !== 'object') throw new Error('Invalid comparison request.')
  const input = value as { prompt?: unknown; models?: unknown }
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 20_000) throw new Error('Enter a message up to 20,000 characters.')
  const prompt = input.prompt.trim()
  if (!Array.isArray(input.models) || input.models.length < 2 || input.models.length > 3 || input.models.some(model => typeof model !== 'string' || !/^[a-zA-Z0-9._-]{2,100}$/.test(model))) throw new Error('Choose two or three valid Gemini models.')
  const apiKey = await readGeminiKey()
  if (!apiKey) throw new Error('Connect Gemini on the Providers page first.')
  const available = new Set((await fetchGeminiModels(apiKey)).map(model => model.id))
  const models = Array.from(new Set(input.models as string[]))
  if (models.length !== input.models.length || models.some(model => !available.has(model))) throw new Error('One or more selected models are no longer available. Refresh the Models page.')
  return Promise.all(models.map(async model => {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 512 } }),
        signal: AbortSignal.timeout(30_000)
      })
      if (!response.ok) return { model, text: '', error: `Request failed (HTTP ${response.status}).` }
      const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: UsageMetadata; modelVersion?: string }
      const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? ''
      await recordUsage(payload.usageMetadata, 'Gemini', payload.modelVersion || model)
      return { model, text, error: text ? undefined : 'The model returned an empty response.' }
    } catch (error) {
      return { model, text: '', error: error instanceof DOMException && error.name === 'TimeoutError' ? 'This model timed out.' : 'Could not complete this model request.' }
    }
  }))
})

ipcMain.handle('conversations:list', async event => {
  assertTrustedSender(event)
  return (await readConversations()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
})

ipcMain.handle('conversations:save', async (event, value: unknown) => {
  assertTrustedSender(event)
  if (!value || typeof value !== 'object') throw new Error('Invalid conversation.')
  const conversation = value as Conversation
  if (typeof conversation.id !== 'string' || !/^[\w-]{1,80}$/.test(conversation.id) || typeof conversation.title !== 'string' || !Array.isArray(conversation.messages)) throw new Error('Invalid conversation data.')
  if (conversation.messages.length > 500 || conversation.messages.some(message => !message || !['user', 'assistant'].includes(message.role) || typeof message.text !== 'string' || message.text.length > 20_000)) throw new Error('Conversation is too large or contains invalid messages.')
  const conversations = await readConversations()
  const saved: Conversation = { id: conversation.id, title: conversation.title.slice(0, 120), updatedAt: new Date().toISOString(), messages: conversation.messages }
  const existing = conversations.findIndex(item => item.id === saved.id)
  if (existing >= 0) conversations[existing] = saved
  else conversations.push(saved)
  await writeConversations(conversations)
  return { saved: true }
})

ipcMain.handle('conversations:delete', async (event, id: unknown) => {
  assertTrustedSender(event)
  if (typeof id !== 'string') throw new Error('Invalid conversation ID.')
  await writeConversations((await readConversations()).filter(item => item.id !== id))
  return { deleted: true }
})

ipcMain.handle('chat:generate-gemini', async (event, prompt: unknown) => {
  assertTrustedSender(event)
  if (typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 20_000) {
    throw new Error('Enter a message up to 20,000 characters.')
  }
  const apiKey = await readGeminiKey()
  if (!apiKey) throw new Error('Connect Gemini on the Providers page first.')

  const request = (model: string, streaming: boolean) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${streaming ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt.trim() }] }],
      generationConfig: model === 'gemini-3.8-flash'
        ? { maxOutputTokens: 512, thinkingConfig: { thinkingLevel: 'LOW' } }
        : { maxOutputTokens: 512 }
    }),
    signal: AbortSignal.timeout(streaming ? 20_000 : 15_000)
  })
  let response: Response | null = null
  let useFallback = false
  let usedModel = 'gemini-3.5-flash-lite'
  try {
    response = await request('gemini-3.5-flash-lite', false)
    useFallback = response.status === 503
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') useFallback = true
    else throw error
  }
  if (useFallback) {
    usedModel = 'gemini-3.8-flash'
    try {
      response = await request('gemini-3.8-flash', true)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') throw new Error('Gemini timed out on both models. Try again later.')
      throw error
    }
  }
  if (!response) throw new Error('Gemini did not return a response.')
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('Gemini rejected the saved key. Reconnect it on the Providers page.')
    if (response.status === 429) throw new Error('Gemini rate limited this request. Try again shortly.')
    if (response.status === 503) throw new Error('Gemini is temporarily unavailable. Try your message again in a moment.')
    throw new Error(`Gemini request failed (HTTP ${response.status}).`)
  }
  if (!response.body) throw new Error('Gemini returned no response stream.')

  if (!useFallback) {
    const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: UsageMetadata }
    const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? ''
    if (text) event.sender.send('chat:gemini-chunk', text)
    await recordUsage(payload.usageMetadata, 'Gemini', usedModel)
    return { text }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let answer = ''
  let usageMetadata: UsageMetadata | undefined
  while (true) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    buffer = buffer.replace(/\r\n/g, '\n')
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    if (done && buffer.trim()) events.push(buffer)
    if (done) buffer = ''
    for (const eventText of events) {
      for (const line of eventText.split('\n')) {
        if (!line.startsWith('data:')) continue
        try {
          const payload = JSON.parse(line.slice(5).trim()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: UsageMetadata }
          if (payload.usageMetadata) usageMetadata = payload.usageMetadata
          const chunk = payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? ''
          if (chunk) {
            answer += chunk
            event.sender.send('chat:gemini-chunk', chunk)
          }
        } catch {
          // Ignore incomplete or non-content SSE frames.
        }
      }
    }
    if (done) break
  }
  await recordUsage(usageMetadata, 'Gemini', usedModel)
  return { text: answer }
})

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1060,
    minHeight: 700,
    backgroundColor: '#090b12',
    title: 'CHAOS AI',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' && allowedExternalHosts.has(parsed.hostname)) {
        void shell.openExternal(url)
      }
    } catch {
      // Ignore malformed or unsupported navigation targets.
    }
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
