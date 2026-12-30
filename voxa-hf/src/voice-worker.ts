// Keep inference and phonemization away from the UI and audio scheduling thread.
import * as ort from 'onnxruntime-web/wasm'
import { baseVoice, isDemoVoice, levelDemoVoice } from './demo-voices.ts'
import { delivery, expressive, riverStyle, type Delivery } from './delivery.ts'
import { intonate } from './intonation.ts'
const assets = location.origin + '/engines/'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = assets
const piper: Record<string, { code: string; lang: string }> = {
  amy: { code: 'en/en_US/amy/medium/en_US-amy-medium', lang: 'en-us' },
  kristin: { code: 'en/en_US/kristin/medium/en_US-kristin-medium', lang: 'en-us' },
  priyamvada: { code: 'hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium', lang: 'hi' },
}
async function download(url: string) {
  const cache = await globalThis.caches?.open('voxa-speech-v1').catch(() => undefined)
  const saved = await cache?.match(url)
  if (saved) return saved.arrayBuffer()
  const r = await fetch(url)
  if (!r.ok) throw Error('Voice file unavailable')
  if (cache) await cache.put(url, r.clone()).catch(() => {})
  return r.arrayBuffer()
}
let last = '',
  session: ort.InferenceSession | undefined
let kokoro: any
const styles = new Map<string, Float32Array>()
async function loadStyle(id: string) {
  if (styles.has(id)) return
  const data = new Float32Array(await download(assets + id + '.bin'))
  if (data.length !== 510 * 256) throw Error('Invalid style')
  styles.set(id, data)
}
async function american(text: string, speaker: string, plan?: Delivery) {
  if (!kokoro) {
    const { KokoroTTS } = await import('kokoro-js')
    const { env } = await import('@huggingface/transformers')
    env.allowLocalModels = false
    env.backends.onnx.wasm!.numThreads = 1
    kokoro = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
      dtype: 'q8',
      device: 'wasm',
    })
  }
  await Promise.all([
    loadStyle(speaker),
    // Offline use can still fall back to the cached River row with the right pace and contour.
    ...Object.keys(plan?.rhythm ?? {}).map((id) => loadStyle(id).catch(() => {})),
  ])
  const style = styles.get(speaker)!
  // Reuse Kokoro's own English tokenizer with the desktop voice table, including Maya.
  kokoro.generate_from_ids = async (ids: any) => {
    const start = 256 * Math.min(509, Math.max(0, ids.dims.at(-1) - 2))
    const Tensor = ids.constructor
    const out = await kokoro.model({
      input_ids: ids,
      style: new Tensor(
        'float32',
        plan ? riverStyle(style, start, plan, styles) : style.slice(start, start + 256),
        [1, 256],
      ),
      speed: new Tensor(
        'float32',
        [plan?.speed ?? (speaker === 'maya' ? 1.04 : speaker === 'nicole' ? 0.98 : 1)],
        [1],
      ),
    })
    return out.waveform.data as Float32Array
  }
  if (isDemoVoice(speaker) || ['maya', 'nicole', 'sky'].includes(speaker))
    text = text.replace(/\bVoxa\b/gi, 'Vocksa')
  return (await kokoro.generate(text, {
    voice: 'af_heart',
  })) as Float32Array
}
let wasm: ArrayBuffer | undefined, data: ArrayBuffer | undefined
async function phonemes(text: string, lang: string) {
  const url = assets + 'piper.mjs'
  const { default: create } = await import(/* @vite-ignore */ url)
  if (!wasm || !data)
    [wasm, data] = await Promise.all([
      download(assets + 'piper_phonemize.wasm'),
      download(assets + 'piper_phonemize.data'),
    ])
  const segments: number[][] = []
  const mod = await create({
    noInitialRun: true,
    wasmBinary: new Uint8Array(wasm),
    getPreloadedPackage: () => data!.slice(0),
    print: (s: string) => {
      const ids = JSON.parse(s).phoneme_ids
      if (ids?.length) segments.push(ids)
    },
    printErr: () => {},
    locateFile: (name: string) => assets + name,
  })
  mod.callMain(['-l', lang, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data'])
  if (!segments.length) throw Error('No phonemes')
  return segments
}
async function fast(text: string, speaker: string) {
  const { code, lang } = piper[speaker]
  if (speaker === 'kristin') text = text.replace(/\bVoxa\b/gi, 'Vocksa')
  if (lang === 'hi') text = text.replace(/\bVoxa\b/gi, 'वॉक्सा')
  const [segments] = await Promise.all([
    phonemes(text, lang),
    (async () => {
      if (session && speaker === last) return
      const bytes = await download(
        'https://huggingface.co/rhasspy/piper-voices/resolve/main/' + code + '.onnx',
      )
      if (session) await session.release()
      session = undefined
      session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] })
      last = speaker
    })(),
  ])
  const chunks: Float32Array[] = []
  for (const ids of segments) {
    const outputs = await session!.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(0.667, lang === 'hi' ? 1 / 1.03 : 1, 0.8), [3]),
    })
    chunks.push(outputs[session!.outputNames[0]].data as Float32Array)
  }
  const result = new Float32Array(chunks.reduce((n, x) => n + x.length, 0))
  let i = 0
  for (const chunk of chunks) {
    result.set(chunk, i)
    i += chunk.length
  }
  return result
}
let queue = Promise.resolve()
self.onmessage = ({ data: { id, text, speaker, plan } }) => {
  queue = queue.then(async () => {
    try {
      const quick = Object.hasOwn(piper, speaker)
      const direction = speaker === expressive ? (plan ?? delivery(text)) : undefined
      let audio = await (quick ? fast(text, speaker) : american(text, baseVoice(speaker), direction))
      if (!audio?.length || !audio.some((v) => Math.abs(v) > 0.0006)) throw Error('Empty audio')
      if (isDemoVoice(speaker)) levelDemoVoice(audio)
      if (direction) audio = intonate(audio, direction)
      const pcm = Int16Array.from(audio, (v) => Math.min(1, Math.max(-1, v)) * 32767)
      ;(self as any).postMessage({ id, rate: quick ? 22050 : 24000, bytes: pcm.buffer }, [pcm.buffer])
    } catch {
      self.postMessage({ id, error: 'Could not load this voice. Check the connection and available memory.' })
    }
  })
}
