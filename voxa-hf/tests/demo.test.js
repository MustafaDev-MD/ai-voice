import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { remote, restore } from '../src/demo-access.ts'
test('demo works without login, network or shared storage', async () => {
  const before = global.fetch
  global.fetch = () => {
    throw Error('no network allowed')
  }
  const api = async (...args) => (await remote(...args)).json()
  try {
    assert.equal(await restore(), true)
    assert.deepEqual(await api('history'), [])
    const session = crypto.randomUUID()
    await api('message', { session, provider: 'ollama', role: 'user', text: 'My name is Aaliya' })
    await api('message', { session, provider: 'ollama', role: 'assistant', text: 'Hello Aaliya.' })
    assert.equal((await api('history'))[0].size, 2)
    assert.equal((await api('history/' + session)).length, 2)
    assert.deepEqual(await api('context'), ['My name is Aaliya'])
    await api('settings', { memory: false })
    assert.deepEqual(await api('context'), [])
    await api('history/' + session, undefined, 'DELETE')
    assert.deepEqual((await api('memory')).items, [])
    assert.deepEqual(await api('history'), [])
    await assert.rejects(api('chat', {}))
  } finally {
    global.fetch = before
  }
})
