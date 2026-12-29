import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { setTimeout as wait } from 'node:timers/promises'
import { SpeechBoundary } from '../src/boundary.ts'
import { Call } from '../src/call.ts'
import { builtInAssistant, savannahCall } from '../src/savannah.ts'
import { configured } from '../src/shared.ts'

function player(send = () => {}) {
  let Worklet
  vm.runInNewContext(readFileSync(new URL('../public/playback.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: send }
    },
    registerProcessor: (name, cls) => {
      assert.equal(name, 'voxa-playback')
      Worklet = cls
    },
  })
  const p = new Worklet()
  const push = (data) => p.port.onmessage({ data })
  const read = () => {
    const out = new Float32Array(128)
    p.process([], [[out]])
    return Array.from(out, (x) => Math.round(x * 32768))
  }
  return { push, read }
}

test('the audio thread preserves every sample across uneven packet sizes and a short tail', () => {
  const events = []
  const { read, push } = player((m) => events.push(m))
  const pcm = Int16Array.from({ length: 6787 }, (_, i) => i - 500)
  push({ id: 1, samples: pcm.slice(0, 1) })
  for (let i = 0; i < 11; i++) assert.ok(read().every((n) => n === 0))
  push({ id: 2, samples: pcm.slice(1, 2561) })
  const result = read()
  push({ id: 3, samples: pcm.slice(2561, 2565) })
  push({ id: 4, samples: pcm.slice(2565) })
  push({ end: true })
  while (result.length < pcm.length) result.push(...read())
  assert.deepEqual(result.slice(0, pcm.length), Array.from(pcm))
  assert.ok(result.slice(pcm.length).every((x) => x === 0))
  assert.deepEqual(
    events.map((e) => e.drained || e.started),
    [2, 4],
  )
  push({ id: 5, samples: new Int16Array([101, 92]) })
  push({ end: true })
  assert.deepEqual(read().slice(0, 3), [101, 92, 0])
})

test('Stop reply clears old audio immediately and keeps the next reply intact', () => {
  const { push, read } = player()
  push({ id: 1, samples: new Int16Array(4000).fill(1000) })
  read()
  push({ reset: true })
  push({ id: 2, samples: new Int16Array([2000, 3000]) })
  push({ end: true })
  assert.deepEqual(read().slice(0, 3), [2000, 3000, 0])
})

test('speech end needs sustained quiet, ignores clicks and does not flush twice', () => {
  const b = new SpeechBoundary()
  const run = (count, level) =>
    Array.from({ length: count }, () => b.push(level)).filter((e) => e === 'end').length
  run(1, 0.8)
  assert.equal(run(25, 0.002), 0)
  run(12, 0.33)
  assert.equal(run(12, 0.001), 0)
  run(15, 0.22)
  assert.equal(run(17, 0.002), 0)
  assert.equal(run(40, 0.002), 1)
})

async function fixture(t) {
  let socket, output, processor
  const messages = [],
    phases = [],
    latency = [],
    closed = []
  const env = {
    window: { setTimeout },
    location: { host: '127.0.0.1:4317' },
    AudioContext: class {
      constructor({ sampleRate }) {
        this.sampleRate = sampleRate
      }
      audioWorklet = { addModule: async () => {} }
      createGain() {
        return { connect() {}, gain: {} }
      }
      async resume() {}
      async close() {}
    },
    AudioWorkletNode: class {
      port = { postMessage: (m) => processor.push(m) }
      constructor() {
        output = this
        processor = player((data) => this.port.onmessage({ data }))
      }
      connect() {}
    },
    WebSocket: class {
      static OPEN = 1
      readyState = 1
      constructor() {
        socket = this
      }
      send(m) {
        messages.push(JSON.parse(m))
      }
      close() {}
    },
  }
  for (const [name, value] of Object.entries(env)) {
    const d = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (d) Object.defineProperty(globalThis, name, d)
      else delete globalThis[name]
    })
  }
  const call = new Call(
    { provider: 'gemini', voice: 'Leda' },
    {
      phase: (p) => phases.push(p),
      latency: (v) => latency.push(v),
      close: (e) => closed.push(e),
      message() {},
      level() {},
      partial() {},
    },
    true,
    false,
  )
  await call.start('Hello')
  const send = (type, extra = {}) => socket.onmessage({ data: JSON.stringify({ type, ...extra }) })
  send('ready', { provider: 'gemini' })
  assert.equal(messages[0].text, 'Hello')
  const chunk = (n, value) => socket.onmessage({ data: new Int16Array(n).fill(value).buffer })
  return { socket, call, send, chunk, processor, phases, latency, closed, output }
}

test('a packet gap does not reopen the microphone, an interrupt still plays the final samples', async (t) => {
  const { call, send, chunk, processor, phases, latency } = await fixture(t)
  chunk(2560, 800)
  for (let i = 0; i < 20; i++) processor.read()
  assert.equal(phases.at(-1), 'speaking')
  chunk(47, 1200)
  send('interrupt')
  assert.equal(phases.at(-1), 'speaking')
  assert.equal(processor.read()[46], 1200)
  assert.equal(phases.at(-1), 'muted')
  assert.equal(latency.filter((ms) => ms !== null).length, 1)
  call.end()
})

test('a late drain notification cannot discard a newer packet on disconnect', async (t) => {
  const { socket, output, processor, chunk, closed } = await fixture(t)
  chunk(100, 990)
  chunk(200, 500)
  output.port.onmessage({ data: { drained: 1 } })
  socket.onclose()
  assert.deepEqual(closed, [])
  assert.equal(processor.read()[98], 990)
  processor.read()
  assert.equal(processor.read()[43], 500)
  assert.deepEqual(closed, [])
  await wait(150)
  assert.equal(closed.length, 1)
  assert.match(closed[0], /connection closed/)
})

test('a public key alone selects Vapi Savannah v2 for typed and mic calls without a saved assistant', () => {
  assert.ok(configured({ provider: 'vapi', publicKey: 'public-test' }))
  assert.equal(configured({ provider: 'vapi', publicKey: '' }), false)
  for (const id of ['', builtInAssistant, 'saved-assistant']) {
    const { assistant, overrides } = savannahCall('system context', id, 'English', '2')
    const options = overrides || assistant
    assert.deepEqual(options.voice, {
      provider: 'vapi',
      voiceId: 'Savannah',
      version: '2',
      language: 'en-US',
    })
    assert.equal(options.firstMessageMode, 'assistant-waits-for-user')
    assert.equal(options.artifactPlan.recordingEnabled, false)
    if (!overrides) assert.equal(assistant.model.messages[0].content, 'system context')
  }
})
