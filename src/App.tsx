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
  const { models, loading, error, refresh } = useGeminiModels()
  return <section className="providers-page models-page">
    <div className="models-page-heading"><div><div className="eyebrow">AVAILABLE THROUGH YOUR ACCOUNT</div><h1>Models</h1><p>Live model list from your connected Gemini API key.</p></div><button className="model-refresh" onClick={() => void refresh()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh models'}</button></div>
    {error && <p className="provider-message" role="status">{error}</p>}
    {loading && <p className="models-empty">Loading models from Google…</p>}
    {!loading && !error && models.length === 0 && <p className="models-empty">No Gemini models with text generation are available for this key.</p>}
    <div className="models-list">{models.map(model => <article className="model-card" key={model.id}><div className="model-card-icon"><Cpu size={17} /></div><div className="model-card-copy"><strong>{model.name}</strong><small>{model.id}</small>{model.description && <p>{model.description}</p>}</div><span className="model-capability">Generate content</span></article>)}</div>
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
  const [connected, setConnected] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    void window.chaos.providers.getGeminiStatus().then(result => setConnected(result.connected)).catch(() => setMessage('Could not read provider status.'))
  }, [])

  const connect = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      await window.chaos.providers.connectGemini(apiKey)
      setConnected(true)
      setApiKey('')
      setMessage('Gemini connected. Your key was encrypted for this Windows account.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not connect Gemini.')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      await window.chaos.providers.disconnectGemini()
      setConnected(false)
      setMessage('Gemini disconnected and its local encrypted key was removed.')
    } catch {
      setMessage('Could not remove the saved Gemini key.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="providers-page">
    <div className="providers-heading"><div className="eyebrow">YOUR ACCOUNTS, YOUR KEYS</div><h1>Providers</h1><p>Connect a provider with your own API key. Requests go directly from this app to the provider.</p></div>
    <article className="provider-panel">
      <div className="provider-title-row"><div className="provider-logo"><Sparkles size={20} /></div><div className="provider-title"><h2>Google Gemini</h2><span>Gemini API · Google AI Studio</span></div><span className={`provider-status ${connected ? 'is-connected' : ''}`}><i />{connected ? 'Connected' : 'Not connected'}</span></div>
      {connected ? <div className="connected-state"><div className="connected-note"><ShieldCheck size={17} /><span>API key encrypted on this device with Windows secure storage.</span></div><button className="disconnect-button" disabled={busy} onClick={() => void disconnect()}>{busy ? 'Disconnecting…' : 'Disconnect provider'}</button></div> : <form className="provider-form" onSubmit={event => void connect(event)}><label htmlFor="gemini-key">Gemini API key</label><div className="key-input-wrap"><KeyRound size={15} /><input id="gemini-key" type="password" autoComplete="off" spellCheck={false} placeholder="Paste your API key" value={apiKey} onChange={event => setApiKey(event.target.value)} /><button type="submit" disabled={busy || !apiKey.trim()}>{busy ? 'Checking…' : 'Connect Gemini'}</button></div><p className="key-help">Create or manage a key in Google AI Studio. The key isn’t sent to CHAOS AI’s cloud.</p></form>}
      {message && <p className="provider-message" role="status">{message}</p>}
    </article>
    <div className="provider-security"><LockKeyhole size={15} /><p><strong>Local protection is active.</strong> The key is encrypted by Windows for this device. Cloud sync and recovery are not enabled yet.</p></div>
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
    <div className="providers-heading"><div className="eyebrow">YOUR LOCAL ACTIVITY</div><h1>Usage Tracker</h1><p>Track Gemini requests and token usage reported by the provider.</p></div>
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

  const sendMessage = async () => {
    const question = prompt.trim()
    if (!question || generating) return
    setPrompt('')
    const id = conversationId ?? crypto.randomUUID()
    const title = conversationTitle || question.slice(0, 72)
    const pendingMessages = [...messages, { role: 'user' as const, text: question }, { role: 'assistant' as const, text: '' }]
    setConversationId(id)
    setConversationTitle(title)
    setMessages(pendingMessages)
    setGenerating(true)
    try {
      const result = await window.chaos.chat.generateGemini(question, chunk => {
        setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, text: message.text + chunk } : message))
      })
      const answer = result.text || 'Gemini returned an empty response.'
      const completed = [...pendingMessages.slice(0, -1), { role: 'assistant' as const, text: answer }]
      setMessages(completed)
      await window.chaos.conversations.save({ id, title, updatedAt: new Date().toISOString(), messages: completed })
    } catch (error) {
      const detail = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'Gemini request failed.'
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

              <div className="setup-note"><div className="setup-note-icon"><Sparkles size={16} /></div><div><strong>Your workspace is ready for setup</strong><p>Connect a provider to start a conversation with your own API key.</p></div><ArrowRight size={16} className="setup-arrow" /></div>

              <div className="starter-grid">
                {starters.map(({ icon: Icon, title, prompt: starterPrompt }) => (
                  <button key={title} className="starter-card" onClick={() => setPrompt(starterPrompt)}>
                    <span className="starter-icon"><Icon size={16} /></span><span>{title}</span><ArrowRight size={14} className="starter-arrow" />
                  </button>
                ))}
              </div>

              {messages.length > 0 && <div className="chat-messages" aria-live="polite">{messages.map((message, index) => <div key={index} className={`chat-message ${message.role}`}><span className="message-role">{message.role === 'user' ? 'YOU' : 'GEMINI'}</span>{message.role === 'assistant' && message.text ? <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{message.text}</ReactMarkdown></div> : <p>{message.text || (generating && index === messages.length - 1 ? 'Thinking…' : '')}</p>}</div>)}</div>}

              <div className="composer-wrap">
                <div className="composer">
                  <textarea value={prompt} onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }} placeholder="Ask Gemini anything..." rows={2} aria-label="Message" />
                  <div className="composer-footer"><div className="model-picker"><span className="model-dot gemini-dot" /><span>Gemini 3.5 Flash-Lite</span></div><div className="composer-right"><span className="enter-hint">Enter to send</span><button className="send-button" aria-label="Send message" disabled={!prompt.trim() || generating} onClick={() => void sendMessage()}><ArrowDown size={16} /></button></div></div>
                </div>
                <p className="composer-caption"><LockKeyhole size={12} /> Your prompts go directly to the provider you choose.</p>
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
