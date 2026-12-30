// Run after npm run demo. The offline generator owns all long sample WAVs.
import { readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { demoVoices, baseVoice } from '../src/demo-voices.ts'
import { PhraseStream } from '../src/phrases.ts'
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
        'No way!',
        'You got the job!',
        "Oh my gosh, I'm so happy for you!",
        'All those late nights finally paid off!',
        'When do you start?',
      ],
    ],
    [
      "I'm running late. My train leaves in a minute!",
      ['Quick, grab your bag!', 'Go straight through those doors.', 'The train is on your left!'],
    ],
    [
      'I lost my dog yesterday. I miss him.',
      [
        "Oh, I'm so sorry.",
        'I know how much he meant to you.',
        'That little face was the first thing you saw every morning.',
        "It's okay to miss him.",
        'Take your time.',
        "I'm right here with you.",
        "You can tell me about him whenever you're ready.",
      ],
    ],
    [
      "Guess what? I'm coming home for my birthday!",
      [
        'Wait, are you serious?',
        "You're coming home?",
        "That's the best news I've heard all week!",
        "I can't wait to see you!",
      ],
    ],
  ]
  const parts = []
  const breaks = []
  for (const [user, lines] of turns) {
    const turn = new RiverTurn()
    turn.hear(user)
    const stream = new PhraseStream()
    if (parts.length) parts.push(Buffer.alloc(48000 * 0.36))
    breaks.push(parts.reduce((sum, part) => sum + part.length, 0) / 48000)
    for (const line of lines) {
      for (const phrase of stream.push(line, true, expressive))
        parts.push(await speak(expressive, phrase, turn.phrase(phrase)))
    }
  }
  console.log('Scene starts', breaks)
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
  const cues = turns.map(([text], i) => ({ at: Number(breaks[i].toFixed(3)), text }))
  await writeFile(
    new URL('../demo-samples/river-scenes.json', import.meta.url),
    JSON.stringify(cues, null, 2) + '\n',
  )
} else {
  for (const speaker of all) await speak(speaker, 'Your coffee is ready.')
}
