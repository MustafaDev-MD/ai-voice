import { useEffect, useState, useRef, type ReactNode } from 'react'
import { builtInAssistant, savannahSample } from './savannah'
import {
  AudioLines,
  ChevronDown,
  Check,
  X,
  ExternalLink,
  RefreshCw,
  KeyRound,
  AudioWaveform,
  Eye,
  EyeOff,
  ShieldCheck,
  Volume2,
  Square,
} from 'lucide-react'
import {
  api,
  providers,
  voices,
  voiceName,
  localNames,
  localVoice,
  isFemaleBrowserVoice,
  speechPCM,
  hasSpeechKey,
  setSpeechKey,
  languages,
  type Config,
  type Provider,
} from './shared'

export function ProviderIcon({ provider }: { provider: Provider }) {
  if (provider === 'gemini')
    return (
      <svg className="provider-icon" viewBox="0 0 24 24" aria-hidden>
        <defs>
          <linearGradient id="star" x1=".2" x2=".8" y2="1">
            <stop stopColor="#ec76a2" />
            <stop offset=".4" stopColor="#8866ff" />
            <stop offset=".72" stopColor="#437aff" />
            <stop offset="1" stopColor="#50befa" />
          </linearGradient>
        </defs>
        <path fill="url(#star)" d="M12 0Q13.7 10.4 24 12Q13.7 13.6 12 24Q10.3 13.6 0 12Q10.3 10.4 12 0Z" />
      </svg>
    )
  if (provider === 'vapi') return <AudioWaveform size={19} color="#009c88" />
  return (
    <svg
      viewBox="0 0 24 24"
      className="provider-icon"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.8"
    >
      <path d="M5 12C3 8 3 1 5 2s3 5 3 6q4-2 8 0c0-1 1-5 3-6s2 6 0 10c5 13-19 13-14 0Z" />
      <path d="M8 13h.1m7.7 0h.1M9 19q-1-5 3-4 4-1 3 4" />
    </svg>
  )
}
export function ProviderLabel({ cfg }: { cfg: Config }) {
  return (
    <>
      <ProviderIcon provider={cfg.provider} />
      {providers[cfg.provider]}
      <span className="sep" />
      <AudioLines className="purple" size={17} />
      <span className="truncate">{voiceName(cfg)}</span>
      <ChevronDown size={15} />
    </>
  )
}
export function Dialog({
  children,
  close,
  title,
}: {
  children: ReactNode
  close: () => void
  title: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="line">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Switch({ active, toggle, label }: { active: boolean; toggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={active}
      className={'switch ' + (active ? 'on' : '')}
      onClick={toggle}
    >
      <span />
    </button>
  )
}
function Preview({ voice, apiKey }: { voice: string; apiKey?: string }) {
  const playing = useRef<AudioContext | null>(null)
  const [status, setStatus] = useState('Play sample')
  function stop() {
    void playing.current?.close()
    playing.current = null
    setStatus('Play sample')
  }
  useEffect(
    () => () => {
      void playing.current?.close()
      playing.current = null
    },
    [],
  )
  async function preview() {
    if (playing.current) return stop()
    setStatus('Stop sample')
    const ctx = (playing.current = new AudioContext())
    try {
      await ctx.resume()
      const { bytes, rate } = await speechPCM(
        voice === 'priyamvada'
          ? 'नमस्ते, मैं वॉक्सा हूँ। आज आपका दिन कैसा रहा?'
          : "Hey there! I'm Voxa. How's your day going?",
        voice,
        undefined,
        apiKey || undefined,
      )
      if (ctx !== playing.current) return
      const pcm = new Int16Array(bytes)
      const audio = ctx.createBuffer(1, pcm.length, rate)
      audio.getChannelData(0).set(Float32Array.from(pcm, (v) => v / 32768))
      const source = ctx.createBufferSource()
      source.buffer = audio
      source.connect(ctx.destination)
      source.onended = () => {
        if (playing.current === ctx) stop()
      }
      source.start()
    } catch {
      if (playing.current === ctx) {
        stop()
        setStatus('Try sample again')
      }
    }
  }
  return (
    <button type="button" className="link" onClick={preview}>
      {playing.current ? <Square size={14} /> : <Volume2 size={16} />}
      {status}
    </button>
  )
}
export function Settings({
  cfg,
  close,
  save,
  first,
}: {
  cfg: Config
  close: () => void
  save: (p: object) => Promise<void>
  first: boolean
}) {
  const [p, set] = useState({
    ...cfg,
    assistant: cfg.assistant === builtInAssistant ? '' : cfg.assistant,
    key: '',
    remember: cfg.savedKey,
    clearKey: false,
  })
  const [show, setShow] = useState(false)
  const [temporary, setTemporary] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [tested, test] = useState(false)
  const [localVoices, setLocalVoices] = useState<SpeechSynthesisVoice[]>([])
  const seq = useRef(0)
  const ollama = p.provider === 'ollama',
    gemini = p.provider === 'gemini'
  const change = (patch: Partial<typeof p>) => {
    set((prev) => ({ ...prev, ...patch }))
    setError('')
  }
  async function check(provider: Provider = p.provider) {
    setLoading(true)
    test(false)
    setError('')
    const n = ++seq.current
    try {
      const names = await api<string[]>('models', { provider, key: provider === 'gemini' ? p.key : '' })
      if (seq.current !== n) return
      setModels(names)
      if (provider === 'ollama' && !names.includes(p.ollama)) change({ ollama: names[0] || '' })
      if (!names.length)
        setError(
          provider === 'ollama'
            ? 'No local models found. Run ollama pull qwen3:4b first.'
            : 'No compatible Live models were listed for this key.',
        )
      else test(true)
    } catch (e) {
      if (seq.current === n) setError((e as Error).message)
    } finally {
      if (seq.current === n) setLoading(false)
    }
  }
  useEffect(() => {
    function refresh() {
      setLocalVoices(window.speechSynthesis?.getVoices().filter(isFemaleBrowserVoice) || [])
    }
    refresh()
    window.speechSynthesis?.addEventListener('voiceschanged', refresh)
    if (p.provider === 'ollama') void check('ollama')
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', refresh)
      seq.current++
    }
  }, [p.provider])
  async function apply() {
    try {
      setSaving(true)
      const {
        provider,
        language,
        memory,
        key,
        remember,
        clearKey,
        model,
        voice,
        geminiPlayback,
        ollama: ollamaModel,
        deviceVoice,
        publicKey,
        assistant,
        savannahVersion,
      } = p
      if (
        ollama &&
        deviceVoice.startsWith('google:') &&
        !temporary.trim() &&
        !hasSpeechKey() &&
        !(p.speechProxy && p.hasKey)
      )
        throw Error('Enter a Gemini API key for this voice.')
      if (provider === 'vapi' && !publicKey.trim()) throw Error('Enter your Vapi public key to use Savannah.')
      if (provider === 'vapi' && /^(?:sk-|AIza|Bearer )/i.test(publicKey.trim()))
        throw Error('Use only the public key from Vapi, never a secret key.')
      const providerPrefs = gemini
        ? {
            key,
            remember,
            clearKey,
            voice,
            model,
            geminiPlayback,
            ...(geminiPlayback === 'maya' && { deviceVoice: 'voxa:maya' }),
          }
        : ollama
          ? {
              ollama: ollamaModel,
              deviceVoice,
              ...(deviceVoice === 'voxa:maya' && { geminiPlayback: 'maya' }),
            }
          : { publicKey: publicKey.trim(), assistant: assistant.trim() || builtInAssistant, savannahVersion }
      await save({ provider, language, memory, ...providerPrefs })
      if (ollama && deviceVoice.startsWith('google:') && temporary.trim()) setSpeechKey(temporary)
      if ((gemini && clearKey) || (ollama && !deviceVoice.startsWith('google:'))) setSpeechKey('')
      close()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog
      title={first ? (p.provider === 'vapi' ? 'Connect Savannah' : 'Connect your assistant') : 'Settings'}
      close={close}
    >
      <div className="settingsBody">
        <div className="stack">
          <strong>AI provider</strong>
          <div className="tabs">
            {(Object.keys(providers) as Provider[]).map((provider) => (
              <button
                key={provider}
                className={provider === p.provider ? 'chosen' : ''}
                aria-pressed={p.provider === provider}
                onClick={() => {
                  if (provider === p.provider) return
                  change({ provider, ...(provider === 'vapi' && { language: 'English' }) })
                  setModels([])
                  test(false)
                  setLoading(false)
                }}
              >
                <ProviderIcon provider={provider} />
                {provider === 'gemini' ? 'Gemini' : providers[provider]}
              </button>
            ))}
          </div>
        </div>
        {gemini ? (
          <>
            <div className="stack">
              <div className="line">
                <label htmlFor="apiKey">Gemini API key</label>
                <a target="_blank" rel="noreferrer" href="https://aistudio.google.com/apikey">
                  Get API key <ExternalLink size={13} />
                </a>
              </div>
              <div className="password">
                <KeyRound size={17} />
                <input
                  autoComplete="off"
                  id="apiKey"
                  type={show ? 'text' : 'password'}
                  value={p.key}
                  onChange={(e) => {
                    change({ key: e.target.value, clearKey: false })
                    test(false)
                    seq.current++
                    setLoading(false)
                  }}
                  placeholder={
                    p.hasKey && !p.clearKey ? '••••••••••••••••   Key configured' : 'Paste your API key'
                  }
                />
                <button
                  aria-label={show ? 'Hide key' : 'Show key'}
                  className="icon"
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div className="line small">
                {p.canPersist ? (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={p.remember}
                      onChange={() => change({ remember: !p.remember })}
                    />
                    Remember key on this PC
                  </label>
                ) : (
                  <span>Key stays in server memory</span>
                )}
                {p.hasKey && !p.environmentKey && !p.clearKey ? (
                  <button
                    className="link danger"
                    onClick={() => {
                      change({ clearKey: true, key: '', remember: false })
                      test(false)
                    }}
                  >
                    Remove key
                  </button>
                ) : null}
              </div>
              <button
                className="link"
                onClick={() => check()}
                disabled={loading || (!p.key && (!p.hasKey || p.clearKey))}
              >
                {tested ? <Check size={16} /> : <RefreshCw size={15} className={loading ? 'spin' : ''} />}
                {tested ? 'Key verified' : loading ? 'Checking…' : 'Test connection'}
              </button>
            </div>
            <div className="fields">
              <label>
                Voice
                <select
                  value={localVoice(p) ? 'voxa:' + p.geminiPlayback : p.voice}
                  onChange={(e) => {
                    const selected = e.target.value
                    if (selected === 'vapi') return change({ provider: 'vapi', language: 'English' })
                    change(
                      selected.startsWith('voxa:')
                        ? { geminiPlayback: selected.slice(5) }
                        : { voice: selected, geminiPlayback: '' },
                    )
                  }}
                >
                  <option value="vapi">Savannah · Switch to Vapi</option>
                  <optgroup label="Gemini Live · Female">
                    {voices.map(([name, tone]) => (
                      <option key={name} value={name}>
                        {name} · {tone}
                      </option>
                    ))}
                  </optgroup>
                  {p.localSpeech && (
                    <optgroup label="Local Python voices">
                      {Object.entries(localNames).map(([key, name]) => (
                        <option key={key} value={'voxa:' + key}>
                          {name} · {key === 'priyamvada' ? 'Hindi' : 'American English'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <label>
                Live model
                <select value={p.model} onChange={(e) => change({ model: e.target.value })}>
                  <option value="auto">Automatic</option>
                  {[
                    ...new Set([
                      ...models,
                      ...(p.model !== 'auto' ? [p.model] : []),
                      'gemini-live-1',
                      'gemini-3.1-flash-live-preview',
                      'gemini-2.5-flash-native-audio-preview-12-2025',
                    ]),
                  ].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            </div>
          </>
        ) : ollama ? (
          <>
            <div className="stack">
              <div className="line">
                <label htmlFor="localModel">Ollama model</label>
                <button className="link" disabled={loading} onClick={() => check()}>
                  <RefreshCw size={15} className={loading ? 'spin' : ''} />
                  Refresh models
                </button>
              </div>
              <select id="localModel" value={p.ollama} onChange={(e) => change({ ollama: e.target.value })}>
                <option value="">Select a local model</option>
                {[...new Set([...models, p.ollama])].filter(Boolean).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              {models.length > 0 ? (
                <p className="help">Connected to Ollama on this PC.</p>
              ) : (
                <p className="help">
                  Connects to 127.0.0.1:11434.{' '}
                  <a target="_blank" rel="noreferrer" href="https://ollama.com/download/windows">
                    Install Ollama <ExternalLink size={12} />
                  </a>{' '}
                  and run <code>ollama pull qwen3:4b</code> if you need a model.
                </p>
              )}
            </div>
            <label>
              Reply voice
              <select
                value={p.deviceVoice}
                onChange={(e) =>
                  e.target.value === 'vapi'
                    ? change({ provider: 'vapi', language: 'English' })
                    : change({ deviceVoice: e.target.value })
                }
              >
                <option value="">Auto · female voice</option>
                <option value="vapi">Savannah · Switch to Vapi</option>
                <optgroup label="Gemini speech · API key">
                  {voices.map(([v, t]) => (
                    <option value={'google:' + v} key={v}>
                      {v} · {t}
                    </option>
                  ))}
                </optgroup>
                {p.localSpeech &&
                  Object.entries(localNames).map(([key, name]) => (
                    <option key={key} value={'voxa:' + key}>
                      {name} · {key === 'priyamvada' ? 'Hindi' : 'American English'} (local)
                    </option>
                  ))}
                {localVoices.map((v, i) => (
                  <option value={v.name} key={i}>
                    {v.name} · {v.lang}
                  </option>
                ))}
              </select>
            </label>
            {p.deviceVoice.startsWith('google:') && (
              <div className="stack">
                {!(p.speechProxy && p.hasKey) && (
                  <label>
                    Gemini speech key
                    <input
                      type="password"
                      autoComplete="off"
                      value={temporary}
                      placeholder={hasSpeechKey() ? 'Key configured' : 'Only for this tab'}
                      onChange={(e) => setTemporary(e.target.value)}
                    />
                  </label>
                )}
                <p className="help">Google reads the reply text. Gemini TTS quota applies.</p>
              </div>
            )}
            {localVoice(p) && (
              <div className="line">
                <p className="help">
                  {voiceName(p)} ·{' '}
                  {localVoice(p) === 'amy'
                    ? 'Fast American English'
                    : localVoice(p) === 'priyamvada'
                      ? 'Hindi'
                      : 'American English'}
                </p>
                <Preview key={localVoice(p)} voice={localVoice(p)} apiKey={temporary} />
              </div>
            )}
            {(!p.localSpeech || p.language === 'Urdu') &&
              ['Hinglish', 'Hindi', 'Urdu'].includes(p.language) &&
              localVoices.length > 0 &&
              !localVoices.some((v) => v.lang.startsWith(p.language === 'Urdu' ? 'ur' : 'hi')) && (
                <p className="help">
                  No {p.language === 'Urdu' ? 'Urdu' : 'Hindi'} voice detected. Try Edge with a matching voice
                  or choose English for spoken replies.
                </p>
              )}
          </>
        ) : (
          <>
            <div className="stack savannah">
              <div className="line">
                <strong>Savannah · American English</strong>
                <a href="https://dashboard.vapi.ai/library/voice" target="_blank" rel="noreferrer">
                  Voice library <ExternalLink size={13} />
                </a>
              </div>
              <audio
                controls
                preload="none"
                aria-label="Official Vapi Savannah sample"
                src={savannahSample}
              />
              <div className="line">
                <a href="https://docs.vapi.ai/providers/voice/vapi-voices" target="_blank" rel="noreferrer">
                  Official Vapi sample <ExternalLink size={12} />
                </a>
                <select
                  aria-label="Savannah voice version"
                  value={p.savannahVersion}
                  onChange={(e) => change({ savannahVersion: e.target.value === '1' ? '1' : '2' })}
                >
                  <option value="2">Savannah v2</option>
                  <option value="1">Savannah v1</option>
                </select>
              </div>
            </div>
            <div className="stack">
              <div className="line">
                <label htmlFor="vapiKey">Vapi public key</label>
                <a href="https://dashboard.vapi.ai/org/api-keys" target="_blank" rel="noreferrer">
                  Get public key <ExternalLink size={13} />
                </a>
              </div>
              <input
                id="vapiKey"
                autoComplete="off"
                value={p.publicKey}
                type="password"
                placeholder="Paste a Vapi public key only"
                onChange={(e) => change({ publicKey: e.target.value })}
              />
              <p className="help">
                Use a public key that allows transient assistants at {location.origin}. Never enter a private
                key.
              </p>
            </div>
            <label>
              Assistant ID (optional)
              <input
                value={p.assistant}
                placeholder="Leave blank for Voxa’s built-in assistant"
                onChange={(e) => change({ assistant: e.target.value })}
              />
            </label>
          </>
        )}
        {gemini && localVoice(p) && (
          <div className="line">
            <p className="help">
              Python reads Gemini’s transcript.
              <br />
              {p.geminiPlayback === 'amy'
                ? 'Fast American English'
                : p.geminiPlayback === 'priyamvada'
                  ? 'Hindi'
                  : 'American English · extra processing time'}
            </p>
            <Preview key={p.geminiPlayback} voice={p.geminiPlayback} />
          </div>
        )}
        <label>
          Conversation language
          <select value={p.language} onChange={(e) => change({ language: e.target.value })}>
            {languages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <div className="line">
          <strong>Personal memory</strong>
          <Switch label="Personal memory" active={p.memory} toggle={() => change({ memory: !p.memory })} />
        </div>
        <div className="note">
          <ShieldCheck size={19} />
          <span>
            Transcripts are saved on this PC.{' '}
            {ollama
              ? 'Ollama runs locally. Browser speech services may use the internet.'
              : (gemini ? 'Google processes' : 'Vapi and its providers process') +
                ' call audio' +
                (p.memory ? ' and relevant memories' : '') +
                '. Provider charges may apply.'}
          </span>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
      <div className="actions">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button className="primary" onClick={apply} disabled={saving}>
          {saving ? 'Saving…' : p.provider === 'vapi' ? 'Use Savannah' : 'Save settings'}
        </button>
      </div>
    </Dialog>
  )
}
