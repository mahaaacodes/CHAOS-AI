import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { readFile, rm, writeFile } from 'node:fs/promises'

const allowedExternalHosts = new Set(['accounts.google.com', 'supabase.com'])
const credentialFile = (providerId: ProviderId) => join(app.getPath('userData'), `provider-${providerId}.enc`)
const providerSettingsFile = () => join(app.getPath('userData'), 'provider-settings.json')
const usageFile = () => join(app.getPath('userData'), 'usage-summary.json')
const conversationsFile = () => join(app.getPath('userData'), 'conversations.enc')

type Conversation = { id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }

type UsageBucket = { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }
type UsageSummary = UsageBucket & { providers: Record<string, UsageBucket & { models: Record<string, UsageBucket> }> }
type UsageMetadata = { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
type GeminiModel = { id: string; name: string; description: string }
type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'xai' | 'nvidia'
type ProviderModel = { id: string; name: string; description: string }
type ProviderSettings = { selectedModels: Partial<Record<ProviderId, string>> }

const providerCatalog: Array<{ id: ProviderId; name: string }> = [
  { id: 'gemini', name: 'Google Gemini' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'anthropic', name: 'Anthropic (Claude)' },
  { id: 'groq', name: 'Groq' },
  { id: 'xai', name: 'xAI (Grok)' },
  { id: 'nvidia', name: 'NVIDIA NIM' }
]

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && providerCatalog.some(provider => provider.id === value)
}

// The composer currently sends text-only prompts. Exclude catalogue entries
// intended for image, video, audio, embedding, classification, or detection tasks.
function isChatModelCandidate(modelId: string, displayName = ''): boolean {
  const identity = `${modelId} ${displayName}`.toLowerCase()
  const nonChatPatterns = [
    /embedding|embed(?:-|_|$)/,
    /whisper|transcri(?:be|ption)|\\basr\\b|text-to-speech|\\btts\\b|speech|audio|music|lyria|\\blyra\\b/,
    /nano[-_ ]?banana|imagen|veo|image[-_ ]?(?:generation|gen|editing)|video[-_ ]?(?:generation|gen|detector)|synthetic-video/,
    /moderation|rerank|classifier|classification|detector|detection|gliner|\\bpii\\b|ocr|segmentation|depth-estimation/,
    /starcoder|cosmos-reason/
  ]
  return !nonChatPatterns.some(pattern => pattern.test(identity))
}

