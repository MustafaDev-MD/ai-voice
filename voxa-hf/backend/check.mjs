import { database, authorized } from './index.js'
import assert from 'node:assert/strict'
import pg from 'pg'
assert.equal(await authorized(''), false)
assert.equal(
  await authorized('Bearer hf_oauth_dummytoken123', async () => Response.json({ sub: 'other' })),
  false,
)
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
try {
  await db.connect()
  await db.query('BEGIN')
  const api = async (path, p, method = p ? 'POST' : 'GET') => {
    const r = await database(
      new Request('https://testing.invalid/' + path, {
        method,
        body: p ? JSON.stringify(p) : undefined,
        headers: { 'Content-Type': 'application/json' },
      }),
      db,
    )
    assert.equal(r.status, 200)
    return r.json()
  }
  const session = crypto.randomUUID()
  await api('settings', { memory: true })
  await api('message', { session, provider: 'ollama', role: 'user', text: 'My name is TestPerson' })
  await api('message', { session, provider: 'ollama', role: 'assistant', text: 'Hello.' })
  assert.equal((await api('history/' + session)).length, 2)
  assert.ok((await api('history')).some((s) => s.id === session && s.size === 2))
  assert.ok((await api('context')).includes('My name is TestPerson'))
  await api('settings', { memory: false })
  assert.deepEqual(await api('context'), [])
  await api('history/' + session, undefined, 'DELETE')
  assert.ok(!(await api('memory')).items.find((x) => x.text === 'My name is TestPerson'))
  console.log('Neon checks passed. Rolling back test data.')
} finally {
  await db.query('ROLLBACK')
  await db.end()
}
