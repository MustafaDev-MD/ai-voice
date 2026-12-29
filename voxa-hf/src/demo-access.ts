// Vite substitutes this module for the private authentication client only in the demo.
import { openDB } from 'idb'
// @ts-ignore The same preference patterns are used locally by the private API.
import { factFor, secret } from '../backend/facts.js'
export const isDemo = true
export async function restore() {
  return true
}
export async function signIn() {}
export function signOut() {
  location.reload()
}
const db = openDB('voxa-voice-demo', 1, {
  upgrade(d) {
    d.createObjectStore('calls', { keyPath: 'id' })
    const messages = d.createObjectStore('messages', { keyPath: 'id', autoIncrement: true })
    messages.createIndex('session', 'session')
    const notes = d.createObjectStore('memories', { keyPath: 'id', autoIncrement: true })
    notes.createIndex('slot', 'slot', { unique: true })
    d.createObjectStore('preferences')
  },
})
export async function remote(path: string, data?: any, method = data ? 'POST' : 'GET') {
  const d = await db
  const [group, id] = path.split('/')
  const tx = d.transaction(['preferences', 'messages', 'memories', 'calls'], 'readwrite')
  const prefs = tx.objectStore('preferences'),
    notes = tx.objectStore('memories'),
    messages = tx.objectStore('messages'),
    calls = tx.objectStore('calls')
  const memory = (await prefs.get('memory')) ?? true
  const result = async (value: any) => {
    await tx.done
    return Response.json(value)
  }
  if (group === 'settings') {
    if (typeof data?.memory === 'boolean') await prefs.put(data.memory, 'memory')
    return result({ memory: data?.memory ?? memory })
  }
  const recent = (a: any, b: any) => b.time - a.time
  if (method === 'GET') {
    if (group === 'models') return result([])
    if (group === 'history')
      return result(id ? await messages.index('session').getAll(id) : (await calls.getAll()).sort(recent))
    const items = (await notes.getAll()).sort(recent)
    const learned = (await messages.getAll()).filter((m) => m.learn)
    if (group === 'context')
      return result(
        memory
          ? [...new Set([...items.slice(0, 18), ...learned.slice(-5)].map((m) => m.text.slice(0, 250)))]
          : [],
      )
    if (group === 'memory') return result({ items, profile: { samples: learned.length } })
  }
  if (method === 'DELETE') {
    if (group === 'history' && id) {
      const ids = new Set(await messages.index('session').getAllKeys(id))
      for (const note of await notes.getAll()) if (ids.has(note.source)) await notes.delete(note.id)
      for (const key of ids) await messages.delete(key)
      await calls.delete(id)
    } else if (group === 'memory' && id) await notes.delete(Number(id))
    else if (group === 'memory') {
      await notes.clear()
      for (const message of await messages.getAll())
        if (message.learn) await messages.put({ ...message, learn: false })
    } else throw Error('Invalid selection.')
    return result({ ok: true })
  }
  const time = Date.now()
  if (group === 'memory') {
    await notes.add({ slot: crypto.randomUUID(), text: data.text, time, source: null })
    return result({ ok: true })
  }
  if (group === 'message') {
    const { provider, role, session, text } = data
    const call = (await calls.get(session)) ?? { id: session, title: text.slice(0, 90), provider, size: 0 }
    await calls.put({ ...call, time, size: call.size + 1 })
    const learn = role === 'user' && memory && !secret.test(text)
    const mid = await messages.add({ session, role, text, time, learn })
    const f = learn && factFor(text)
    if (f) {
      const prev = await notes.index('slot').get(f.slot)
      await notes.put({ ...prev, ...f, time, source: mid })
    }
    return result({ id: mid, role, text, time })
  }
  throw Error('Choose an on-device model in this demo.')
}
