import type { Delivery } from './delivery.ts'

// Kokoro renders 24 kHz mono. Estimate pitch every 10 ms on a low-pass, 8 kHz copy.
// A weak periodic match is a consonant or breath. Pass it through unchanged.
const hop = 240
function pitchPeriods(x: Float32Array) {
  const y = new Float32Array(Math.floor(x.length / 3))
  for (let i = 0; i < y.length; i++) y[i] = (x[i * 3] + x[i * 3 + 1] + x[i * 3 + 2]) / 3
  const periods = new Float32Array(Math.floor(x.length / hop))
  const scores = new Float32Array(84)
  for (let frame = 2; frame < periods.length - 2; frame++) {
    const mid = frame * 80
    let best = 0
    for (let lag = 18; lag <= 83; lag++) {
      const start = mid - 84 - Math.floor(lag / 2)
      let dot = 0,
        energy = 0
      for (let i = start; i < start + 168; i++) {
        const a = y[i],
          b = y[i + lag]
        dot += a * b
        energy += a * a + b * b
      }
      scores[lag] = (2 * dot) / (energy + 0.003)
      best = Math.max(best, scores[lag])
    }
    if (best < 0.64) continue
    // Prefer the first strong peak to avoid tracking a multiple of the fundamental.
    for (let k = 19; k <= 82; k++) {
      const a = scores[k - 1],
        b = scores[k],
        c = scores[k + 1]
      if (b >= best * 0.91 && b > a && b >= c) {
        periods[frame] = 3 * (k + (0.5 * (a - c)) / (a - 2 * b + c))
        break
      }
    }
  }
  return periods
}

const bell = (distance: number) => Math.exp(-0.5 * distance * distance)
const clamp = (x: number) => Math.max(0, Math.min(1, x))

// Time-domain pitch-synchronous overlap-add. Move whole glottal periods while keeping
// the original vocal tract timbre, consonants and total word lengths.
export function intonate(x: Float32Array, plan: Delivery) {
  if (plan.mood === 'neutral') return x
  const periods = pitchPeriods(x)
  const first = periods.findIndex((p) => p > 0) * hop
  if (first < 0) return x
  let last = periods.length - 1
  while (!periods[last]) last--
  const span = Math.max(hop, last * hop - first)
  const width = Math.min(3600, Math.max(1350, span * 0.075))
  const target = first + plan.stressed * span
  let focus = target,
    best = 0
  // Align the predicted stressed word to a nearby strong vowel, avoiding gaps.
  for (let f = 0; f < periods.length; f++) {
    if (!periods[f]) continue
    const center = f * hop
    let energy = 0
    for (let i = center - hop; i < center + hop; i++) energy += x[i] ** 2
    const score = Math.sqrt(energy) * bell((center - target) / width)
    if (score > best) {
      focus = center
      best = score
    }
  }
  const out = new Float32Array(x.length)
  const weights = new Float32Array(x.length)
  const tail = Math.min(8500, span * 0.38)
  for (let f = 0; f < periods.length;) {
    if (!periods[f]) {
      f++
      continue
    }
    const start = f
    while (++f < periods.length && periods[f] && Math.abs(periods[f] / periods[f - 1] - 1) < 0.3) {}
    if (f - start < 3) continue
    const left = start * hop,
      right = (f - 1) * hop
    const periodAt = (p: number) => {
      const frame = Math.min(f - 1, Math.max(start, Math.floor(p / hop)))
      const next = Math.min(f - 1, frame + 1)
      return periods[frame] + (periods[next] - periods[frame]) * (p / hop - frame)
    }
    let source = left
    for (let dest = left; dest <= right;) {
      while (source + periodAt(source) / 2 < dest) source += periodAt(source)
      const radius = Math.round(periodAt(source))
      const at = Math.round(dest),
        from = Math.round(source)
      const fade = clamp(Math.min(dest - left, right - dest) / (hop * 1.3))
      for (let j = -radius; j <= radius; j++) {
        const weight = 0.5 + 0.5 * Math.cos((Math.PI * j) / radius)
        out[at + j] += weight * (x[at + j] + fade * (x[from + j] - x[at + j]))
        weights[at + j] += weight
      }
      const lift = plan.accent * bell((dest - focus) / width)
      const end = clamp((dest - (first + span - tail)) / tail)
      // The onset follows the intent: a fast warning, an upward reaction or a softer landing.
      const time = clamp((dest - first) / span)
      const onset = plan.mood === 'urgent' ? 1.35 : plan.mood === 'surprised' ? 1.65 : 0
      const arc =
        plan.mood === 'happy' ? 0.8 * Math.sin(time * Math.PI) : plan.mood === 'concerned' ? -0.55 * time : 0
      const semitones = Math.max(
        -2.4,
        Math.min(3.3, plan.base + onset * (1 - time) ** 4 + arc + lift + plan.end * end * end),
      )
      dest += periodAt(dest) * 2 ** (-semitones / 12)
    }
  }
  let peak = 0
  for (let i = 0; i < x.length; i++) {
    const v = weights[i] > 0.001 ? out[i] / weights[i] : x[i]
    const emphasis = 1 + 0.16 * plan.accent * bell((i - focus) / width)
    const time = clamp((i - first) / span)
    const shape =
      plan.mood === 'gentle' || plan.mood === 'concerned'
        ? 1 - 0.21 * time
        : plan.mood === 'urgent'
          ? 1.12 - 0.14 * time
          : plan.mood === 'happy'
            ? 0.96 + 0.12 * Math.sin(time * Math.PI)
            : 1
    out[i] = v * plan.level * emphasis * shape
    peak = Math.max(peak, Math.abs(out[i]))
  }
  if (peak > 0.96) {
    for (let i = 0; i < out.length; i++) out[i] *= 0.96 / peak
  }
  // Replace only sustained, near-silent model padding. Retain the full consonant tail.
  let begin = 0,
    end = out.length
  while (begin < first && Math.abs(out[begin]) < 0.0004) begin++
  while (end > last * hop && Math.abs(out[end - 1]) < 0.0004) end--
  begin = Math.max(0, begin - 1200)
  const spoken = out.subarray(begin, Math.min(out.length, end + 1920))
  const result = new Float32Array(end - begin + Math.max(1920, Math.round(plan.pause * 24)))
  result.set(spoken)
  return result
}
