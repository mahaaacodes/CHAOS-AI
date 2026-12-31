import { useEffect, useState, type FormEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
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
  const [usage, setUsage] = useState<{ requests: number; inputTokens: number; outputTokens: number; totalTokens: number; lastRequestAt: string | null } | null>(null)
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
    <div className="provider-security"><LockKeyhole size={15} /><p><strong>Stored on this device.</strong> Usage totals are local to this Windows account. Gemini may omit token counts for some responses; those requests still count toward Requests.</p></div>
    {usage?.lastRequestAt && <p className="usage-last">Last request · {new Date(usage.lastRequestAt).toLocaleString()}</p>}
  </section>
}

function App() {
  const [activePage, setActivePage] = useState('New chat')
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
  const [generating, setGenerating] = useState(false)

  const sendMessage = async () => {
    const question = prompt.trim()
    if (!question || generating) return
    setPrompt('')
    setMessages(current => [...current, { role: 'user', text: question }, { role: 'assistant', text: '' }])
    setGenerating(true)
    try {
      const result = await window.chaos.chat.generateGemini(question, chunk => {
        setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, text: message.text + chunk } : message))
      })
      if (!result.text) setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, text: 'Gemini returned an empty response.' } : message))
    } catch (error) {
      const detail = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : 'Gemini request failed.'
      setMessages(current => current.map((message, index) => index === current.length - 1 ? { ...message, text: detail } : message))
    } finally {
      setGenerating(false)
    }
  }

  const choosePage = (label: string) => {
    setActivePage(label)
    if (label === 'New chat') setPrompt('')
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
        ) : activePage === 'Providers' ? <ProvidersPage /> : activePage === 'Usage Tracker' ? <UsagePage /> : (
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
