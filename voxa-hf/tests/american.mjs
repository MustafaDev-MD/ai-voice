// Run after npm run demo. The offline generator owns all long sample WAVs.
import { readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { demoVoices, baseVoice } from '../src/demo-voices.ts'
import { expressive, RiverTurn } from '../src/delivery.ts'
import { KokoroTTS } from 'kokoro-js'
import { env } from '@huggingface/transformers'
import assert from 'node:assert/strict'
const extras = Object.keys(demoVoices)
if (process.argv.includes('--demo-samples')) {
  const python = fileURLToPath(new URL('../../runtime/voice-python/Scripts/python.exe', import.meta.url))
  const script = fileURLToPath(new URL('../demo_samples.py', import.meta.url))
  execFileSync(python, [script, ...new Set(extras.map(baseVoice))], { stdio: 'inherit' })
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
async function speak(speaker, text, plan) {
  const res = await new Promise((resolve) => {
    global.postMessage = resolve
    global.onmessage({ data: { speaker, text, plan, id: 1 } })
  })
  assert.equal(res.error, undefined)
  assert.equal(res.rate, 24000)
  assert.ok(res.bytes.byteLength > 12000)
  console.log(speaker, plan?.mood ?? '', (res.bytes.byteLength / 48000).toFixed(2), 'seconds')
  return Buffer.from(res.bytes)
}

if (process.argv.includes('--expressive') || process.argv.includes('--demo-samples')) {
  // Exercise the same turn and worker code as a streaming call. Only assistant lines are spoken.
  const turns = [
    [
      'I got the job!',
      [
        'Wait, are you serious?',
        'You got the job!',
        "Oh, that's amazing!",
        "I'm so proud of you.",
        'Did they call you this morning?',
      ],
    ],
    [
      "I'm nervous about moving away from home.",
      [
        'Oh, I hear you.',
        'Moving away from everyone you love is a big step.',
        "It's okay to be excited and a little scared at the same time.",
        'Take a breath.',
        "You don't have to figure it all out tonight.",
        'Would it help if we made a little plan together?',
      ],
    ],
    [
      "Yes, and then let's celebrate!",
      [
        "And when you're ready, we're celebrating!",
        'You worked so hard for this.',
        'So, tell me, where are we going for dinner?',
      ],
    ],
  ]
  const parts = []
  for (const [user, lines] of turns) {
    const turn = new RiverTurn()
    turn.hear(user)
    for (const line of lines) parts.push(await speak(expressive, line, turn.phrase(line)))
  }
  const pcm = Buffer.concat(parts)
  assert.ok(pcm.length > 30 * 48000)
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(24000, 24)
  header.writeUInt32LE(48000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  await writeFile(
    new URL('../demo-samples/river-expressive.wav', import.meta.url),
    Buffer.concat([header, pcm]),
  )
  console.log('Sample duration', pcm.length / 48000)
} else {
  for (const speaker of all) await speak(speaker, 'Your coffee is ready.')
}
