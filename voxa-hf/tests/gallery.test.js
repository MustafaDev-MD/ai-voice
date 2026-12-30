import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import 'fake-indexeddb/auto'
import { demoVoices } from '../src/demo-voices.ts'
import { expressive } from '../src/delivery.ts'

test('Typed and spoken turns reach the speech queue with the right tone, without altering River', async () => {
  const server = await createServer({
    mode: 'demo',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  const original = global.Worker
  const posts = []
  global.Worker = class {
    postMessage(packet) {
      posts.push(packet)
      this.onmessage({ data: { id: packet.id, bytes: new ArrayBuffer(100), rate: 24000 } })
    }
  }
  try {
    const { Call } = await server.ssrLoadModule('/src/call.ts')
    const events = { partial() {}, phase() {}, latency() {} }
    for (const provider of ['ollama', 'gemini']) {
      for (const voice of [expressive, 'river']) {
        const cfg = { provider, deviceVoice: 'voxa:' + voice, geminiPlayback: voice, localSpeech: true }
        const call = new Call(cfg, events, true, false)
        call.ready = true
        for (const [input, mood] of [
          ['I got the job!', 'happy'],
          ['I lost my job.', 'concerned'],
        ]) {
          if (provider === 'gemini' && mood === 'concerned')
            call.receive({ type: 'partial', role: 'user', text: input })
          else call.text(input)
          let text = ''
          for (const token of ['Tell me wh', 'at happened. ', 'Are you ', 'ready?']) {
            text += token
            call.receive({
              type: 'partial',
              role: 'assistant',
              text,
              token: provider === 'ollama' ? token : undefined,
            })
          }
          call.receive({ type: 'done' })
          await call.speechRequests
          const sent = posts.splice(0)
          assert.deepEqual(
            sent.map((p) => p.text),
            ['Tell me what happened.', 'Are you ready?'],
          )
          assert.ok(sent.every((p) => p.speaker === voice))
          assert.equal(sent[0].plan?.mood, voice === expressive ? mood : undefined)
          if (voice === expressive) assert.ok(sent[1].plan.end > sent[0].plan.end)
        }
      }
    }
  } finally {
    global.Worker = original
    await server.close()
  }
})

for (const mode of ['demo', 'production']) {
  test(mode + ' gallery and voice routing agree', async () => {
    const server = await createServer({
      mode,
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    })
    try {
      const { VoiceGallery } = await server.ssrLoadModule('/src/VoiceGallery.tsx')
      const { localNames, localVoice, voiceName, previewDuration, extendedPreview } =
        await server.ssrLoadModule('/src/shared.ts')
      const cfg = { provider: 'ollama', deviceVoice: 'voxa:sarah', localSpeech: true }
      const html = renderToStaticMarkup(createElement(VoiceGallery, { cfg }))
      const count = mode === 'demo' ? 16 : 9
      assert.equal(Object.keys(localNames).length, count)
      assert.equal((html.match(/aria-pressed=/g) || []).length, count)
      assert.match(html, /Use Sarah/)
      assert.equal((html.match(/class="voice-duration"/g) || []).length, mode === 'demo' ? 16 : 0)
      for (const id of Object.keys(localNames)) {
        if (mode === 'demo') {
          assert.ok(previewDuration(id) > 30)
          assert.ok(extendedPreview(id).startsWith('/samples/' + id + '.wav?v='))
        } else {
          assert.equal(extendedPreview(id), '')
          assert.equal(previewDuration(id), 0)
        }
      }
      assert.equal(extendedPreview('google:Leda'), '')
      if (mode === 'demo') {
        assert.ok(html.indexOf('River Expressive') < html.indexOf('<strong>River</strong>'))
        assert.ok(html.indexOf('Kristin') < html.indexOf('Nova'))
      }
      for (const [id, { name }] of Object.entries(demoVoices)) {
        assert.equal(html.includes('<strong>' + name + '</strong>'), mode === 'demo')
        assert.equal(Object.hasOwn(localNames, id), mode === 'demo')
        if (mode !== 'demo') continue
        for (const provider of ['gemini', 'ollama']) {
          const settings = { ...cfg, provider, deviceVoice: 'voxa:' + id, geminiPlayback: id }
          assert.equal(localVoice(settings), id)
          assert.equal(voiceName(settings), name)
        }
      }
    } finally {
      await server.close()
    }
  })
}
