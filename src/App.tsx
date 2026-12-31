import { useEffect, useState, type FormEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import './conversations.css'
import './models.css'
import {
  Activity, ArrowDown, ArrowRight, Atom, Bot, Check, ChevronDown, CircleHelp,
  Compass, Cpu, FileText, Gauge, KeyRound, LockKeyhole, MessageSquare,
  MoreHorizontal, Search, Settings2, ShieldCheck, Sparkles, SquarePen,
  UserRound, WandSparkles
} from 'lucide-react'

const navigation = [
  { label: 'New chat', icon: SquarePen },
  { label: 'Conversations', icon: MessageSquare },
  { label: 'Models', icon: Cpu },
  { label: 'Providers', icon: Atom },
  { label: 'Usage Tracker', icon: Gauge },
  { label: 'Compare models', icon: Activity }
]

const starters = [
  { icon: Compass, title: 'Explore an idea', prompt: 'Help me explore an idea I have' },
  { icon: FileText, title: 'Write something', prompt: 'Help me draft something' },
  { icon: WandSparkles, title: 'Make a plan', prompt: 'Help me make a plan for' }
]

type GeminiModel = { id: string; name: string; description: string }
type CompareResult = { model: string; text: string; error?: string }
type ProviderModel = { id: string; name: string; description: string }
type ProviderRecord = { id: string; name: string; connected: boolean; selectedModel: string | null }
type ConnectedModels = {
  providerId: string
  providerName: string
  selectedModel: string | null
  models: ProviderModel[]
  error?: string
}

const supportedProviders = [
  { id: 'gemini', name: 'Google Gemini', detail: 'Google AI Studio' },
  { id: 'openai', name: 'OpenAI', detail: 'OpenAI API' },
  { id: 'anthropic', name: 'Anthropic', detail: 'Claude API' },
  { id: 'groq', name: 'Groq', detail: 'GroqCloud API' },
  { id: 'xai', name: 'xAI', detail: 'Grok API' },
  { id: 'nvidia', name: 'NVIDIA', detail: 'NVIDIA NIM API' }
] as const

function useGeminiModels() {
  const [models, setModels] = useState<GeminiModel[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refresh = async () => {
    setLoading(true)
    setError('')
    try { setModels(await window.chaos.models.listGemini()) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load Gemini models.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void refresh() }, [])
  return { models, loading, error, refresh }
}

function ModelsPage() {
  const [groups, setGroups] = useState<ConnectedModels[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = async () => {
    setLoading(true)
    setError('')
    try {
      setGroups(await window.chaos.models.listConnected())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load connected-provider models.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [])

  const totalModels = groups.reduce((total, group) => total + group.models.length, 0)

  return <section className="providers-page models-page">
    <div className="models-page-heading">
      <div>
        <div className="eyebrow">AVAILABLE THROUGH YOUR API KEYS</div>
        <h1>Models</h1>
        <p>Only chat-capable models returned by providers whose API keys you have connected are shown.</p>
      </div>
      <button className="model-refresh" onClick={() => void refresh()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh models'}</button>
    </div>
    {error && <p className="provider-message" role="status">{error}</p>}
    {loading && <p className="models-empty">Loading models from your connected providers…</p>}
    {!loading && !error && groups.length === 0 && <p className="models-empty">No providers connected yet. Add an API key in Providers to see the models available to your account.</p>}
    {!loading && groups.length > 0 && <div className="connected-model-groups">
      <div className="models-summary">{groups.length} connected {groups.length === 1 ? 'provider' : 'providers'} · {totalModels} available {totalModels === 1 ? 'model' : 'models'}</div>
      {groups.map(group => <section className="connected-model-group" key={group.providerId}>
        <div className="connected-model-heading">
          <div><span className="eyebrow">CONNECTED PROVIDER</span><h2>{group.providerName}</h2></div>
          <span className="provider-status is-connected"><i />Connected</span>
        </div>
        {group.error ? <p className="provider-message" role="status">{group.error}</p> : group.models.length === 0
          ? <p className="models-empty">No chat models were returned for this API key.</p>
          : <div className="models-list">{group.models.map(model => <article className="model-card" key={`${group.providerId}:${model.id}`}>
            <div className="model-card-icon"><Cpu size={17} /></div>
            <div className="model-card-copy"><strong>{model.name}</strong><small>{model.id}</small>{model.description && <p>{model.description}</p>}</div>
            {group.selectedModel === model.id ? <span className="model-selected">Selected</span> : <span className="model-capability">Available</span>}
          </article>)}</div>}
      </section>)}
    </div>}
  </section>
}

function ComparePage() {
  const { models, loading, error: modelError, refresh } = useGeminiModels()
  const [firstModel, setFirstModel] = useState('')
  const [secondModel, setSecondModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [results, setResults] = useState<CompareResult[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (models.length < 2) return
    setFirstModel(current => models.some(model => model.id === current) ? current : models[0].id)
    setSecondModel(current => models.some(model => model.id === current) && current !== models[0].id ? current : models[1].id)
  }, [models])
  const compare = async (event: FormEvent) => {
    event.preventDefault()
    if (!prompt.trim() || !firstModel || !secondModel || firstModel === secondModel || busy) return
    setBusy(true); setError(''); setResults([])
    try { setResults(await window.chaos.compare.gemini(prompt.trim(), [firstModel, secondModel])) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not compare these models.') }
    finally { setBusy(false) }
  }
  return <section className="providers-page compare-page">
    <div className="providers-heading"><div className="eyebrow">SIDE-BY-SIDE ANSWERS</div><h1>Compare models</h1><p>Send the same prompt to two models available to your Gemini account.</p></div>
    {loading ? <p className="models-empty">Loading available models…</p> : modelError ? <div><p className="provider-message">{modelError}</p><button className="model-refresh" onClick={() => void refresh()}>Try again</button></div> : models.length < 2 ? <p className="models-empty">At least two available Gemini models are needed to compare. Connect Gemini or refresh the model list.</p> : <>
      <form className="compare-form" onSubmit={event => void compare(event)}>
        <div className="compare-selectors"><label>Model A<select value={firstModel} onChange={event => setFirstModel(event.target.value)}>{models.map(model => <option value={model.id} key={model.id}>{model.name}</option>)}</select></label><label>Model B<select value={secondModel} onChange={event => setSecondModel(event.target.value)}>{models.map(model => <option value={model.id} key={model.id}>{model.name}</option>)}</select></label></div>
        {firstModel === secondModel && <p className="compare-warning">Choose two different models.</p>}
        <textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Enter one prompt to send to both models…" rows={4} />
        <div className="compare-submit-row"><span>Each model request uses your Gemini API account.</span><button type="submit" disabled={busy || !prompt.trim() || firstModel === secondModel}>{busy ? 'Comparing…' : 'Compare answers'}</button></div>
      </form>
      {error && <p className="provider-message" role="status">{error}</p>}
      {busy && <p className="models-empty">Waiting for both model responses…</p>}
      {results.length > 0 && <div className="compare-results">{results.map(result => <article className="compare-result-card" key={result.model}><div className="compare-result-heading"><Cpu size={15} /><strong>{models.find(model => model.id === result.model)?.name ?? result.model}</strong></div>{result.error ? <p className="compare-result-error">{result.error}</p> : <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{result.text}</ReactMarkdown></div>}</article>)}</div>}
    </>}
  </section>
}

function ProvidersPage() {
  const [providers, setProviders] = useState<ProviderRecord[]>([])
  const [providerId, setProviderId] = useState<string>('gemini')
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<ProviderModel[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [modelsLoading, setModelsLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)

  const currentProvider = providers.find(provider => provider.id === providerId)
  const currentOption = supportedProviders.find(provider => provider.id === providerId)
  const connectedCount = providers.filter(provider => provider.connected).length

  useEffect(() => {
    void window.chaos.providers.list()
      .then(setProviders)
      .catch(() => {
        setMessage('Could not read saved provider connections.')
        setMessageIsError(true)
      })
  }, [])

  useEffect(() => {
    if (!currentProvider?.connected) {
      setModels([])
      setSelectedModel('')
      setModelsLoading(false)
      return
    }

    let active = true
    setModelsLoading(true)
    void window.chaos.providers.listModels(providerId)
      .then(available => {
        if (!active) return
        setModels(available)
        const saved = currentProvider.selectedModel
        setSelectedModel(saved && available.some(model => model.id === saved) ? saved : available[0]?.id ?? '')
      })
      .catch(reason => {
        if (!active) return
        setModels([])
        setMessage(reason instanceof Error ? reason.message : 'Could not load models for this provider.')
        setMessageIsError(true)
      })
      .finally(() => { if (active) setModelsLoading(false) })

    return () => { active = false }
  }, [providerId, currentProvider?.connected, currentProvider?.selectedModel])

  const connect = async (event: FormEvent) => {
    event.preventDefault()
    if (!apiKey.trim()) return
    setBusy(true)
    setMessage('')
    setMessageIsError(false)
    try {
      const result = await window.chaos.providers.connect(providerId, apiKey.trim())
      setApiKey('')
      setModels(result.models)
      setSelectedModel(result.selectedModel ?? result.models[0]?.id ?? '')
      setProviders(current => current.map(provider => provider.id === providerId
        ? { ...provider, connected: true, selectedModel: result.selectedModel }
        : provider))
      const name = currentOption?.name ?? 'Provider'
      setMessage(`${name} connected. Your API key is encrypted and saved on this device.`)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not connect this provider.')
      setMessageIsError(true)
    } finally {
      setBusy(false)
    }
  }

  const saveModel = async () => {
    if (!selectedModel || busy) return
    setBusy(true)
    setMessage('')
    setMessageIsError(false)
    try {
      await window.chaos.providers.setModel(providerId, selectedModel)
      setProviders(current => current.map(provider => provider.id === providerId
        ? { ...provider, selectedModel }
        : provider))
      setMessage('Preferred model saved for this provider.')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not save this model selection.')
      setMessageIsError(true)
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    setMessage('')
    setMessageIsError(false)
    try {
      await window.chaos.providers.disconnect(providerId)
      setProviders(current => current.map(provider => provider.id === providerId
        ? { ...provider, connected: false, selectedModel: null }
        : provider))
      setModels([])
      setSelectedModel('')
      setApiKey('')
      setMessage(`${currentOption?.name ?? 'Provider'} disconnected. Its saved API key was removed from this device.`)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not disconnect this provider.')
      setMessageIsError(true)
    } finally {
      setBusy(false)
    }
  }

  return <section className="providers-page">
    <div className="providers-heading">
      <div className="eyebrow">YOUR ACCOUNTS, YOUR KEYS</div>
      <h1>Providers</h1>
      <p>Connect your own provider accounts, discover the models available to each API key, and save a preferred model.</p>
    </div>

    <div className="provider-overview">
      <span className="provider-overview-count">{connectedCount}</span>
      <span>{connectedCount === 1 ? 'provider connected' : 'providers connected'}</span>
      <span className="provider-overview-separator">·</span>
      <span>Keys stay encrypted on this device</span>
    </div>

    <div className="provider-choice-grid">
      {supportedProviders.map(option => {
        const record = providers.find(provider => provider.id === option.id)
        return <button
          type="button"
          key={option.id}
          className={`provider-choice ${providerId === option.id ? 'is-selected' : ''}`}
          onClick={() => { setProviderId(option.id); setApiKey(''); setMessage(''); setMessageIsError(false) }}
        >
          <span className="provider-choice-mark">{option.name.slice(0, 1)}</span>
          <span className="provider-choice-copy"><strong>{option.name}</strong><small>{option.detail}</small></span>
          <span className={`provider-choice-state ${record?.connected ? 'connected' : ''}`}>{record?.connected ? 'Connected' : 'Add key'}</span>
        </button>
      })}
    </div>

    <article className="provider-panel provider-config-panel">
      <div className="provider-title-row">
        <div className="provider-logo"><KeyRound size={19} /></div>
        <div className="provider-title"><h2>{currentOption?.name ?? 'Provider'}</h2><span>{currentOption?.detail ?? 'API connection'}</span></div>
        <span className={`provider-status ${currentProvider?.connected ? 'is-connected' : ''}`}><i />{currentProvider?.connected ? 'Connected' : 'Not connected'}</span>
      </div>

      <form className="provider-form" onSubmit={event => void connect(event)}>
        <label htmlFor="provider-api-key">{currentProvider?.connected ? 'Replace API key' : 'API key'}</label>
        <div className="key-input-wrap">
          <KeyRound size={15} />
          <input id="provider-api-key" type="password" autoComplete="off" spellCheck={false}
            placeholder={currentProvider?.connected ? 'Paste a new key to replace the saved key' : 'Paste your provider API key'}
            value={apiKey} onChange={event => setApiKey(event.target.value)} />
          <button type="submit" disabled={busy || !apiKey.trim()}>{busy ? 'Checking…' : currentProvider?.connected ? 'Update key' : 'Connect & load models'}</button>
        </div>
        <p className="key-help">
          {currentProvider?.connected
            ? 'Your existing key remains saved unless you successfully replace it or disconnect this provider.'
            : 'The key is validated against the provider model catalogue, then encrypted and saved locally. It is never returned to the renderer.'}
        </p>
      </form>

      {currentProvider?.connected && <div className="provider-model-settings">
        <div className="provider-model-heading"><div><strong>Preferred model</strong><small>Choose a model returned for this API key.</small></div></div>
        {modelsLoading ? <p className="models-empty">Loading models for this account…</p> : models.length > 0 ? <>
          <div className="provider-model-select-row">
            <select aria-label="Preferred model" value={selectedModel} onChange={event => setSelectedModel(event.target.value)}>
              {models.map(model => <option value={model.id} key={model.id}>{model.name} · {model.id}</option>)}
            </select>
            <button className="save-model-button" type="button" disabled={busy || !selectedModel || selectedModel === currentProvider.selectedModel} onClick={() => void saveModel()}>{busy ? 'Saving…' : 'Save model'}</button>
          </div>
          <p className="key-help">{models.length} model{models.length === 1 ? '' : 's'} available through this API key.</p>
        </> : <p className="models-empty">No models are available. Check the key's model access or refresh the connection.</p>}
        <button className="disconnect-button" type="button" disabled={busy} onClick={() => void disconnect()}>{busy ? 'Working…' : 'Disconnect provider'}</button>
      </div>}

      {message && <p className={`provider-message ${messageIsError ? 'is-error' : ''}`} role="status">{message}</p>}
    </article>

    <div className="provider-security"><LockKeyhole size={15} /><p><strong>Local key protection.</strong> Every provider key is encrypted with Electron safeStorage for this Windows account. Keys are decrypted only in the Electron main process when communicating directly with the provider. Cloud sync and account recovery are not enabled yet.</p></div>
    <p className="provider-roadmap-note">After connecting a provider, use the model selector in the chat composer to switch between its available models.</p>
  </section>
}

function UsagePage() {
  const [usage, setUsage] = useState<{
    requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null
    providers: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null; models: Record<string, { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null }> }>
  } | null>(null)
  useEffect(() => {
    void window.chaos.usage.getSummary().then(setUsage)
  }, [])
  const stats = [
    { label: 'Requests', value: usage?.requests ?? '—' },
    { label: 'Input tokens', value: usage?.inputTokens.toLocaleString() ?? '—' },
    { label: 'Output tokens', value: usage?.outputTokens.toLocaleString() ?? '—' },
    { label: 'Total tokens', value: usage?.totalTokens.toLocaleString() ?? '—' }
  ]
  return <section className="providers-page usage-page">
    <div className="providers-heading"><div className="eyebrow">YOUR LOCAL ACTIVITY</div><h1>Usage Tracker</h1><p>Track requests and token usage reported by your connected providers.</p></div>
    <div className="usage-grid">{stats.map(stat => <article className="usage-card" key={stat.label}><span>{stat.label}</span><strong>{stat.value}</strong></article>)}</div>
    <div className="usage-section-heading"><h2>By provider</h2><span>Usage is kept separate for each AI tool</span></div>
    <div className="usage-provider-list">
      {Object.entries(usage?.providers ?? {}).map(([provider, totals]) => <article className="usage-provider-card" key={provider}>
        <div className="usage-provider-heading"><div><span className="eyebrow">PROVIDER</span><h3>{provider}</h3></div><strong>{totals.requests.toLocaleString()} requests</strong></div>
        <div className="usage-provider-metrics"><span>Input<strong>{totals.inputTokens.toLocaleString()}</strong></span><span>Output<strong>{totals.outputTokens.toLocaleString()}</strong></span><span>Total<strong>{totals.totalTokens.toLocaleString()}</strong></span></div>
        <div className="usage-model-list"><span className="usage-model-label">Models</span>{Object.entries(totals.models).map(([model, modelTotals]) => <div className="usage-model-row" key={model}><span>{model}</span><span>{modelTotals.requests.toLocaleString()} requests · {modelTotals.totalTokens.toLocaleString()} tokens</span></div>)}</div>
      </article>)}
      {Object.keys(usage?.providers ?? {}).length === 0 && <p className="usage-empty">Per-tool totals will appear after you make requests.</p>}
    </div>
    <div className="provider-security"><LockKeyhole size={15} /><p><strong>Stored on this device.</strong> Usage totals are local to this Windows account. Gemini may omit token counts for some responses; those requests still count toward Requests.</p></div>
    {usage?.lastRequestAt && <p className="usage-last">Last request · {new Date(usage.lastRequestAt).toLocaleString()}</p>}
  </section>
}

function ConversationsPage({ onOpen }: { onOpen: (conversation: { id: string; title: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }) => void }) {
  const [items, setItems] = useState<Array<{ id: string; title: string; updatedAt: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }>>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    void window.chaos.conversations.list().then(setItems).catch(() => setError('Could not load saved conversations.'))
  }, [])
  const remove = async (id: string) => {
    try {
      await window.chaos.conversations.delete(id)
      setItems(current => current.filter(item => item.id !== id))
    } catch {
      setError('Could not delete that conversation.')
    }
  }
  const filtered = items.filter(item => item.title.toLowerCase().includes(search.toLowerCase()))
  return <section className="providers-page conversations-page">
    <div className="providers-heading"><div className="eyebrow">YOUR LOCAL HISTORY</div><h1>Conversations</h1><p>Saved chats are encrypted on this device and stay available when you reopen CHAOS AI.</p></div>
    <div className="conversation-search"><Search size={15} /><input aria-label="Search conversations" placeholder="Search conversations..." value={search} onChange={event => setSearch(event.target.value)} /></div>
    <div className="conversation-list">{filtered.map(item => <article className="conversation-row" key={item.id}><button className="conversation-open" onClick={() => onOpen(item)}><MessageSquare size={16} /><span><strong>{item.title}</strong><small>{new Date(item.updatedAt).toLocaleString()} · {item.messages.length} messages</small></span></button><button className="conversation-delete" aria-label={`Delete ${item.title}`} onClick={() => void remove(item.id)}>Delete</button></article>)}{filtered.length === 0 && !error && <p className="conversation-empty">{items.length ? 'No conversations match that search.' : 'Your saved conversations will appear here.'}</p>}</div>
    {error && <p className="provider-message" role="status">{error}</p>}
  </section>
}

function App() {
  const [activePage, setActivePage] = useState('New chat')
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
  const [generating, setGenerating] = useState(false)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [conversationTitle, setConversationTitle] = useState('')
  const [connectedModelGroups, setConnectedModelGroups] = useState<ConnectedModels[]>([])
  const [chatModelsLoading, setChatModelsLoading] = useState(true)
  const [selectedChatModelKey, setSelectedChatModelKey] = useState('')
  const [chatModelError, setChatModelError] = useState('')

  // The home composer lists one saved/preferred model per connected provider.
  // Users can change each provider's preferred model on the Providers page.
  const chatModelChoices = connectedModelGroups.flatMap(group => {
    const preferred = group.models.find(model => model.id === group.selectedModel)
    return preferred ? [{
      key: `${group.providerId}::${preferred.id}`,
      providerId: group.providerId,
      providerName: group.providerName,
      modelId: preferred.id,
      modelName: preferred.name
    }] : []
  })
  const selectedChatModel = chatModelChoices.find(choice => choice.key === selectedChatModelKey)

  const refreshConnectedModels = async () => {
    setChatModelsLoading(true)
    setChatModelError('')
    try {
      const groups = await window.chaos.models.listConnected()
      setConnectedModelGroups(groups)
      const choices = groups.flatMap(group => group.selectedModel && group.models.some(model => model.id === group.selectedModel)
        ? [{
            key: `${group.providerId}::${group.selectedModel}`,
            providerId: group.providerId,
            modelId: group.selectedModel
          }]
        : [])
      const activeProviderId = localStorage.getItem('chaos.activeProviderId')
      const preferredChoice = choices.find(choice =>
        choice.providerId === activeProviderId &&
        groups.find(group => group.providerId === choice.providerId)?.selectedModel === choice.modelId
      ) ?? choices.find(choice =>
        groups.find(group => group.providerId === choice.providerId)?.selectedModel === choice.modelId
      )
      const nextChoice = preferredChoice ?? choices[0]
      const nextKey = nextChoice?.key ?? ''
      setSelectedChatModelKey(nextKey)
      if (nextChoice) localStorage.setItem('chaos.activeProviderId', nextChoice.providerId)
      else localStorage.removeItem('chaos.activeProviderId')
    } catch (reason) {
      setChatModelError(reason instanceof Error ? reason.message : 'Could not load connected models.')
    } finally {
      setChatModelsLoading(false)
    }
  }

  useEffect(() => { void refreshConnectedModels() }, [])

  const chooseChatModel = (key: string) => {
    setSelectedChatModelKey(key)
    setChatModelError('')
    if (!key) {
      localStorage.removeItem('chaos.activeProviderId')
      return
    }
    const choice = chatModelChoices.find(item => item.key === key)
    if (choice) {
      localStorage.setItem('chaos.activeProviderId', choice.providerId)
      void window.chaos.providers.setModel(choice.providerId, choice.modelId).catch(reason => {
        setChatModelError(reason instanceof Error ? reason.message : 'Could not save this model preference.')
      })
    }
  }

  const sendMessage = async () => {
    const question = prompt.trim()
    if (!question || generating) return
    if (!selectedChatModel) {
      setChatModelError('Connect a provider and choose an available model before sending a message.')
      setActivePage('Providers')
      return
    }
    setPrompt('')
    const id = conversationId ?? crypto.randomUUID()
    const title = conversationTitle || question.slice(0, 72)
    const pendingMessages = [...messages, { role: 'user' as const, text: question }, { role: 'assistant' as const, text: '' }]
    setConversationId(id)
    setConversationTitle(title)
    setMessages(pendingMessages)
    setGenerating(true)
    try {
      const result = await window.chaos.chat.generate(selectedChatModel.providerId, selectedChatModel.modelId, question, chunk => {
        setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, text: message.text + chunk } : message))
      })
      const answer = result.text || `${selectedChatModel.modelName} returned an empty response.`
      const completed = [...pendingMessages.slice(0, -1), { role: 'assistant' as const, text: answer }]
      setMessages(completed)
      await window.chaos.conversations.save({ id, title, updatedAt: new Date().toISOString(), messages: completed })
    } catch (error) {
      const detail = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'Model request failed.'
      const failed = [...pendingMessages.slice(0, -1), { role: 'assistant' as const, text: detail }]
      setMessages(failed)
      try { await window.chaos.conversations.save({ id, title, updatedAt: new Date().toISOString(), messages: failed }) } catch { /* Keep the generation error visible if local saving fails. */ }
    } finally {
      setGenerating(false)
    }
  }

  const choosePage = (label: string) => {
    setActivePage(label)
    if (label === 'New chat') {
      setPrompt('')
      void refreshConnectedModels()
      if (conversationId) {
        setConversationId(null)
        setConversationTitle('')
        setMessages([])
      }
    }
  }

  const openConversation = (conversation: { id: string; title: string; messages: Array<{ role: 'user' | 'assistant'; text: string }> }) => {
    setConversationId(conversation.id)
    setConversationTitle(conversation.title)
    setMessages(conversation.messages)
    setPrompt('')
    setActivePage('New chat')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark"><Atom size={19} strokeWidth={1.8} /></div>
          <span className="brand-name">CHAOS<span>AI</span></span>
          <button className="icon-button sidebar-more" aria-label="More options"><MoreHorizontal size={18} /></button>
        </div>

        <button className="workspace-switcher">
          <span className="workspace-avatar">M</span>
          <span className="workspace-copy"><strong>My workspace</strong><small>Personal</small></span>
          <ChevronDown size={15} />
        </button>

        <div className="side-section-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Workspace">
          {navigation.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activePage === label ? 'selected' : ''}`} onClick={() => choosePage(label)}>
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
              {label === 'New chat' && <span className="shortcut">⌘ K</span>}
            </button>
          ))}
        </nav>

        <div className="side-divider" />
        <div className="history-heading"><span className="side-section-label">RECENT</span><button className="icon-button" aria-label="Search conversations"><Search size={15} /></button></div>
        <div className="history-empty"><MessageSquare size={16} /><span>Your conversations<br />will show up here.</span></div>

        <div className="sidebar-spacer" />
        <div className="vault-card">
          <div className="vault-card-icon"><LockKeyhole size={15} /></div>
          <div><strong>Your keys stay yours</strong><p>Provider keys are designed to be encrypted on your device.</p></div>
          <ShieldCheck className="vault-check" size={15} />
        </div>
        <button className="nav-item bottom-link" onClick={() => choosePage('Settings')}><Settings2 size={17} /><span>Settings</span></button>
        <button className="profile-row" onClick={() => choosePage('Account')}>
          <span className="profile-avatar"><UserRound size={16} /></span>
          <span className="profile-copy"><strong>Local workspace</strong><small>Not signed in</small></span>
          <MoreHorizontal size={17} />
        </button>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <span className="privacy-pill"><span className="status-dot" />Private workspace</span>
            <button className="help-button"><CircleHelp size={16} /> Help</button>
          </div>
        </header>

        {activePage === 'New chat' ? (
          <section className="chat-home">
            <div className="welcome-wrap">
              <div className="welcome-kicker"><span className="kicker-line" /> YOUR AI WORKSPACE <span className="kicker-line" /></div>
              <div className="hero-mark"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><Atom size={34} strokeWidth={1.2} /></div>
              <h1>One workspace.<br /><span>Every possibility.</span></h1>
              <p className="welcome-copy">Bring your favorite models together. Your accounts,<br className="desktop-break" /> your conversations, all in one place.</p>

              <div className="setup-note"><div className="setup-note-icon"><Sparkles size={16} /></div><div><strong>{chatModelChoices.length ? 'Your models are ready' : 'Your workspace is ready for setup'}</strong><p>{chatModelChoices.length ? 'Choose a connected provider\'s saved model below. Change each provider\'s preferred model on the Providers page.' : 'Connect a provider to load models and start a conversation with your own API key.'}</p></div><ArrowRight size={16} className="setup-arrow" /></div>

              <div className="starter-grid">
                {starters.map(({ icon: Icon, title, prompt: starterPrompt }) => (
                  <button key={title} className="starter-card" onClick={() => setPrompt(starterPrompt)}>
                    <span className="starter-icon"><Icon size={16} /></span><span>{title}</span><ArrowRight size={14} className="starter-arrow" />
                  </button>
                ))}
              </div>

              {messages.length > 0 && <div className="chat-messages" aria-live="polite">{messages.map((message, index) => <div key={index} className={`chat-message ${message.role}`}><span className="message-role">{message.role === 'user' ? 'YOU' : (selectedChatModel?.providerName ?? 'ASSISTANT').toUpperCase()}</span>{message.role === 'assistant' && message.text ? <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{message.text}</ReactMarkdown></div> : <p>{message.text || (generating && index === messages.length - 1 ? 'Thinking…' : '')}</p>}</div>)}</div>}

              <div className="composer-wrap">
                <div className="composer">
                  <textarea value={prompt} onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }} placeholder={selectedChatModel ? `Message ${selectedChatModel.modelName}...` : 'Connect a provider and choose a preferred model...'} rows={2} aria-label="Message" />
                  <div className="composer-footer">
                    <label className="model-picker" aria-label="Choose provider and model">
                      <span className="model-dot gemini-dot" />
                      <select value={selectedChatModelKey} disabled={chatModelsLoading || generating || chatModelChoices.length === 0} onChange={event => chooseChatModel(event.target.value)} aria-label="Choose provider and model">
                        {chatModelChoices.length === 0
                          ? <option value="">{chatModelsLoading ? 'Loading connected models…' : 'Connect a provider'}
                            </option>
                          : connectedModelGroups.map(group => {
                              const preferred = chatModelChoices.find(choice => choice.providerId === group.providerId)
                              return preferred ? <optgroup key={group.providerId} label={group.providerName}>
                                <option value={preferred.key}>{preferred.modelName}</option>
                              </optgroup> : null
                            })}
                      </select>
                      {chatModelsLoading && <span className="model-picker-loading">Loading…</span>}
                    </label>
                    <div className="composer-right"><span className="enter-hint">Enter to send</span><button className="send-button" aria-label="Send message" disabled={!prompt.trim() || !selectedChatModel || generating} onClick={() => void sendMessage()}><ArrowDown size={16} /></button></div>
                  </div>
                  {chatModelError && <p className="chat-model-error" role="status">{chatModelError}</p>}
                </div>
                <p className="composer-caption"><LockKeyhole size={12} /> Requests are sent directly to the selected provider using your saved API key.</p>
              </div>
            </div>
          </section>
        ) : activePage === 'Providers' ? <ProvidersPage /> : activePage === 'Models' ? <ModelsPage /> : activePage === 'Compare models' ? <ComparePage /> : activePage === 'Usage Tracker' ? <UsagePage /> : activePage === 'Conversations' ? <ConversationsPage onOpen={openConversation} /> : (
          <section className="placeholder-page">
            <div className="placeholder-icon"><Bot size={23} /></div>
            <div className="eyebrow">CHAOS AI WORKSPACE</div>
            <h1>{activePage}</h1>
            <p>This area will be available as the workspace foundation is built out.</p>
            <button className="back-home" onClick={() => choosePage('New chat')}><ArrowRight size={15} /> Back to new chat</button>
          </section>
        )}
        <div className="build-stamp"><span>FOUNDATION</span><span className="stamp-dot">·</span><span>EARLY ACCESS</span><span className="stamp-icon"><Check size={11} /></span></div>
      </main>
    </div>
  )
}

export default App
