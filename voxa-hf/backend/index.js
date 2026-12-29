import pg from 'pg'
import { attachDatabasePool } from '@neon/functions'
import { createHash } from 'node:crypto'
import { factFor, secret } from './facts.js'

const site = 'https://m-mustafa-57-voxa-personal.static.hf.space'
const owner = '6b189f112bf1088a4463129f'
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
attachDatabasePool(pool)
const cors = {
  'access-control-allow-origin': site,
  'access-control-allow-headers': 'Authorization,Content-Type',
  'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  'access-control-max-age': '600',
  'cache-control': 'no-store',
  vary: 'Origin',
  'x-content-type-options': 'nosniff',
}
const json = (o, status = 200) => Response.json(o, { status, headers: cors })
const invalid = () => json({ error: 'Check your request.' }, 400)
let session = {}
export async function authorized(token, request = fetch) {
  if (!/^Bearer hf_oauth_[A-Za-z0-9_.~-]{10,500}$/.test(token)) return false
  const id = createHash('sha256').update(token).digest('hex')
  if (session.id === id && session.until > Date.now()) return true
  const r = await request('https://huggingface.co/oauth/userinfo', {
    headers: { Authorization: token },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) return false
  const profile = await r.json()
  if (profile.sub !== owner) return false
  session = { id, until: Date.now() + 90000 }
  return true
}
async function cloud(p) {
  if (
    typeof p.credential !== 'string' ||
    !/^\S{12,300}$/.test(p.credential) ||
    !Array.isArray(p.messages) ||
    !p.messages.length ||
    p.messages.length > 20 ||
    typeof p.model !== 'string' ||
    !/^[-\w.:/]{2,100}$/.test(p.model)
  )
    return invalid()
  if (
    p.messages.some(
      (m) => typeof m?.content !== 'string' || !['system', 'assistant', 'user'].includes(m.role),
    )
  )
    return invalid()
  const r = await fetch('https://ollama.com/api/chat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + p.credential, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: p.model,
      stream: true,
      think: false,
      messages: p.messages.map(({ role, content }) => ({ role, content })),
    }),
    signal: AbortSignal.timeout(90000),
    redirect: 'error',
  })
  if (!r.ok)
    return json(
      {
        error:
          r.status === 429
            ? 'Ollama Cloud limit reached. Choose an on-device model.'
            : 'Check your Ollama Cloud key and model.',
      },
      400,
    )
  return new Response(r.body, { headers: { ...cors, 'content-type': 'application/x-ndjson' } })
}
export async function database(req, db) {
  const [path, id] = new URL(req.url).pathname.split('/').filter(Boolean)
  const rows = async (sql, ...args) => (await db.query(sql, args)).rows
  const memory = async () => (await rows('SELECT memory FROM preferences WHERE id=1'))[0]
  const items = () => rows('SELECT id,text,time,source FROM memories ORDER BY time DESC LIMIT 100')
  if (req.method === 'GET') {
    if (path === 'settings') return json(await memory())
    if (path === 'history' && id)
      return json(await rows('SELECT id,role,text,time FROM messages WHERE session=$1 ORDER BY id', id))
    if (path === 'history')
      return json(
        await rows(
          'SELECT c.id,c.provider,c.time, left((array_agg(m.text ORDER BY m.id))[1],90) title, count(*)::int size FROM calls c JOIN messages m ON m.session=c.id GROUP BY c.id ORDER BY c.time DESC LIMIT 300',
        ),
      )
    if (path === 'memory')
      return json({
        items: await items(),
        profile: (await rows('SELECT count(*)::int samples FROM messages WHERE learn'))[0],
      })
    if (path === 'context') {
      if (!(await memory()).memory) return json([])
      const recent = await rows(
        'SELECT left(text,250) AS text FROM messages WHERE learn ORDER BY id DESC LIMIT 5',
      )
      return json([...new Set([...(await items()).slice(0, 18), ...recent].map((m) => m.text))])
    }
    if (path === 'models') {
      const r = await fetch('https://ollama.com/api/tags', { signal: AbortSignal.timeout(8000) })
      if (!r.ok) return json([])
      return json(
        (await r.json()).models
          .map((m) => m.name)
          .filter((v) => /^[-\w.:/]{2,100}$/.test(v) && !/embed/i.test(v)),
      )
    }
  }
  if (req.method === 'DELETE') {
    if (path === 'history' && id) await rows('DELETE FROM calls WHERE id=$1', id)
    else if (path === 'memory' && id) await rows('DELETE FROM memories WHERE id=$1', id)
    else if (path === 'memory')
      await rows('WITH forget AS (DELETE FROM memories) UPDATE messages SET learn=false')
    else return invalid()
    return json({ ok: true })
  }
  if (req.method !== 'POST' || !req.headers.get('content-type')?.startsWith('application/json'))
    return invalid()
  const raw = await req.text()
  if (raw.length > 48000) return invalid()
  const p = JSON.parse(raw)
  if (!p || typeof p !== 'object') return invalid()
  if (path === 'chat') return cloud(p)
  if (path === 'settings' && typeof p.memory === 'boolean')
    return json((await rows('UPDATE preferences SET memory=$1 WHERE id=1 RETURNING memory', p.memory))[0])
  const t = typeof p.text === 'string' ? p.text.trim().slice(0, 32000) : ''
  const time = Date.now()
  if (!t) return invalid()
  if (path === 'memory' && t.length <= 240) {
    await rows('INSERT INTO memories(slot,text,time) VALUES ($1,$2,$3)', crypto.randomUUID(), t, time)
    return json({ ok: true })
  }
  if (
    path !== 'message' ||
    !['assistant', 'user'].includes(p.role) ||
    !['gemini', 'vapi', 'ollama'].includes(p.provider) ||
    !/^[a-f0-9-]{36}$/.test(p.session)
  )
    return invalid()
  const learn = p.role === 'user' && !secret.test(t)
  const fact = learn && factFor(t)
  const [entry] = await rows(
    `WITH conversation AS (
  INSERT INTO calls(id,provider,time) VALUES ($1,$2,$3)
  ON CONFLICT(id) DO UPDATE SET provider=excluded.provider RETURNING id
 ), newmessage AS (
  INSERT INTO messages(session,role,text,time,learn)
  SELECT id,$4,$5,$3,($6 AND (SELECT memory FROM preferences WHERE id=1)) FROM conversation RETURNING *
 ), learned AS (
  INSERT INTO memories(slot,text,time,source)
  SELECT $7::text,text,time,id FROM newmessage WHERE learn AND $7::text IS NOT NULL
  ON CONFLICT(slot) DO UPDATE SET text=excluded.text,time=excluded.time,source=excluded.source
 ) SELECT id,role,time,text FROM newmessage`,
    p.session,
    p.provider,
    time,
    p.role,
    t,
    learn,
    fact?.slot || null,
  )
  return json(entry)
}
export default {
  async fetch(req) {
    if (req.headers.get('origin') !== site) return json({ error: 'Private app.' }, 403)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    try {
      if (!(await authorized(req.headers.get('authorization') || '')))
        return json({ error: 'Sign in with the owner’s Hugging Face account.' }, 401)
      return await database(req, pool)
    } catch {
      return json({ error: 'Could not complete this request. Please try again.' }, 503)
    }
  },
}
