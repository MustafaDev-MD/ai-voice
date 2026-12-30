export type Provider = 'gemini' | 'ollama' | 'vapi'
export const providers = { gemini: 'Gemini Live', ollama: 'Ollama', vapi: 'Vapi' }
export const languages = ['Hinglish', 'Hindi', 'English', 'Urdu', 'Auto']
export const voices = [
  ['Aoede', 'Breezy'],
  ['Sulafat', 'Warm'],
  ['Achernar', 'Soft'],
  ['Leda', 'Youthful'],
  ['Zephyr', 'Bright'],
  ['Kore', 'Firm'],
]
export function isFemaleBrowserVoice(voice: Pick<SpeechSynthesisVoice, 'name'>) {
  return /^(?:Microsoft (?:Zira|Jenny|Aria|Ava|Emma|Michelle|Ana|Sara|Sonia|Neerja|Swara|Heera|Uzma|Gul)|Samantha|Victoria|Karen|Tessa|Moira|Veena|Google UK English Female)(?:\s|$)/i.test(
    voice.name,
  )
}
export async function femaleSettings(c: Config) {
  const patch: Partial<Config> = {}
  if (!voices.some(([name]) => name === c.voice)) patch.voice = 'Leda'
  if (
    c.deviceVoice &&
    !isFemaleBrowserVoice({ name: c.deviceVoice }) &&
    !(c.deviceVoice.startsWith('voxa:') && Object.hasOwn(localNames, c.deviceVoice.slice(5))) &&
    !voices.some(([name]) => c.deviceVoice === 'google:' + name)
  )
    patch.deviceVoice = ''
  if (Object.keys(patch).length) return api<Config>('settings', patch)
  return c
}
export type Config = {
  provider: Provider
  voice: string
  language: string
  memory: boolean
  model: string
  ollama: string
  publicKey: string
  assistant: string
  savannahVersion: '1' | '2'
  deviceVoice: string
  localSpeech: boolean
  geminiPlayback: string
  hasKey: boolean
  speechProxy?: boolean
  savedKey: boolean
  environmentKey: boolean
  canPersist: boolean
}
export type Message = { id: number; role: 'user' | 'assistant'; text: string; time: number }
export type Session = { id: string; title: string; provider: Provider; time: number; size: number }
export type Memory = { id: number; text: string; time: number; source: number | null }
export type ModelMemory = { items: Memory[]; profile: { language: string; samples: number } }
export async function api<T = unknown>(
  path: string,
  data?: object,
  method = data ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method,
    headers: { 'X-Voxa': '1', 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Cannot reach the local app.')
  return result
}
export async function speechAvailable() {
  try {
    const res = await fetch('http://127.0.0.1:4318/health', { signal: AbortSignal.timeout(1200) })
    return res.ok && (await res.json()).engine === 'voxa-python'
  } catch {
    return false
  }
}
let speechKey = ''
export function setSpeechKey(value: string) {
  speechKey = value.trim()
}
export function hasSpeechKey() {
  return !!speechKey
}
export async function speechPCM(text: string, speaker: string, signal?: AbortSignal, previewKey?: string) {
  const google = voices.some(([name]) => speaker === 'google:' + name)
  if (google && (previewKey || speechKey)) {
    const { googleSpeech } = await import('./googleSpeech')
    return googleSpeech(text, speaker.slice(7), previewKey || speechKey, signal)
  }
  const res = await fetch(google ? '/api/speech' : 'http://127.0.0.1:4318/speak', {
    method: 'POST',
    headers: { 'X-Voxa': '1', 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ text, speaker }),
  })
  if (!res.ok) throw Error('Speech unavailable')
  const rate = Number(res.headers.get('X-Sample-Rate'))
  const bytes = await res.arrayBuffer()
  if (!bytes.byteLength || !rate) throw Error('Empty speech')
  return { rate, bytes }
}
export const localNames: Record<string, string> = {
  maya: 'Maya',
  kristin: 'Kristin',
  amy: 'Amy',
  heart: 'Heart',
  bella: 'Bella',
  sarah: 'Sarah',
  nicole: 'Nicole',
  sky: 'Sky',
  priyamvada: 'Priyamvada',
}
export function sharedVoice(provider: 'gemini' | 'ollama') {
  return { provider, deviceVoice: 'voxa:maya', geminiPlayback: 'maya', language: 'English' }
}
export function playbackChoice(deviceVoice: string) {
  if (deviceVoice === 'voxa:maya') return localStorage.getItem('voxa:maya-playback') ?? 'maya'
  return localStorage.getItem('voxa:playback') || ''
}
export function localVoice(c: Config): string {
  if (c.provider === 'ollama' && voices.some(([name]) => c.deviceVoice === 'google:' + name))
    return c.deviceVoice
  if (c.localSpeech && c.provider === 'gemini' && Object.hasOwn(localNames, c.geminiPlayback))
    return c.geminiPlayback
  if (!c.localSpeech || c.provider !== 'ollama') return ''
  if (c.deviceVoice.startsWith('voxa:')) return c.deviceVoice.slice(5)
  if (c.deviceVoice || c.language === 'Urdu') return ''
  return ['Hinglish', 'Hindi'].includes(c.language) ? 'priyamvada' : 'amy'
}
export function voiceName(c: Config) {
  return c.provider === 'vapi'
    ? 'Savannah'
    : c.provider === 'gemini'
      ? localNames[localVoice(c)] || c.voice
      : localVoice(c).startsWith('google:')
        ? c.deviceVoice.slice(7)
        : localNames[localVoice(c)] ||
          (isFemaleBrowserVoice({ name: c.deviceVoice }) ? c.deviceVoice : 'Female voice')
}
export function configured(c: Config) {
  if (
    c.provider === 'ollama' &&
    c.deviceVoice.startsWith('google:') &&
    !(hasSpeechKey() || (c.speechProxy && c.hasKey))
  )
    return false
  return c.provider === 'gemini' ? c.hasKey : c.provider === 'vapi' ? Boolean(c.publicKey) : !!c.ollama
}
