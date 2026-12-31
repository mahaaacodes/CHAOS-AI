import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { readFile, rm, writeFile } from 'node:fs/promises'

const allowedExternalHosts = new Set(['accounts.google.com', 'supabase.com'])
const geminiCredentialFile = () => join(app.getPath('userData'), 'provider-gemini.enc')

function assertTrustedSender(senderUrl: string): void {
  const parsed = new URL(senderUrl)
  const isDev = process.env.ELECTRON_RENDERER_URL && senderUrl.startsWith(process.env.ELECTRON_RENDERER_URL)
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
  assertTrustedSender(event.senderFrame.url)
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
  assertTrustedSender(event.senderFrame.url)
  const key = await readGeminiKey()
  return { connected: key !== null }
})

ipcMain.handle('providers:disconnect-gemini', async event => {
  assertTrustedSender(event.senderFrame.url)
  await rm(geminiCredentialFile(), { force: true })
  return { connected: false }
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
