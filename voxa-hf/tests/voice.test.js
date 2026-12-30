import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { googleSpeech } from '../src/speech.ts'
import { demoVoices, levelDemoVoice } from '../src/demo-voices.ts'
import { PhraseStream } from '../src/phrases.ts'
import { PhraseStream as DesktopStream } from '../../src/phrases.ts'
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
const hasPiper = ['en_US-amy-medium', 'hi_IN-priyamvada-medium', 'en_US-kristin-medium'].every((name) =>
  existsSync(new URL('vits-piper-' + name + '/' + name + '.onnx', desktop)),
)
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
test('Original voices keep the desktop phrasing and demo voices speak connected clauses', () => {
  const text = "Hey, it's good to hear from you. How's your day going so far?"
  function parts(Stream, voice) {
    const stream = new Stream()
    return [...text].flatMap((char) => stream.push(char, false, voice)).concat(stream.push('', true, voice))
  }
  for (const voice of ['maya', 'heart', 'bella', 'sarah', 'nicole', 'sky', 'amy', 'priyamvada', 'kristin'])
    assert.deepEqual(parts(PhraseStream, voice), parts(DesktopStream, voice))
  for (const voice of Object.keys(demoVoices))
    assert.deepEqual(parts(PhraseStream, voice), [
      "Hey, it's good to hear from you.",
      "How's your day going so far?",
    ])
})
test('Demo leveling protects peaks and preserves the relative volume of syllables', () => {
  const audio = Float32Array.of(0, 0.01, -0.02, 0.005)
  levelDemoVoice(audio)
  assert.deepEqual(audio, Float32Array.of(0, 0.02, -0.04, 0.01))
  const peak = new Float32Array(1000)
  peak[0] = -1.5
  levelDemoVoice(peak)
  assert.ok(Math.abs(peak[0] + 0.94) < 1e-6)
})
test('Kristin has a 30+ second public preview and the original private preview', async () => {
  const preview = (folder) => readFile(new URL('../' + folder + '/samples/kristin.wav', import.meta.url))
  const wav = await preview('dist-demo')
  assert.deepEqual(wav, await readFile(new URL('../demo-samples/kristin.wav', import.meta.url)))
  assert.deepEqual(await preview('dist'), await preview('public'))
  const seconds = wav.readUInt32LE(40) / wav.readUInt32LE(28)
  assert.ok(seconds >= 30)
  assert.equal(Math.round(seconds), 36)
  assert.ok(wav.subarray(-44100).some((byte) => byte !== 0))
})
test('Extra female styles and distinct previews ship only with the demo', async () => {
  const samples = new Set()
  for (const id of Object.keys(demoVoices)) {
    const wav = 'samples/' + id + '.wav'
    const bin = 'engines/' + id + '.bin'
    const asset = (folder, path) => new URL('../' + folder + '/' + path, import.meta.url)
    for (const name of [wav, bin]) assert.equal(existsSync(asset('dist', name)), false)
    const sample = await readFile(asset('dist-demo', wav))
    assert.equal(sample.toString('ascii', 0, 4), 'RIFF')
    assert.equal(sample.toString('ascii', 8, 12), 'WAVE')
    assert.equal(sample.readUInt32LE(24), 24000)
    assert.equal(sample.readUInt32LE(40), sample.length - 44)
    assert.ok(sample.length > 96044 && sample.subarray(44).some((b) => b !== 0))
    samples.add(createHash('sha256').update(sample).digest('hex'))
    const style = await readFile(asset('dist-demo', bin))
    assert.equal(style.length, 510 * 256 * 4)
    assert.deepEqual(style, await readFile(asset('node_modules/kokoro-js/voices', 'af_' + id + '.bin')))
  }
  assert.equal(samples.size, 6)
})
test('All nine shared previews and six shared Kokoro styles ship with the app', async () => {
  for (const voice of ['maya', 'heart', 'bella', 'sarah', 'nicole', 'sky', 'amy', 'priyamvada', 'kristin']) {
    const sample = await readFile(new URL('samples/' + voice + '.wav', root))
    assert.equal(sample.toString('ascii', 0, 4), 'RIFF')
    assert.equal(sample.toString('ascii', 8, 12), 'WAVE')
    assert.ok(sample.length > 44100)
    if (!['amy', 'priyamvada', 'kristin'].includes(voice)) {
      const style = await readFile(new URL('engines/' + voice + '.bin', root))
      assert.equal(style.length, 510 * 256 * 4)
      if (voice === 'sarah') {
        assert.equal(
          createHash('sha256').update(style).digest('hex'),
          '4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a',
        )
        assert.equal(
          createHash('sha256').update(sample).digest('hex'),
          '23aab399e0af10c86b92bb8ab7d140c88cc1e6f80bd80655ee7646235b34f008',
        )
      }
    }
  }
})
test(
  'All six Kokoro files match the installed desktop table',
  {
    skip: !existsSync(new URL('voxa-kokoro-styles-v1.bin', desktop)),
  },
  async () => {
    const styles = await readFile(new URL('../../runtime/voxa-kokoro-styles-v1.bin', import.meta.url))
    const size = 510 * 256 * 4
    const digest = (b) => createHash('sha256').update(b).digest('hex')
    for (const [name, idx] of Object.entries({
      maya: 11,
      heart: 3,
      bella: 2,
      sarah: 9,
      nicole: 6,
      sky: 10,
    })) {
      assert.equal(
        digest(await readFile(new URL('engines/' + name + '.bin', root))),
        digest(styles.subarray(idx * size, (idx + 1) * size)),
      )
    }
  },
)