async function fetchGeminiModels(apiKey: string): Promise<ProviderModel[]> {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) throw new Error(`Could not load Gemini models (HTTP ${response.status}).`)
  const payload = await response.json() as { models?: Array<{ name?: string; displayName?: string; description?: string; supportedGenerationMethods?: string[] }> }
  return (payload.models ?? [])
    .filter(model => model.name && model.supportedGenerationMethods?.includes('generateContent'))
    .filter(model => isChatModelCandidate(model.name!, model.displayName || ''))
    .map(model => ({ id: model.name!.replace(/^models\//, ''), name: model.displayName || model.name!.replace(/^models\//, ''), description: model.description || '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function fetchProviderModels(providerId: ProviderId, apiKey: string): Promise<ProviderModel[]> {
  if (providerId === 'gemini') return fetchGeminiModels(apiKey)

  const endpoints: Record<Exclude<ProviderId, 'gemini'>, string> = {
    openai: 'https://api.openai.com/v1/models',
    anthropic: 'https://api.anthropic.com/v1/models?limit=1000',
    groq: 'https://api.groq.com/openai/v1/models',
    xai: 'https://api.x.ai/v1/models',
    nvidia: 'https://integrate.api.nvidia.com/v1/models'
  }
  const headers: Record<string, string> = providerId === 'anthropic'
    ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${apiKey}` }

  const response = await fetch(endpoints[providerId], { headers, signal: AbortSignal.timeout(15_000) })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('The provider rejected this API key. Check the key and its permissions.')
    if (response.status === 429) throw new Error('The provider rate-limited the model lookup. Try again shortly.')
    throw new Error(`Could not load models from ${providerCatalog.find(provider => provider.id === providerId)?.name ?? providerId} (HTTP ${response.status}).`)
  }

  const payload = await response.json() as {
    data?: Array<{ id?: string; name?: string; display_name?: string; description?: string; owned_by?: string }>
  }
  const models = (payload.data ?? [])
    .filter(model => typeof model.id === 'string' && model.id.length > 0)
    .filter(model => isChatModelCandidate(model.id!, model.display_name || model.name || ''))
    .map(model => ({
      id: model.id!,
      name: model.display_name || model.name || model.id!,
      description: model.description || (model.owned_by ? `Provided by ${model.owned_by}` : '')
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return models
}

async function readProviderSettings(): Promise<ProviderSettings> {
  try {
    return JSON.parse(await readFile(providerSettingsFile(), 'utf8')) as ProviderSettings
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { selectedModels: {} }
    throw error
  }
}

async function writeProviderSettings(settings: ProviderSettings): Promise<void> {
  await writeFile(providerSettingsFile(), JSON.stringify(settings, null, 2), { mode: 0o600 })
}

async function readProviderKey(providerId: ProviderId): Promise<string | null> {
  try {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure credential storage is unavailable.')
    return safeStorage.decryptString(await readFile(credentialFile(providerId)))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function writeProviderKey(providerId: ProviderId, apiKey: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows secure credential storage is unavailable.')
  await writeFile(credentialFile(providerId), safeStorage.encryptString(apiKey), { mode: 0o600 })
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
  return readProviderKey('gemini')
}

ipcMain.handle('providers:list', async event => {
  assertTrustedSender(event)
  const settings = await readProviderSettings()
  return Promise.all(providerCatalog.map(async provider => ({
    ...provider,
    connected: (await readProviderKey(provider.id)) !== null,
    selectedModel: settings.selectedModels[provider.id] ?? null
  })))
})

ipcMain.handle('providers:connect', async (event, value: unknown) => {
  assertTrustedSender(event)
  if (!value || typeof value !== 'object') throw new Error('Invalid provider connection request.')
  const input = value as { providerId?: unknown; apiKey?: unknown }
  if (!isProviderId(input.providerId)) throw new Error('Choose a supported provider.')
  if (typeof input.apiKey !== 'string' || input.apiKey.trim().length < 10 || input.apiKey.length > 4096) {
    throw new Error('Enter a valid API key.')
  }

  const providerId = input.providerId
  const apiKey = input.apiKey.trim()
  const models = await fetchProviderModels(providerId, apiKey)
  await writeProviderKey(providerId, apiKey)

  const settings = await readProviderSettings()
  const currentSelection = settings.selectedModels[providerId]
  const selectedModel = currentSelection && models.some(model => model.id === currentSelection)
    ? currentSelection
    : models[0]?.id ?? null
  if (selectedModel) settings.selectedModels[providerId] = selectedModel
  await writeProviderSettings(settings)

  return { connected: true, models, selectedModel }
})

ipcMain.handle('providers:list-models', async (event, providerId: unknown) => {
  assertTrustedSender(event)
  if (!isProviderId(providerId)) throw new Error('Choose a supported provider.')
  const apiKey = await readProviderKey(providerId)
  if (!apiKey) throw new Error('Connect this provider with an API key first.')
  return fetchProviderModels(providerId, apiKey)
})

ipcMain.handle('providers:set-model', async (event, value: unknown) => {
  assertTrustedSender(event)
  if (!value || typeof value !== 'object') throw new Error('Invalid model selection.')
  const input = value as { providerId?: unknown; modelId?: unknown }
  if (!isProviderId(input.providerId) || typeof input.modelId !== 'string' || input.modelId.length > 200) {
    throw new Error('Choose a valid provider and model.')
  }
  const apiKey = await readProviderKey(input.providerId)
  if (!apiKey) throw new Error('Connect this provider before choosing a model.')
  const models = await fetchProviderModels(input.providerId, apiKey)
  if (!models.some(model => model.id === input.modelId)) throw new Error('That model is not available for this API key. Refresh the model list.')

  const settings = await readProviderSettings()
  settings.selectedModels[input.providerId] = input.modelId
  await writeProviderSettings(settings)
  return { saved: true, selectedModel: input.modelId }
})

ipcMain.handle('providers:disconnect', async (event, providerId: unknown) => {
  assertTrustedSender(event)
  if (!isProviderId(providerId)) throw new Error('Choose a supported provider.')
  await rm(credentialFile(providerId), { force: true })
  const settings = await readProviderSettings()
  delete settings.selectedModels[providerId]
  await writeProviderSettings(settings)
  return { connected: false }
})

ipcMain.handle('models:list-connected', async event => {
  assertTrustedSender(event)
  const settings = await readProviderSettings()
  const connected = await Promise.all(providerCatalog.map(async provider => {
    try {
      const apiKey = await readProviderKey(provider.id)
      if (!apiKey) return null
      return {
        providerId: provider.id,
        providerName: provider.name,
        selectedModel: settings.selectedModels[provider.id] ?? null,
        models: await fetchProviderModels(provider.id, apiKey)
      }
    } catch (error) {
      return {
        providerId: provider.id,
        providerName: provider.name,
        selectedModel: settings.selectedModels[provider.id] ?? null,
        models: [] as ProviderModel[],
        error: error instanceof Error ? error.message : 'Could not load this provider\'s models.'
      }
    }
  }))
  return connected.filter(provider => provider !== null)
})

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

  await writeFile(credentialFile('gemini'), safeStorage.encryptString(candidate.trim()), { mode: 0o600 })
  return { connected: true }
})

ipcMain.handle('providers:gemini-status', async event => {
  assertTrustedSender(event)
  const key = await readGeminiKey()
  return { connected: key !== null }
})

ipcMain.handle('providers:disconnect-gemini', async event => {
  assertTrustedSender(event)
  await rm(credentialFile('gemini'), { force: true })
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

ipcMain.handle('chat:generate', async (event, value: unknown) => {
  assertTrustedSender(event)
  if (!value || typeof value !== 'object') throw new Error('Invalid chat request.')
  const input = value as { providerId?: unknown; modelId?: unknown; prompt?: unknown }
  if (!isProviderId(input.providerId)) throw new Error('Choose a connected provider.')
  if (typeof input.modelId !== 'string' || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(input.modelId)) throw new Error('Choose a valid model.')
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 20_000) {
    throw new Error('Enter a message up to 20,000 characters.')
  }

  const providerId = input.providerId
  const modelId = input.modelId
  const prompt = input.prompt.trim()
  const apiKey = await readProviderKey(providerId)
  if (!apiKey) throw new Error('This provider is no longer connected. Add its API key on the Providers page.')

  const availableModels = await fetchProviderModels(providerId, apiKey)
  if (!availableModels.some(model => model.id === modelId)) {
    throw new Error('This model is no longer available for the connected API key. Refresh the Models page and choose another model.')
  }

  const timeout = AbortSignal.timeout(60_000)
  let text = ''
  let usage: UsageMetadata | undefined

  if (providerId === 'gemini') {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 1024 } }),
      signal: timeout
    })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Gemini rejected the saved key. Reconnect it on the Providers page.')
      if (response.status === 429) throw new Error('Gemini rate limited this request. Try again shortly.')
      throw new Error(`Gemini request failed (HTTP ${response.status}).`)
    }
    const payload = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      usageMetadata?: UsageMetadata
    }
    text = payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? ''
    usage = payload.usageMetadata
  } else if (providerId === 'anthropic') {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelId, max_tokens: 1024, messages: [{ role: 'user', content: prompt }] }),
      signal: timeout
    })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Anthropic rejected the saved key. Check the key and its API access.')
      if (response.status === 429) throw new Error('Anthropic rate limited this request. Try again shortly.')
      throw new Error(`Anthropic request failed (HTTP ${response.status}).`)
    }
    const payload = await response.json() as {
      content?: Array<{ type?: string; text?: string }>
      usage?: { input_tokens?: number; output_tokens?: number }
    }
    text = payload.content?.filter(part => part.type === 'text').map(part => part.text ?? '').join('') ?? ''
    if (payload.usage) {
      const inputTokens = payload.usage.input_tokens ?? 0
      const outputTokens = payload.usage.output_tokens ?? 0
      usage = { promptTokenCount: inputTokens, candidatesTokenCount: outputTokens, totalTokenCount: inputTokens + outputTokens }
    }
  } else {
    const endpoints: Record<Exclude<ProviderId, 'gemini' | 'anthropic'>, string> = {
      openai: 'https://api.openai.com/v1/chat/completions',
      groq: 'https://api.groq.com/openai/v1/chat/completions',
      xai: 'https://api.x.ai/v1/chat/completions',
      nvidia: 'https://integrate.api.nvidia.com/v1/chat/completions'
    }
    const response = await fetch(endpoints[providerId], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: prompt }] }),
      signal: timeout
    })
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error(`${providerCatalog.find(provider => provider.id === providerId)?.name ?? 'Provider'} rejected the saved key. Reconnect it on the Providers page.`)
      if (response.status === 429) throw new Error('The provider rate limited this request. Try again shortly.')
      throw new Error(`Model request failed (HTTP ${response.status}). Check that the selected model supports chat completions.`)
    }
    const payload = await response.json() as {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
    }
    const content = payload.choices?.[0]?.message?.content
    text = typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.filter(part => part.type === 'text').map(part => part.text ?? '').join('')
        : ''
    if (payload.usage) {
      usage = {
        promptTokenCount: payload.usage.prompt_tokens ?? 0,
        candidatesTokenCount: payload.usage.completion_tokens ?? 0,
        totalTokenCount: payload.usage.total_tokens ?? 0
      }
    }
  }

  if (!text.trim()) throw new Error('The selected model returned an empty response.')
  await recordUsage(usage, providerCatalog.find(provider => provider.id === providerId)?.name ?? providerId, modelId)
  event.sender.send('chat:provider-chunk', text)
  return { text, providerId, modelId }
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
