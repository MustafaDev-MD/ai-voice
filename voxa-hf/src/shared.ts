import { remote, isDemo } from './access'
import type { Delivery } from './delivery.ts'
import { demoVoices, sharedVoiceNames } from './demo-voices.ts'
import { models } from './brain'
import { browserSpeech, googleSpeech } from './speech'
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
  savedKey: boolean
  environmentKey: boolean
  canPersist: boolean
}
export type Message = { id: number; role: 'user' | 'assistant'; text: string; time: number }
export type Session = { id: string; title: string; provider: Provider; time: number; size: number }
export type Memory = { id: number; text: string; time: number; source: number | null }
export type ModelMemory = { items: Memory[]; profile: { language: string; samples: number } }
export let geminiKey = ''
const defaults = {
  provider: isDemo ? 'ollama' : 'gemini',
  voice: 'Leda',
  language: 'English',
  model: 'gemini-3.1-flash-live-preview',
  ollama: 'gemma3:1b',
  deviceVoice: 'voxa:amy',
  publicKey: '',
  assistant: 'voxa:savannah',
}
const prefKey = 'voxa:device'
let tabPublicKey = ''
export async function api<T = unknown>(
  path: string,
  data?: object,
  method = data ? 'POST' : 'GET',
): Promise<T> {
  const fields = data as { key?: string; clearKey?: boolean; provider?: Provider } | undefined
  if (path === 'models') {
    if (fields?.provider === 'ollama') return (await models()) as T
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
      headers: { 'x-goog-api-key': fields?.key?.trim() || geminiKey },
    })
    if (!response.ok) throw Error('Gemini could not verify your key.')
    const result = await response.json()
    return result.models
      .filter(
        (m: any) =>
          m.supportedGenerationMethods?.includes('bidiGenerateContent') &&
          !/transcribe|translate/.test(m.name),
      )
      .map((m: any) => m.name.slice(7)) as T
  }
  if (path === 'settings') {
    const prefs = { ...defaults, ...JSON.parse(localStorage.getItem(prefKey) || '{}') }
    const memory =
      data && 'memory' in data && typeof data.memory === 'boolean' ? { memory: data.memory } : undefined
    const result = await (await remote('settings', memory)).json()
    for (const [name, value] of Object.entries(data || {})) {
      if (Object.hasOwn(defaults, name) && typeof value === 'string') prefs[name] = value.trim()
    }
    if (isDemo) {
      if (data && 'publicKey' in data) tabPublicKey = prefs.publicKey
      prefs.publicKey = tabPublicKey
    }
    localStorage.setItem(prefKey, JSON.stringify(isDemo ? { ...prefs, publicKey: '' } : prefs))
    if (fields?.clearKey) geminiKey = ''
    if (fields?.key?.trim()) geminiKey = fields.key.trim()
    return {
      ...prefs,
      ...result,
      hasKey: !!geminiKey,
      canPersist: false,
      savedKey: false,
      environmentKey: false,
    } as T
  }
  return (await remote(path, data, method)).json()
}
export async function speechAvailable() {
  return typeof Worker === 'function' && typeof WebAssembly !== 'undefined'
}
// Vite derives the running time and cache key from each shipped public preview.
declare const __DEMO_PREVIEWS__: Record<string, { seconds: number; version: string }>
export function previewDuration(voice: string) {
  return __DEMO_PREVIEWS__[voice]?.seconds ?? 0
}
export function extendedPreview(voice: string) {
  const version = __DEMO_PREVIEWS__[voice]?.version
  return version ? '/samples/' + voice + '.wav?v=' + version : ''
}
export async function speechPCM(
  text: string,
  speaker: string,
  signal?: AbortSignal,
  key = geminiKey,
  plan?: Delivery,
): Promise<{ bytes: ArrayBuffer; rate: number }> {
  if (speaker.startsWith('google:')) return googleSpeech(text, speaker.slice(7), key, signal)
  if (!Object.hasOwn(localNames, speaker)) throw Error('Choose a voice.')
  return browserSpeech(text, speaker, signal, plan)
}
export const localNames: Record<string, string> = {
  ...(isDemo ? Object.fromEntries(Object.entries(demoVoices).map(([id, v]) => [id, v.name])) : {}),
  ...sharedVoiceNames,
}
export function sharedVoice(provider: 'gemini' | 'ollama') {
  return { provider, deviceVoice: 'voxa:maya', geminiPlayback: 'maya', language: 'English' }
}
export function playbackChoice(deviceVoice: string) {
  if (deviceVoice === 'voxa:maya') return localStorage.getItem('voxa:maya-playback') ?? 'maya'
  return localStorage.getItem('voxa:playback') || ''
}
export function localVoice(c: Config): string {
  if (c.localSpeech && c.provider === 'gemini' && Object.hasOwn(localNames, c.geminiPlayback))
    return c.geminiPlayback
  if (!c.localSpeech || c.provider !== 'ollama') return ''
  if (voices.some(([name]) => c.deviceVoice === 'google:' + name)) return c.deviceVoice
  if (c.deviceVoice.startsWith('voxa:')) return c.deviceVoice.slice(5)
  if (c.deviceVoice || c.language === 'Urdu') return ''
  return ['Hinglish', 'Hindi'].includes(c.language) ? 'priyamvada' : 'amy'
}
export function voiceName(c: Config) {
  return c.provider === 'vapi'
    ? 'Savannah'
    : c.provider === 'gemini'
      ? localNames[localVoice(c)] || c.voice
      : c.deviceVoice.startsWith('google:')
        ? c.deviceVoice.slice(7)
        : localNames[localVoice(c)] ||
          (isFemaleBrowserVoice({ name: c.deviceVoice }) ? c.deviceVoice : 'Female voice')
}
export function configured(c: Config) {
  return c.provider === 'gemini' ? c.hasKey : c.provider === 'vapi' ? Boolean(c.publicKey) : !!c.ollama
}
