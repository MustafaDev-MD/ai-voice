import { useEffect, useState } from 'react'
import {
  Brain,
  ArrowLeft,
  Clock3,
  Database,
  Download,
  History,
  Plus,
  Search,
  Trash2,
  ChevronRight,
} from 'lucide-react'
import { api, providers, type Config, type Session, type Message, type ModelMemory } from './shared'
import { Dialog, ProviderIcon, Switch } from './Settings'
import { isDemo } from './access'

const date = (time: number) =>
  new Date(time).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const timeOnly = (time: number) =>
  new Date(time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
type Action = { title: string; body: string; action: string; path: string }
export function Transcript({ messages }: { messages: Message[] }) {
  return (
    <div className="transcript">
      {messages.map((m) => (
        <article key={m.id} className={m.role}>
          <small>
            {m.role === 'user' ? 'You' : 'Voxa'} · {timeOnly(m.time)}
          </small>
          <div>{m.text}</div>
        </article>
      ))}
    </div>
  )
}

function download(session: Session, messages: Message[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ session, messages }, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.download = 'Voxa-' + new Date(session.time).toISOString().slice(0, 10) + '.json'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function Library({
  memory,
  cfg,
  save,
  talk,
}: {
  memory: boolean
  cfg: Config
  save: (p: object) => Promise<void>
  talk: () => void
}) {
  const [sessions, setSessions] = useState<Session[]>()
  const [mem, setMem] = useState<ModelMemory>()
  const [selected, select] = useState<Session>()
  const [messages, setMessages] = useState<Message[]>([])
  const [note, setNote] = useState('')
  const [query, search] = useState('')
  const [action, confirm] = useState<Action>()
  const [error, warn] = useState('')
  const [pending, busy] = useState(false)
  async function run(fn: () => Promise<unknown>) {
    busy(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      busy(false)
    }
  }
  const refresh = async () =>
    memory ? setMem(await api<ModelMemory>('memory')) : setSessions(await api<Session[]>('history'))
  useEffect(() => {
    void run(refresh)
  }, [])
  const remove = (s: Session) =>
    confirm({
      title: 'Delete conversation?',
      body: isDemo
        ? 'This conversation and its learned memories will be removed from this browser.'
        : 'This transcript and memories learned from it will be removed across your devices.',
      action: 'Delete',
      path: 'history/' + s.id,
    })
  const filtered = sessions?.filter((s) => s.title.toLowerCase().includes(query.toLowerCase()))
  return (
    <main className="library">
      {memory ? (
        <>
          <h1>Personal memory</h1>
          <p>Manage the details Voxa remembers between conversations.</p>
          <section className="card">
            <div className="line">
              <div className="row">
                <span className="tile">
                  <Brain />
                </span>
                <div>
                  <h3>Automatic learning</h3>
                  <p>
                    {cfg.memory
                      ? 'Voxa learns preferences and recalls relevant messages.'
                      : 'Voxa saves history without using or learning new memories.'}
                  </p>
                </div>
              </div>
              <Switch
                label="Automatic learning"
                active={cfg.memory}
                toggle={() => run(() => save({ memory: !cfg.memory }))}
              />
            </div>
            <div className="line stats">
              <span>
                <Database size={15} />
                {isDemo ? 'This browser only' : 'Private Neon database'}
              </span>
              {mem?.profile.samples ? (
                <span className="learned">
                  {mem.profile.samples} {mem.profile.samples === 1 ? 'message' : 'messages'} used for memory{' '}
                  {mem.profile.language ? '· ' + mem.profile.language : ''}
                </span>
              ) : null}
            </div>
          </section>
          <div className="line">
            <h3>Saved memories {mem ? `(` + mem.items.length + ')' : ''}</h3>
            <button
              className="link"
              onClick={() =>
                confirm({
                  title: 'Reset personal memory?',
                  body: 'Forget saved details, language patterns and search data. Your transcripts will stay in History.',
                  path: 'memory',
                  action: 'Reset memory',
                })
              }
            >
              Reset memory
            </button>
          </div>
          <form
            className="add"
            onSubmit={(e) => {
              e.preventDefault()
              if (note.trim())
                void run(async () => {
                  await api('memory', { text: note })
                  setNote('')
                  await refresh()
                })
            }}
          >
            <input
              aria-label="New memory"
              placeholder="Add a detail, like “I prefer short replies”"
              value={note}
              maxLength={240}
              onChange={(e) => setNote(e.target.value)}
            />
            <button className="primary" disabled={!note.trim() || pending}>
              <Plus size={18} /> Add
            </button>
          </form>
          <div className="list">
            {mem?.items.map((m) => (
              <div className="item" key={m.id}>
                <div>
                  <strong>{m.text}</strong>
                  <small>
                    {m.source ? 'Learned' : 'Added by you'} · {date(m.time)}
                  </small>
                </div>
                <button
                  aria-label="Forget memory"
                  className="icon"
                  onClick={() =>
                    confirm({
                      title: 'Forget this memory?',
                      body: 'Voxa will stop using this saved detail. The original conversation will stay in History.',
                      path: 'memory/' + m.id,
                      action: 'Forget',
                    })
                  }
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
          {mem && !mem.items.length && (
            <div className="empty">
              <Brain size={28} />
              <h3>No saved memories yet</h3>
              <p>Try saying “Mera naam Aarav hai” or “I like morning walks.”</p>
            </div>
          )}
        </>
      ) : selected ? (
        <>
          <button className="link" onClick={() => select(undefined)}>
            <ArrowLeft size={17} />
            All conversations
          </button>
          <h2 className="detailTitle">{selected.title}</h2>
          <div className="line">
            <small>
              {providers[selected.provider]} · {date(selected.time)}
            </small>
            <div className="row">
              <button
                className="icon"
                title="Export JSON"
                aria-label="Export JSON"
                onClick={() => download(selected, messages)}
              >
                <Download size={19} />
              </button>
              <button
                className="icon"
                title="Delete conversation"
                aria-label="Delete conversation"
                onClick={() => remove(selected)}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>
          <Transcript messages={messages} />
        </>
      ) : (
        <>
          <h1>History</h1>
          <p>
            {isDemo
              ? 'Conversations are stored in this browser profile.'
              : 'Your private conversations sync across devices.'}
          </p>
          {sessions?.length ? (
            <>
              <label className="search">
                <Search size={18} />
                <input
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Search conversation titles"
                  aria-label="Search conversation titles"
                />
              </label>
              <div className="list">
                {filtered?.map((s) => (
                  <div className="item" key={s.id}>
                    <button
                      className="session"
                      onClick={() =>
                        run(async () => {
                          setMessages(await api<Message[]>('history/' + s.id))
                          select(s)
                        })
                      }
                    >
                      <span className="tile">
                        <ProviderIcon provider={s.provider} />
                      </span>
                      <span className="truncate">
                        <strong>{s.title}</strong>
                        <small>
                          {date(s.time)} · {s.size} messages
                        </small>
                      </span>
                      <ChevronRight size={17} />
                    </button>
                    <button
                      className="icon"
                      title="Delete"
                      aria-label="Delete conversation"
                      onClick={() => remove(s)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
              </div>
              {filtered?.length === 0 && (
                <div className="empty">
                  <Clock3 />
                  <p>No conversations match this title.</p>
                </div>
              )}
            </>
          ) : (
            sessions && (
              <div className="empty">
                <History size={32} />
                <h3>No conversations yet</h3>
                <p>Your first conversation will appear here.</p>
                <button className="primary" onClick={talk}>
                  Start talking
                </button>
              </div>
            )
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {action && (
        <Dialog title={action.title} close={() => confirm(undefined)}>
          <p>{action.body}</p>
          <div className="actions">
            <button className="secondary" onClick={() => confirm(undefined)}>
              Cancel
            </button>
            <button
              disabled={pending}
              className="primary red"
              onClick={() =>
                run(async () => {
                  await api(action.path, undefined, 'DELETE')
                  confirm(undefined)
                  select(undefined)
                  await refresh()
                })
              }
            >
              {action.action}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
