import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { googleSpeech } from '../src/speech.ts'
import { createHash } from 'node:crypto'
const root = new URL('../public/', import.meta.url)
test('Gemini TTS preserves every chunk and passes the selected voice', async () => {
  const before = global.fetch
  try {
    global.fetch = async (url, opts) => {
      const payload = JSON.parse(opts.body)
      assert.equal(payload.generation_config.speech_config[0].voice, 'Leda')
      assert.equal(payload.store, false)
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
    }
    const sound = await googleSpeech('Morning', 'Leda', 'mock')
    assert.deepEqual([...new Uint8Array(sound.bytes)], [1, 2, 3, 4])
  } finally {
    global.fetch = before
  }
})
test('Browser worker generates non-silent Piper audio in both languages', async () => {
  global.self = global
  global.require = createRequire(import.meta.url)
  global.__dirname = fileURLToPath(root) + 'engines'
  global.location = { origin: root.href.slice(0, -1) }
  global.caches = { open: async () => undefined }
  const before = global.fetch
  global.fetch = async (path) => {
    const source = String(path)
    if (source.startsWith('file:')) return new Response(await readFile(new URL(source)))
    if (source.endsWith('.onnx')) {
      const filename = source.split('/').pop()
      return new Response(
        await readFile(
          new URL(
            '../../runtime/vits-piper-' + filename.replace('.onnx', '') + '/' + filename,
            import.meta.url,
          ),
        ),
      )
    }
    throw Error('unexpected network fetch')
  }
  try {
    await import('../src/voice-worker.ts')
    for (const [speaker, text] of [
      ['amy', 'Good morning. Your coffee is ready.'],
      ['priyamvada', 'नमस्ते। आज आप कैसे हैं?'],
    ]) {
      const res = await new Promise((resolve) => {
        global.postMessage = resolve
        global.onmessage({ data: { speaker, text, id: 1 } })
      })
      assert.equal(res.error, undefined)
      assert.equal(res.rate, 22050)
      assert.ok(res.bytes.byteLength > 22050)
      console.log(speaker, (res.bytes.byteLength / (res.rate * 2)).toFixed(2), 'seconds')
    }
  } finally {
    global.fetch = before
  }
})
test('All four US voice files match the desktop table', async () => {
  const styles = await readFile(new URL('../../runtime/voxa-kokoro-styles-v1.bin', import.meta.url))
  const size = 510 * 256 * 4
  const digest = (b) => createHash('sha256').update(b).digest('hex')
  for (const [name, idx] of Object.entries({ maya: 11, heart: 3, bella: 2, sarah: 9 })) {
    assert.equal(
      digest(await readFile(new URL('engines/' + name + '.bin', root))),
      digest(styles.subarray(idx * size, (idx + 1) * size)),
    )
  }
})
