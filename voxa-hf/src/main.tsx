import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { restore, signIn, isDemo } from './access'
import { VoiceGallery } from './VoiceGallery'
import { ShieldCheck } from 'lucide-react'
import { onDevice, cloudKey } from './brain'
import {
  AudioLines,
  History,
  Brain,
  Settings as Gear,
  ChevronDown,
  PhoneOff,
  Phone,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Keyboard,
  Languages,
  ArrowUp,
  X,
  Check,
  Square,
  MessageSquareText,
  CircleAlert,
  Database,
} from 'lucide-react'
import {
  api,
  languages,
  configured,
  speechAvailable,
  sharedVoice,
  playbackChoice,
  femaleSettings,
  type Config,
  type Message,
} from './shared'
import { Call, type Phase } from './call'
import { creditError } from './savannah'
import { Orb } from './Orb'
import { Dialog, ProviderLabel, Settings } from './Settings'
import { Library, Transcript } from './Library'
import './style.css'

const nav = [
  ['Talk', AudioLines],
  ['History', History],
  ['Memory', Brain],
] as const
type Page = (typeof nav)[number][0]
type Modal = 'settings' | 'connect' | 'transcript' | 'language' | 'savannah' | 'voices'
const version = () => (localStorage.getItem('voxa:savannah') === '1' ? '1' : '2')
const phases: Record<Phase, string> = {
  idle: 'Ready to talk?',
  connecting: 'Connecting…',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Voxa is speaking',
  muted: 'Microphone muted',
}
function App() {
  const [cfg, setCfg] = useState<Config>()
  const [tab, setTab] = useState<Page>('Talk')
  const [modal, display] = useState<Modal | undefined>(() =>
    new URLSearchParams(location.search).get('voice') === 'savannah' ? 'savannah' : undefined,
  )
  const [phase, setPhase] = useState<Phase>('idle')
  const [keyboard, type] = useState(false)
  const [sound, hear] = useState(true)
  const [muted, mute] = useState(false)
  const [error, warn] = useState('')
  const [draft, setDraft] = useState('')
  const [messages, update] = useState<Message[]>([])
  const [caption, show] = useState('')
  const [duration, tick] = useState(0)
  const [latency, setLatency] = useState<number | null>(null)
  const [changing, setChanging] = useState(false)
  const switching = useRef(false)
  const active = phase !== 'idle',
    connected = active && phase !== 'connecting'
  const level = useRef(0),
    call = useRef<Call | null>(null)
  const ready = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const timer =
    Math.floor(duration / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (duration % 60).toString().padStart(2, '0')
  async function save(p: object) {
    const next = await api<Config>('settings', p)
    next.localSpeech = await speechAvailable()
    if ('geminiPlayback' in p && typeof p.geminiPlayback === 'string') {
      localStorage.setItem('voxa:playback', p.geminiPlayback)
      if (next.deviceVoice === 'voxa:maya') localStorage.setItem('voxa:maya-playback', p.geminiPlayback)
    }
    next.geminiPlayback = playbackChoice(next.deviceVoice)
    if ('savannahVersion' in p && (p.savannahVersion === '1' || p.savannahVersion === '2'))
      localStorage.setItem('voxa:savannah', p.savannahVersion)
    next.savannahVersion = version()
    if (next.provider !== cfg?.provider) type(true)
    setCfg(next)
    warn('')
  }
  async function switchMode(provider: 'ollama' | 'gemini', noCredit = false) {
    if (!cfg || call.current || changing) return
    setChanging(true)
    try {
      if (!(await speechAvailable())) throw Error('Restart Voxa to load the local Maya voice.')
      if (provider === 'ollama') {
        const names = await api<string[]>('models', { provider })
        if (!names.includes(cfg.ollama) || (!onDevice(cfg.ollama) && !cloudKey))
          throw Error('Choose a device model or add an Ollama key in Settings.')
      }
      await save(sharedVoice(provider))
      if (noCredit) warn('Vapi credits ran out. Maya is ready on Ollama. Send your message again.')
    } catch (e) {
      warn((noCredit ? creditError + ' ' : '') + (e as Error).message)
    } finally {
      setChanging(false)
    }
  }
  useEffect(() => {
    Promise.all([api<Config>('settings').then(femaleSettings), speechAvailable()])
      .then(([value, localSpeech]) => {
        setCfg({
          ...value,
          localSpeech,
          geminiPlayback: playbackChoice(value.deviceVoice),
          savannahVersion: version(),
        })
        type(true)
      })
      .catch((e) => warn(e.message || 'Could not load your personal database.'))
    const stop = () => call.current?.end()
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])
  useEffect(() => {
    if (cfg?.provider !== 'vapi' || !cfg.publicKey) return
    // Only warm the network and SDK. Never create a billable call on page load.
    const preconnect = document.createElement('link')
    preconnect.rel = 'preconnect'
    preconnect.href = 'https://api.vapi.ai'
    preconnect.crossOrigin = 'anonymous'
    document.head.append(preconnect)
    void import('@vapi-ai/web').catch(() => {})
    return () => preconnect.remove()
  }, [cfg?.provider, cfg?.publicKey])
  useEffect(() => {
    if (!connected) return
    const start = Date.now()
    const interval = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(interval)
  }, [connected])
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        tab !== 'Talk' ||
        modal ||
        e.repeat ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLButtonElement
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        mic()
      }
      if (e.key === 'Escape') {
        if (active) call.current?.end()
        else type(false)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  function begin(text = '', voice = !text) {
    if (!cfg || call.current || changing) return
    if (
      !configured(cfg) ||
      (cfg.provider === 'ollama' &&
        ((!onDevice(cfg.ollama) && !cloudKey) || (cfg.deviceVoice.startsWith('google:') && !cfg.hasKey)))
    ) {
      display('connect')
      return
    }
    ready.current = voice
    warn('')
    mute(!voice)
    show('')
    update([])
    tick(0)
    setLatency(null)
    const instance = new Call(
      cfg,
      {
        phase: setPhase,
        latency: setLatency,
        level: (v) => {
          level.current = v
        },
        close: (message) => {
          if (call.current !== instance) return
          call.current = null
          setPhase('idle')
          warn(message || '')
          mute(false)
          show('')
          level.current = 0
          if (message === creditError && cfg.provider === 'vapi' && cfg.ollama)
            void switchMode('ollama', true)
        },
        partial: (_, text) => show(text),
        message: (m) => {
          update((prev) => [...prev, m])
          show(m.text)
          if (m.role === 'user') setDraft('')
        },
      },
      sound,
      voice,
    )
    call.current = instance
    void instance.start(text)
  }
  async function mic() {
    if (!active) {
      type(false)
      begin()
      return
    }
    if (phase === 'connecting') {
      call.current?.end()
      return
    }
    if (!ready.current) {
      const instance = call.current
      if (!instance || switching.current) return
      switching.current = true
      try {
        if ((await instance.enableMic()) && call.current === instance) {
          ready.current = true
          mute(false)
          type(false)
          warn('')
        }
      } catch {
        if (call.current === instance) warn('Allow microphone access to speak. You can still type here.')
      } finally {
        switching.current = false
      }
      return
    }
    call.current?.mute(!muted)
    mute(!muted)
  }
  function go(page: Page) {
    if (active) return
    setTab(page)
    warn('')
    type(page === 'Talk')
    setDraft('')
  }
  function keyboardMode() {
    type(!keyboard)
    if (!keyboard) window.setTimeout(() => input.current?.focus(), 50)
  }
  const action = active
    ? phase === 'connecting'
      ? 'Cancel connection'
      : !ready.current
        ? 'Switch to voice'
        : muted
          ? 'Unmute microphone'
          : 'Mute microphone'
    : 'Start conversation'
  const busy = phase === 'thinking' || phase === 'speaking'
  const status =
    keyboard && !active
      ? 'Ready to talk?'
      : connected && !ready.current && !busy
        ? sound
          ? 'Type and listen'
          : 'Text conversation'
        : phases[phase]
  if (!cfg && error && isDemo)
    return (
      <main className="entrance">
        <section>
          <h1>Voxa</h1>
          <p>Open the demo in a new tab and allow browser storage for this site.</p>
          <a className="primary" href={location.origin + '/'} target="_blank" rel="noreferrer">
            Open demo
          </a>
        </section>
      </main>
    )
  if (!cfg) return error ? <Welcome error={error} /> : <div className="loading">Opening Voxa…</div>
  return (
    <div className="app">
      <header>
        <button className="brand" onClick={() => go('Talk')} aria-label="Voxa home">
          <img src="/voxa.svg" alt="" />
          Voxa{isDemo && <span className="demo-label">Demo</span>}
        </button>
        <nav aria-label="Main">
          {nav.map(([page, Icon]) => (
            <button
              disabled={active && page !== 'Talk'}
              key={page}
              className={tab === page ? 'chosen' : ''}
              aria-current={tab === page ? 'page' : undefined}
              onClick={() => go(page)}
            >
              <Icon size={18} />
              {page}
            </button>
          ))}
        </nav>
        <button
          className="settings-button"
          disabled={active}
          aria-label="Settings"
          onClick={() => display('settings')}
        >
          <Gear size={18} />
          <span>Settings</span>
        </button>
      </header>
      {tab === 'Talk' ? (
        <main className={'talk' + (active ? ' active' : '') + (keyboard ? ' writing' : '')}>
          <div className="stage">
            <div className="provider-wrap">
              <button
                className="provider"
                aria-label="Voice and AI provider"
                disabled={active || changing}
                onClick={() => display('settings')}
              >
                <ProviderLabel cfg={cfg} />
              </button>
              {!active && cfg.provider !== 'vapi' && (
                <button className="connect-call" onClick={() => display('voices')}>
                  <AudioLines size={16} /> Try voices
                </button>
              )}
              {cfg.provider === 'vapi' && configured(cfg) && keyboard && !active && (
                <button
                  className="connect-call"
                  title="Start a Vapi call now with the microphone off. Uses Vapi credits."
                  onClick={() => {
                    begin('', false)
                    input.current?.focus()
                  }}
                >
                  <Phone size={14} /> Connect
                </button>
              )}
            </div>
            <Orb level={level} active={active} />
            <div className="copy">
              <h1 aria-live="polite">{status}</h1>
              {active && caption ? (
                <button className="caption" title="Show conversation" onClick={() => display('transcript')}>
                  {caption.length > 175 ? '…' + caption.slice(-174) : caption}
                </button>
              ) : (
                <p>
                  {active
                    ? phase === 'connecting'
                      ? cfg.provider === 'vapi'
                        ? 'Connecting to Savannah…'
                        : 'Getting your conversation ready'
                      : muted
                        ? keyboard
                          ? 'Type a message or tap the mic to speak.'
                          : 'Use the mic to speak again'
                        : 'Go ahead, I’m listening'
                    : keyboard
                      ? sound
                        ? cfg.provider === 'vapi' && configured(cfg)
                          ? 'Speak or type. Connect early for faster replies. Calls use Vapi credits.'
                          : cfg.provider === 'ollama' && onDevice(cfg.ollama)
                            ? 'No key needed. First chat downloads the model (' +
                              (cfg.ollama === 'gemma3:1b' ? '~800 MB' : '~1.1 GB') +
                              ').'
                            : 'Speak or type a message. Voxa will reply out loud.'
                        : 'Replies are muted. Tap the speaker to hear them.'
                      : 'Tap the mic to talk or type to hear a reply'}
                </p>
              )}
            </div>
            <div className="controls">
              <button
                className={'round' + (keyboard ? ' selected' : '')}
                title="Type a message"
                aria-label="Keyboard"
                aria-pressed={keyboard}
                onClick={keyboardMode}
              >
                <Keyboard size={23} />
              </button>
              <button
                className={'microphone' + (muted && ready.current ? ' off' : '')}
                title={action}
                aria-label={action}
                onClick={mic}
              >
                {phase === 'connecting' ? <X /> : muted && ready.current ? <MicOff /> : <Mic />}
              </button>
              <button
                className={'round' + (!sound ? ' selected' : '')}
                title={sound ? 'Mute replies' : 'Unmute replies'}
                aria-label={sound ? 'Mute replies' : 'Unmute replies'}
                onClick={() => {
                  hear(!sound)
                  call.current?.setSound(!sound)
                }}
              >
                {sound ? <Volume2 size={23} /> : <VolumeX size={23} />}
              </button>
              {active && (
                <button
                  className="round hangup"
                  title="End conversation"
                  aria-label="End conversation"
                  onClick={() => call.current?.end()}
                >
                  <PhoneOff size={21} />
                </button>
              )}
            </div>
            {keyboard && (
              <form
                className="compose"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!draft.trim() || busy) return
                  if (!active) begin(draft.trim())
                  else call.current?.text(draft)
                }}
              >
                <input
                  ref={input}
                  maxLength={4000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={sound ? 'Type here and press Enter…' : 'Type a message…'}
                  aria-label="Your message"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      if (active) call.current?.end()
                      else type(false)
                    }
                  }}
                />
                <button
                  type="button"
                  aria-label="Close keyboard"
                  className="icon"
                  onClick={() => type(false)}
                >
                  <X size={18} />
                </button>
                <button
                  type="submit"
                  className="send"
                  aria-label="Send message"
                  disabled={!draft.trim() || busy || phase === 'connecting'}
                >
                  <ArrowUp size={19} />
                </button>
              </form>
            )}
            {active ? (
              <div className="call-info">
                <span className="dot" />
                {timer}
                {latency !== null && (
                  <span className="latency" title="Estimated time to the first sound of the last reply">
                    {(latency / 1000).toFixed(2)}s
                  </span>
                )}
                <button onClick={() => display('transcript')}>
                  <MessageSquareText size={16} />
                  Transcript
                </button>
                {(cfg.provider === 'ollama' || cfg.provider === 'gemini') && busy && (
                  <button onClick={() => call.current?.interrupt()}>
                    <Square size={14} />
                    Stop reply
                  </button>
                )}
              </div>
            ) : (
              !keyboard && (
                <div className="shortcut">
                  Press <kbd>Space</kbd> to talk
                </div>
              )
            )}
          </div>
          <footer>
            <button
              disabled={active}
              onClick={() => go('Memory')}
              className="memo-status"
              title="Open personal memory"
            >
              <span className={'light' + (cfg.memory ? '' : ' gray')} />
              <Database size={16} />
              Memory {cfg.memory ? 'on' : 'off'}
            </button>
            {cfg.ollama && cfg.localSpeech && !active && (cfg.provider !== 'ollama' || cfg.hasKey) && (
              <button
                className="link"
                disabled={changing}
                onClick={() => void switchMode(cfg.provider === 'ollama' ? 'gemini' : 'ollama')}
              >
                <AudioLines size={16} />
                {changing ? 'Switching…' : cfg.provider === 'ollama' ? 'Gemini · Maya' : 'Local · Maya'}
              </button>
            )}
            <button disabled={active} onClick={() => display('language')}>
              <Languages size={18} />
              {cfg.language}
              <ChevronDown size={14} />
            </button>
          </footer>
          {error && (
            <div role="alert" className="alert">
              <CircleAlert size={18} />
              <span>{error}</span>
              <button className="icon" aria-label="Dismiss" onClick={() => warn('')}>
                <X size={18} />
              </button>
            </div>
          )}
        </main>
      ) : (
        <Library key={tab} memory={tab === 'Memory'} cfg={cfg} save={save} talk={() => go('Talk')} />
      )}
      {(modal === 'connect' || modal === 'settings' || modal === 'savannah') && (
        <Settings
          cfg={modal === 'savannah' ? { ...cfg, provider: 'vapi', language: 'English' } : cfg}
          first={modal !== 'settings'}
          close={() => {
            if (modal === 'savannah') history.replaceState(null, '', location.pathname)
            display(undefined)
          }}
          save={save}
        />
      )}
      {modal === 'voices' && <VoiceGallery cfg={cfg} close={() => display(undefined)} save={save} />}
      {modal === 'language' && (
        <Dialog title="Conversation language" close={() => display(undefined)}>
          <div className="languageList">
            {languages.map((l) => (
              <button
                className={l === cfg.language ? 'chosen' : ''}
                key={l}
                onClick={() =>
                  save({ language: l })
                    .then(() => display(undefined))
                    .catch((e) => {
                      warn(e.message)
                      display(undefined)
                    })
                }
              >
                {l}
                {l === cfg.language && <Check size={18} />}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {modal === 'transcript' && (
        <Dialog title="Live transcript" close={() => display(undefined)}>
          <Transcript messages={messages} />
          {caption && caption !== messages.at(-1)?.text && <p>{caption}</p>}
          {!caption && !messages.length && <p>Your messages will appear here.</p>}
        </Dialog>
      )}
    </div>
  )
}
function Welcome({ error = '' }: { error?: string }) {
  const [note, message] = useState(error)
  const [waiting, setWaiting] = useState(false)
  const embedded = window.top !== window.self
  return (
    <main className="entrance">
      <section>
        <img src="/voxa.svg" alt="" width="60" height="60" />
        <h1>Voxa</h1>
        <p>
          Speak or type with your personal assistant. Your conversations and memory follow you across devices.
        </p>
        {note && (
          <p role="alert" className="error">
            {note}
          </p>
        )}
        {embedded ? (
          <button className="primary" onClick={()=>window.open(location.href, '_blank', 'noopener,noreferrer')}>
            Open private Voxa
          </button>
        ) : (
          <button
            className="primary"
            disabled={waiting}
            onClick={async () => {
              try {
                setWaiting(true)
                await signIn()
              } catch {
                setWaiting(false)
                message('Could not open Hugging Face sign-in. Reload this Space and try again.')
              }
            }}
          >
            {waiting ? 'Opening sign-in…' : 'Sign in with Hugging Face'}
          </button>
        )}
        <small>
          <ShieldCheck size={15} /> Private access · Owner only
        </small>
      </section>
    </main>
  )
}
function PrivateApp() {
  const [login, setLogin] = useState<boolean>()
  const [error, setError] = useState('')
  useEffect(() => {
    restore()
      .then(setLogin)
      .catch(() => {
        history.replaceState({}, '', location.pathname)
        setError('Sign-in could not be completed. Please try again.')
        setLogin(false)
      })
  }, [])
  if (login === undefined) return <div className="loading">Opening Voxa…</div>
  return login ? <App /> : <Welcome error={error} />
}
createRoot(document.getElementById('root')!).render(isDemo ? <App /> : <PrivateApp />)
