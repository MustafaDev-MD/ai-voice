// One 20 ms packet of mono 16-bit PCM at a time. The microphone context runs at 16 kHz.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.data = new Int16Array(320)
    this.index = 0
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (input)
      for (let i = 0; i < input.length; i++) {
        this.data[this.index++] = Math.round(Math.max(-1, Math.min(1, input[i])) * 32767)
        if (this.index === this.data.length) {
          this.port.postMessage(this.data.buffer, [this.data.buffer])
          this.data = new Int16Array(320)
          this.index = 0
        }
      }
    return true
  }
}
registerProcessor('voxa-capture', Capture)
