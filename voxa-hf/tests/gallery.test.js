import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import 'fake-indexeddb/auto'
import { demoVoices } from '../src/demo-voices.ts'

for (const mode of ['demo', 'production']) {
  test(mode + ' gallery and voice routing agree', async () => {
    const server = await createServer({
      mode,
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    })
    try {
      const { VoiceGallery } = await server.ssrLoadModule('/src/VoiceGallery.tsx')
      const { localNames, localVoice, voiceName } = await server.ssrLoadModule('/src/shared.ts')
      const cfg = { provider: 'ollama', deviceVoice: 'voxa:sarah', localSpeech: true }
      const html = renderToStaticMarkup(createElement(VoiceGallery, { cfg }))
      const count = mode === 'demo' ? 15 : 9
      assert.equal(Object.keys(localNames).length, count)
      assert.equal((html.match(/aria-pressed=/g) || []).length, count)
      assert.match(html, /Use Sarah/)
      assert.equal(html.includes('36s'), mode === 'demo')
      if (mode === 'demo') assert.ok(html.indexOf('Kristin') < html.indexOf('Nova'))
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
