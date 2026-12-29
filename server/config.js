import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const defaults = {
  provider: 'gemini',
  memory: true,
  language: 'English',
  voice: 'Leda',
  model: 'auto',
  ollama: '',
  deviceVoice: '',
  publicKey: '',
  assistant: '',
}
const femaleGeminiVoices = new Set(['Aoede', 'Sulafat', 'Achernar', 'Leda', 'Zephyr', 'Kore'])
const windows = process.platform === 'win32'
function protect(value, decrypt = false) {
  if (!windows) throw Error('Use GEMINI_API_KEY to persist a key on this platform.')
  // Never expose key material in a shell command line, log or response.
  const command =
    `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;
  $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd());
  $output=[Security.Cryptography.ProtectedData]::` +
    (decrypt ? 'Unprotect' : 'Protect') +
    '($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Convert]::ToBase64String($output))'
  const result = spawnSync(
    join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command],
    {
      input: Buffer.from(value, decrypt ? 'base64' : 'utf8').toString('base64'),
      windowsHide: true,
      encoding: 'utf8',
      timeout: 6000,
    },
  )
  if (result.status !== 0 || !result.stdout)
    throw Error('Windows key storage is unavailable. Uncheck Remember key and try again.')
  return decrypt ? Buffer.from(result.stdout, 'base64').toString() : result.stdout
}

export class Config {
  constructor(db) {
    this.db = db
    this.prefs = { ...defaults, ...JSON.parse(db.get('prefs') || '{}') }
    if (!femaleGeminiVoices.has(this.prefs.voice)) this.prefs.voice = defaults.voice
    try {
      this.key = db.get('credential') ? protect(db.get('credential'), true) : ''
    } catch {
      this.key = ''
    }
  }
  get geminiKey() {
    return this.key || process.env.GEMINI_API_KEY || ''
  }
  state() {
    return {
      ...this.prefs,
      hasKey: Boolean(this.geminiKey),
      speechProxy: true,
      canPersist: windows,
      savedKey: !!(this.key && this.db.get('credential')),
      environmentKey: !!process.env.GEMINI_API_KEY,
    }
  }
  update(p) {
    const next = { ...this.prefs }
    for (const key of Object.keys(defaults)) {
      if (key in p) {
        const v = p[key]
        if (typeof v !== typeof defaults[key] || (typeof v === 'string' && v.length > 250))
          throw Error('Invalid settings.')
        next[key] = typeof v === 'string' ? v.trim() : v
      }
    }
    if (
      !['gemini', 'ollama', 'vapi'].includes(next.provider) ||
      !['Hinglish', 'Hindi', 'English', 'Urdu', 'Auto'].includes(next.language) ||
      !/^[\w.-]{1,100}$/.test(next.model) ||
      !femaleGeminiVoices.has(next.voice)
    )
      throw Error('Check the provider, voice, language and model.')
    let key = this.key
    if (p.clearKey) key = ''
    if (p.key) {
      if (typeof p.key !== 'string' || !/^[a-zA-Z0-9_.-]{12,250}$/.test(p.key.trim()))
        throw Error('Enter a valid Gemini API key.')
      key = p.key.trim()
    }
    this.db.transaction(() => {
      if (p.key || p.clearKey || ('remember' in p && p.remember !== this.state().savedKey))
        this.db.set('credential', key && p.remember ? protect(key) : '')
      this.db.set('prefs', JSON.stringify(next))
    })
    if (this.key !== key) this.cachedModel = undefined
    this.key = key
    this.prefs = next
    return this.state()
  }
}
