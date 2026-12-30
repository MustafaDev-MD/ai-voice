import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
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
const desktop = new URL('../../runtime/', import.meta.url)
const hasPiper = ['en_US-amy-medium', 'hi_IN-priyamvada-medium', 'en_US-kristin-medium'].every(name =>
  existsSync(new URL('vits-piper-' + name + '/' + name + '.onnx', desktop)))
test('Browser worker generates non-silent Piper audio in both languages', { skip: !hasPiper }, async () => {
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
      ['kristin', "Hey, it's good to hear from you. How's your day going so far?"],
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
test('Both apps use the same phrase boundaries', async () => {
  const file = (path) => readFile(new URL(path, import.meta.url), 'utf8').then(s => s.replaceAll('\r\n', '\n'))
  assert.equal(await file('../src/phrases.ts'), await file('../../src/phrases.ts'))
})
test('All nine previews and six Kokoro styles ship with the app', async () => {
  for (const voice of ['maya', 'heart', 'bella', 'sarah', 'nicole', 'sky', 'amy', 'priyamvada', 'kristin']) {
    const sample = await readFile(new URL('samples/' + voice + '.wav', root))
    assert.equal(sample.toString('ascii', 0, 4), 'RIFF')
    assert.equal(sample.toString('ascii', 8, 12), 'WAVE')
    assert.ok(sample.length > 44100)
    if (!['amy', 'priyamvada', 'kristin'].includes(voice)) {
      const style = await readFile(new URL('engines/' + voice + '.bin', root))
      assert.equal(style.length, 510 * 256 * 4)
      if (voice === 'sarah') {
        assert.equal(createHash('sha256').update(style).digest('hex'), '4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a')
        assert.equal(createHash('sha256').update(sample).digest('hex'), '23aab399e0af10c86b92bb8ab7d140c88cc1e6f80bd80655ee7646235b34f008')
      }
    }
  }
})
test('All six Kokoro files match the installed desktop table', {
  skip: !existsSync(new URL('voxa-kokoro-styles-v1.bin', desktop)),
}, async () => {
  const styles = await readFile(new URL('../../runtime/voxa-kokoro-styles-v1.bin', import.meta.url))
  const size = 510 * 256 * 4
  const digest = (b) => createHash('sha256').update(b).digest('hex')
  for (const [name, idx] of Object.entries({ maya: 11, heart: 3, bella: 2, sarah: 9, nicole: 6, sky: 10 })) {
    assert.equal(
      digest(await readFile(new URL('engines/' + name + '.bin', root))),
      digest(styles.subarray(idx * size, (idx + 1) * size)),
    )
  }
})
