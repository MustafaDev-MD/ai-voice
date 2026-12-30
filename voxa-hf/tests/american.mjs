// Run after npm run demo, or use --demo-samples to regenerate just the six demo WAVs.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { demoVoices, isDemoVoice } from '../src/demo-voices.ts'
import { KokoroTTS } from 'kokoro-js'
import { env } from '@huggingface/transformers'
import assert from 'node:assert/strict'
const previews = process.argv.includes('--demo-samples')
const root = new URL('../dist-demo/', import.meta.url)
const output = new URL('../demo-samples/', import.meta.url)
if (previews) await mkdir(output, { recursive: true })
const original = fetch
global.self = global
global.location = { origin: root.href.slice(0, -1) }
global.caches = { open: async () => undefined }
global.fetch = async (url, ...args) => {
  if (!String(url).startsWith('file:')) return original(url, ...args)
  let path = new URL(url)
  if (previews) {
    const id = path.pathname
      .split('/')
      .pop()
      .replace(/\.bin$/, '')
    assert.ok(isDemoVoice(id))
    path = new URL('../node_modules/kokoro-js/voices/af_' + id + '.bin', import.meta.url)
  }
  return new Response(await readFile(path))
}
const load = KokoroTTS.from_pretrained.bind(KokoroTTS)
KokoroTTS.from_pretrained = async (id, opts) => load(id, { ...opts, device: 'cpu' })
env.useBrowserCache = false
env.backends.onnx.wasm ??= {}
await import('../src/voice-worker.ts')
const extras = Object.keys(demoVoices)
const all = ['maya', 'heart', 'bella', 'sarah', 'nicole', 'sky', ...extras]
const text = previews
  ? "Hey, it's good to hear from you. How's your day going so far?"
  : 'Your coffee is ready.'
for (const speaker of previews ? extras : all) {
  const res = await new Promise((resolve) => {
    global.postMessage = resolve
    global.onmessage({ data: { speaker, text, id: 1 } })
  })
  assert.equal(res.error, undefined)
  assert.ok(res.bytes.byteLength > 24000)
  if (previews) {
    const pcm = Buffer.from(res.bytes)
    const header = Buffer.alloc(44)
    header.write('RIFF')
    header.writeUInt32LE(36 + pcm.length, 4)
    header.write('WAVEfmt ', 8)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(1, 22)
    header.writeUInt32LE(res.rate, 24)
    header.writeUInt32LE(res.rate * 2, 28)
    header.writeUInt16LE(2, 32)
    header.writeUInt16LE(16, 34)
    header.write('data', 36)
    header.writeUInt32LE(pcm.length, 40)
    await writeFile(new URL(speaker + '.wav', output), Buffer.concat([header, pcm]))
  }
  console.log(speaker, res.rate, (res.bytes.byteLength / (res.rate * 2)).toFixed(2), 'seconds')
}
