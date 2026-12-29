// Live PCM arrives in packets from one sample up to almost a second. Feed a
// single continuous 24 kHz stream to the browser's output resampler. Never
// resample or start a new audio device at individual packet boundaries.
class Playback extends AudioWorkletProcessor {
  constructor() {
    super()
    this.reset()
    this.port.onmessage = ({ data }) => {
      if (data.reset) return this.reset()
      if (data.end) {
        this.ended = true
        return
      }
      this.ended = false
      this.parts.push(data.samples)
      this.available += data.samples.length
      this.last = data.id
    }
  }
  reset() {
    this.parts = []
    this.offset = 0
    this.available = 0
    this.running = false
    this.waited = 0
    this.ended = false
    this.last = 0
    this.started = false
  }
  process(_inputs, outputs) {
    const out = outputs[0][0]
    if (!this.available) return true
    // A normal 140+ ms packet can play on arrival. Group tiny pieces first,
    // including the one-sample packet that can precede the first word.
    if (!this.running && !this.ended && this.available < 2400 && this.waited < 1920) {
      this.waited += out.length
      return true
    }
    this.running = true
    let i = 0
    while (i < out.length && this.available) {
      const part = this.parts[0]
      const n = Math.min(out.length - i, part.length - this.offset)
      const end = i + n
      for (; i < end; i++) {
        const value = part[this.offset++]
        out[i] = value / 32768
        if (!this.started && Math.abs(value) > 180) {
          this.started = true
          this.port.postMessage({ started: this.last })
        }
      }
      this.available -= n
      if (this.offset === part.length) {
        this.parts.shift()
        this.offset = 0
      }
    }
    if (!this.available) {
      this.port.postMessage({ drained: this.last })
      this.running = false
      this.waited = 0
      this.started = false
    }
    return true
  }
}
registerProcessor('voxa-playback', Playback)
