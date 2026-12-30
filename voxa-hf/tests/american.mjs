// Run after npm run demo. The offline generator owns all long sample WAVs.
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { demoVoices } from '../src/demo-voices.ts'
import { KokoroTTS } from 'kokoro-js'
import { env } from '@huggingface/transformers'
import assert from 'node:assert/strict'
const extras = Object.keys(demoVoices)
if (process.argv.includes('--demo-samples')) {
  const python = fileURLToPath(new URL('../../runtime/voice-python/Scripts/python.exe', import.meta.url))
  const script = fileURLToPath(new URL('../demo_samples.py', import.meta.url))
  execFileSync(python, [script, ...extras], { stdio: 'inherit' })
  process.exit(0)
}
const root = new URL('../dist-demo/', import.meta.url)
const original = fetch
global.self = global
global.location = { origin: root.href.slice(0, -1) }
global.caches = { open: async () => undefined }
global.fetch = async (url, ...args) => {
  if (!String(url).startsWith('file:')) return original(url, ...args)
  return new Response(await readFile(new URL(url)))
}
const load = KokoroTTS.from_pretrained.bind(KokoroTTS)
KokoroTTS.from_pretrained = async (id, opts) => load(id, { ...opts, device: 'cpu' })
env.useBrowserCache = false
env.backends.onnx.wasm ??= {}
await import('../src/voice-worker.ts')
const all = ['maya', 'heart', 'bella', 'sarah', 'nicole', 'sky', ...extras]
const text = 'Your coffee is ready.'
for (const speaker of all) {
  const res = await new Promise((resolve) => {
    global.postMessage = resolve
    global.onmessage({ data: { speaker, text, id: 1 } })
  })
  assert.equal(res.error, undefined)
  assert.ok(res.bytes.byteLength > 24000)
  console.log(speaker, res.rate, (res.bytes.byteLength / (res.rate * 2)).toFixed(2), 'seconds')
}
