import { expressive } from './delivery.ts'
export const sharedVoiceNames = {
  maya: 'Maya',
  kristin: 'Kristin',
  amy: 'Amy',
  heart: 'Heart',
  bella: 'Bella',
  sarah: 'Sarah',
  nicole: 'Nicole',
  sky: 'Sky',
  priyamvada: 'Priyamvada',
}

// Extra US female Kokoro styles offered only by the public demo.
export const demoVoices = {
  [expressive]: { name: 'River Expressive', tone: 'Adaptive' },
  nova: { name: 'Nova', tone: 'Lively' },
  jessica: { name: 'Jessica', tone: 'Friendly' },
  river: { name: 'River', tone: 'Calm' },
  alloy: { name: 'Alloy', tone: 'Balanced' },
  aoede: { name: 'Aoede', tone: 'Airy' },
  kore: { name: 'Kore', tone: 'Direct' },
}

export const baseVoice = (id: string) => (id === expressive ? 'river' : id)

export function isDemoVoice(id: string): id is keyof typeof demoVoices {
  return Object.hasOwn(demoVoices, id)
}

// Use one gain for the whole utterance, keeping its natural variations and headroom.
export function levelDemoVoice(audio: Float32Array) {
  let peak = 0
  let energy = 0
  for (const value of audio) {
    peak = Math.max(peak, Math.abs(value))
    energy += value * value
  }
  if (!energy) return
  const rms = Math.sqrt(energy / audio.length)
  const gain = Math.min(2, 0.94 / peak, 0.08 / rms)
  for (let i = 0; i < audio.length; i++) audio[i] *= gain
}
