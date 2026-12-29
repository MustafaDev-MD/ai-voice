import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once, EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import { PersonalDB, factFor } from '../server/memory.js'
import { createApp } from '../server/index.js'
import { models, setup } from '../server/conversation.js'
import { Config } from '../server/config.js'

const session = { provider: 'gemini', memory: true, id: 'one' }
const dummy = 'Voxa-Test-Dummy-1234'
const localKey = { key: dummy, remember: false }
const mockModels = {
  models: [
    { name: 'models/gemini-3.1-flash-live-preview' },
    { name: 'models/gemini-live-1' },
    { name: 'models/other' },
  ],
}

test('persistent database learns cross-message associations and forgets deleted examples', () => {
  const folder = mkdtempSync(join(tmpdir(), 'voxa-test-'))
  const path = join(folder, 'db.sqlite')
  let db = new PersonalDB(path)
  try {
    db.message(session, 'user', 'My cat Merlin')
    db.message(session, 'assistant', 'Merlin is a wonderful name!')
    db.message({ ...session, id: 'two' }, 'user', 'Merlin likes tuna')
    db.close()
    db = new PersonalDB(path)
    assert.equal(db.sessions().length, 2)
    assert.equal(db.transcript('one').length, 2)
    assert.deepEqual(db.search('cat'), ['My cat Merlin', 'Merlin likes tuna'])
    assert.equal(db.profile().samples, 2)
    db.remove('one')
    assert.equal(db.memories().length, 0)
    assert.deepEqual(db.search('cat'), [])
    assert.deepEqual(db.search('Merlin'), ['Merlin likes tuna'])
    assert.equal(db.profile().samples, 1)
  } finally {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
test('memory learns Hindi, Roman Hindi, English and Urdu and excludes questions and sensitive terms', () => {
  for (const m of ['Mera naam Naveen hai', 'मेरा नाम नवीन है', 'میرا نام احمد ہے', 'My name is Jordan'])
    assert.equal(factFor(m).slot, 'name')
  for (const m of [
    'Mujhe coffee pasand hai.',
    'मुझे किताबें पसंद हैं',
    'I prefer morning calls.',
    'Yaad rakhna kal meeting hai',
  ])
    assert.ok(factFor(m))
  for (const m of [
    'Mera naam kya hai',
    'Remember my password is demo',
    'My name is what?',
    'Remember this OTP 456',
  ])
    assert.equal(factFor(m), undefined)
})
test('corrected names replace prior memory, forgetting and reset keep transcripts, memory off excludes context', () => {
  const db = new PersonalDB(':memory:')
  db.message(session, 'user', 'Mera naam Manoj hai')
  db.message(session, 'user', 'Mera naam Akash hai')
  db.message(session, 'assistant', 'My name is Test')
  db.message(session, 'user', 'Remember my PIN is 1234')
  db.message({ ...session, memory: false }, 'user', 'I like bananas')
  const next = { ...session, id: 'two' }
  assert.equal(db.memories().length, 1)
  assert.equal(db.profile().language, 'Hinglish')
  assert.match(db.context(next), /Akash/)
  assert.doesNotMatch(db.context(next), /Manoj|bananas|1234/)
  assert.equal(db.context({ ...next, memory: false }), '')
  db.forget(db.memories()[0].id)
  assert.equal(db.context(next), '')
  db.message(next, 'user', 'I like cooking')
  db.remember('Keep replies brief')
  db.reset()
  assert.equal(db.memories().length, 0)
  assert.equal(db.profile().samples, 0)
  assert.deepEqual(db.search('cooking'), [])
  assert.equal(db.transcript('one').length, 5)
  db.close()
})
test('key stays server-side and a temporary key is not persisted', () => {
  const db = new PersonalDB(':memory:')
  const cfg = new Config(db)
  assert.ok(cfg.update(localKey).hasKey)
  assert.ok(!JSON.stringify(cfg.state()).includes(dummy))
  assert.ok(!db.get('prefs').includes(dummy))
  assert.equal(new Config(db).key, '')
  assert.throws(() => cfg.update({ provider: 'unsupported' }))
  db.close()
})
test(
  'Windows protected key survives restart and can be removed',
  { skip: process.platform !== 'win32' },
  () => {
    const db = new PersonalDB(':memory:')
    const cfg = new Config(db)
    cfg.update({ ...localKey, remember: true })
    assert.ok(!db.get('credential').includes(dummy))
    assert.equal(new Config(db).geminiKey, dummy)
    cfg.update({ clearKey: true })
    assert.equal(new Config(db).key, '')
    db.close()
  },
)
test('model discovery prioritizes multilingual Gemini Live and filters cloud Ollama models', async () => {
  assert.deepEqual(await models('gemini', dummy, async () => Response.json(mockModels)), [
    'gemini-live-1',
    'gemini-3.1-flash-live-preview',
  ])
  assert.deepEqual(
    await models('ollama', null, async () =>
      Response.json({
        models: [{ name: 'test' }, { name: 'foo:cloud' }, { name: 'bar', remote_host: 'foo' }],
      }),
    ),
    ['test'],
  )
  const db = new PersonalDB(':memory:')
  const cfg = setup(db, { ...session, memory: false, language: 'Hindi', voice: 'Kore' }, 'example').setup
  assert.equal(cfg.tools, undefined)
  assert.equal(cfg.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore')
  db.close()
})

async function harness(t, transport = {}) {
  const app = await createApp({ file: ':memory:', transport })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const base = 'http://127.0.0.1:' + app.address().port
  const clients = []
  t.after(async () => {
    for (const c of clients) if (c.readyState < 2) c.terminate()
    await new Promise((resolve) => app.close(resolve))
  })
  const api = async (path, data, method = data ? 'POST' : 'GET') => {
    const res = await fetch(base + '/api/' + path, {
      method,
      headers: { 'x-voxa': '1', 'content-type': 'application/json' },
      body: data && JSON.stringify(data),
    })
    assert.ok(res.ok, path + ' returned ' + res.status)
    return res.json()
  }
  const call = () => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/live', { origin: base })
    clients.push(ws)
    const all = [],
      pending = []
    ws.on('message', (raw, binary) => {
      const m = binary ? raw : JSON.parse(raw)
      if (pending.length) pending.shift()(m)
      else all.push(m)
    })
    const next = async () => (all.length ? all.shift() : new Promise((resolve) => pending.push(resolve)))
    return { ws, next, send: (m) => ws.send(Buffer.isBuffer(m) ? m : JSON.stringify(m)) }
  }
  return { base, api, call }
}
test('Ollama reply speech uses the configured Gemini key privately and includes the full PCM tail', async (t) => {
  let n = 0
  const { base, api } = await harness(t, {
    request: async (url, opts) => {
      assert.equal(opts.headers['x-goog-api-key'], dummy)
      const p = JSON.parse(opts.body)
      assert.equal(p.generation_config.speech_config[0].voice, 'Leda')
      assert.equal(p.input[0].content[0].text, 'Good morning.')
      n++
      return Response.json({
        steps: [
          {
            type: 'model_output',
            content: [
              { type: 'audio', data: 'AQI=' },
              { type: 'audio', data: 'AwQ=' },
            ],
          },
        ],
      })
    },
  })
  await api('settings', { ...localKey, provider: 'ollama', deviceVoice: 'google:Leda' })
  const sample = (speaker) =>
    fetch(base + '/api/speech', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-voxa': '1' },
      body: JSON.stringify({ speaker, text: 'Good morning.' }),
    })
  assert.equal((await sample('google:Puck')).status, 400)
  const r = await sample('google:Leda')
  assert.equal(r.headers.get('x-sample-rate'), '24000')
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3, 4])
  assert.equal(n, 1)
})
test('server blocks other origins, unmarked requests and database downloads', async (t) => {
  const { base } = await harness(t)
  assert.equal((await fetch(base + '/api/history')).status, 403)
  assert.equal(
    (await fetch(base + '/api/memory', { headers: { 'x-voxa': '1', origin: 'https://example.com' } })).status,
    403,
  )
  assert.equal((await fetch(base + '/data/voxa.sqlite')).status, 404)
})
test(
  'Gemini socket carries PCM, transcriptions, interruptions and prior memory',
  { timeout: 8000 },
  async (t) => {
    const remote = new EventEmitter()
    remote.readyState = 1
    const packets = []
    remote.send = (data) => {
      packets.push(JSON.parse(data))
      remote.emit('packet')
    }
    remote.close = () => {
      remote.readyState = 3
    }
    const { api, call } = await harness(t, {
      request: async () => Response.json(mockModels),
      connect: (url, options) => {
        assert.equal(options.headers['x-goog-api-key'], dummy)
        assert.ok(!url.includes(dummy))
        queueMicrotask(() => remote.emit('open'))
        return remote
      },
    })
    await api('settings', localKey)
    await api('memory', { text: 'I prefer simple words' })
    const configured = once(remote, 'packet')
    const { next, send, ws } = call()
    await configured
    assert.match(packets[0].setup.systemInstruction.parts[0].text, /simple words/)
    assert.equal(packets[0].setup.realtimeInputConfig.activityHandling, 'NO_INTERRUPTION')
    remote.emit('message', '{"setupComplete":{}}')
    assert.equal((await next()).type, 'ready')
    const received = once(remote, 'packet')
    const pcm = Buffer.from([1, 0, 2, 0])
    send(pcm)
    await received
    assert.deepEqual(packets.at(-1).realtimeInput.audio, {
      mimeType: 'audio/pcm;rate=16000',
      data: pcm.toString('base64'),
    })
    const from = (c) => remote.emit('message', JSON.stringify({ serverContent: c }))
    from({ inputTranscription: { text: 'Mera naam ' } })
    from({ inputTranscription: { text: 'Amit hai' } })
    from({
      modelTurn: {
        parts: [{ inlineData: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=24000' } }],
      },
      outputTranscription: { text: 'Hello Amit' },
    })
    from({ turnComplete: true })
    assert.equal((await next()).role, 'user')
    assert.equal((await next()).text, 'Mera naam Amit hai')
    assert.deepEqual(await next(), pcm)
    assert.equal((await next()).text, 'Hello Amit')
    assert.equal((await next()).message.role, 'user')
    assert.equal((await next()).message.role, 'assistant')
    assert.equal((await next()).type, 'done')
    from({ interrupted: true })
    assert.equal((await next()).type, 'interrupt')
    assert.ok((await api('memory')).items.some((i) => i.slot === 'name'))
    ws.close()
    await once(ws, 'close')
    const [saved] = await api('history')
    assert.equal(saved.size, 2)
    await api('history/' + saved.id, undefined, 'DELETE')
    assert.equal((await api('memory')).items.length, 1)
  },
)
test(
  'Ollama streams split UTF-8, omits thinking, injects recall, saves both turns',
  { timeout: 8000 },
  async (t) => {
    const { api, call } = await harness(t, {
      request: async (url, opts) => {
        if (url.endsWith('/tags')) return Response.json({ models: [{ name: 'local' }] })
        const body = JSON.parse(opts.body)
        assert.match(body.messages[0].content, /short replies/)
        assert.equal(body.model, 'local')
        const b = Buffer.from(
          '{"message":{"thinking":"skip"}}\n{"message":{"content":"नमस्ते "}}\n{"message":{"content":"जी"},"done":true}',
        )
        return new Response(
          new ReadableStream({
            start(c) {
              for (let i = 0; i < b.length; i += 5) c.enqueue(b.subarray(i, i + 5))
              c.close()
            },
          }),
        )
      },
    })
    await api('settings', { provider: 'ollama', ollama: 'local' })
    await api('memory', { text: 'I prefer short replies' })
    const { next, send, ws } = call()
    const { id } = await next()
    send({ type: 'text', text: 'Hello' })
    assert.equal((await next()).message.text, 'Hello')
    assert.equal((await next()).token, 'नमस्ते ')
    assert.equal((await next()).text, 'नमस्ते जी')
    assert.equal((await next()).message.role, 'assistant')
    assert.equal((await next()).type, 'done')
    ws.close()
    assert.deepEqual(
      (await api('history/' + id)).map((x) => x.text),
      ['Hello', 'नमस्ते जी'],
    )
  },
)
test('Vapi transcripts are saved and memory-off sessions do not train', { timeout: 6000 }, async (t) => {
  const { api, call } = await harness(t)
  await api('settings', {
    provider: 'vapi',
    publicKey: 'test-public',
    assistant: 'test-assistant',
    memory: false,
  })
  const { send, next, ws } = call()
  const { id } = await next()
  send({ type: 'transcript', role: 'user', text: 'I like cars' })
  send({ type: 'transcript', role: 'assistant', text: 'Okay' })
  await next()
  await next()
  assert.equal((await api('history/' + id)).length, 2)
  assert.equal((await api('memory')).profile.samples, 0)
  ws.close()
})
