import type { Config, Message } from './shared'
import { localVoice, speechPCM, isFemaleBrowserVoice } from './shared.ts'
import { PhraseStream } from './phrases.ts'
import { expressive, RiverTurn } from './delivery.ts'
import { SpeechBoundary } from './boundary.ts'
import { OnlineCall } from './online'
import { savannahCall, creditError, outOfCredits } from './savannah.ts'
import type Vapi from '@vapi-ai/web'

export type Phase = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'muted'
type Events = {
  phase: (phase: Phase) => void
  level: (v: number) => void
  close: (error?: string) => void
  partial: (role: Message['role'], text: string) => void
  message: (m: Message) => void
  latency: (ms: number | null) => void
}
const stopTracks = (stream?: MediaStream) => stream?.getTracks().forEach((t) => t.stop())
function volume(pcm: Int16Array) {
  let sum = 0
  for (let i = 0; i < pcm.length; i += 8) sum += pcm[i] ** 2
  return Math.min(1, Math.sqrt((sum * 8) / pcm.length) / 3600)
}

export class Call {
  private socket?: OnlineCall
  private mic?: MediaStream
  private recorder?: AudioContext
  private player?: AudioContext
  private gain?: GainNode
  private output?: AudioWorkletNode
  private lastPacket = 0
  private pendingPCM = false
  private responding = false
  private closing = ''
  private tailTimer?: number
  private startedAt?: number
  private boundary = new SpeechBoundary()
  private preRoll: ArrayBuffer[] = []
  private sources = new Set<AudioBufferSourceNode>()
  private until = 0
  private recognizer: any
  private restart?: number
  private vapi?: Vapi
  private silentInput?: MediaStreamAudioDestinationNode
  private phrases = new PhraseStream()
  private river = new RiverTurn()
  private googleText = ''
  private ignoreReply = false
  private transcriptLength = 0
  private echoUntil = 0
  private speechRequests = Promise.resolve()
  private speechAbort = new AbortController()
  private queued = 0
  private generation = 0
  private finished = false
  private ready = false
  private busy = false
  private speaking = false
  private muted = false
  private typedPending = false
  private sound: boolean
  private startText = ''
  private cfg: Config
  private events: Events
  private voice: boolean
  constructor(cfg: Config, events: Events, sound: boolean, voice: boolean) {
    this.cfg = cfg
    this.events = events
    this.voice = voice
    this.sound = sound
    this.muted = !voice
  }
  private phase() {
    if (!this.finished)
      this.events.phase(
        !this.ready
          ? 'connecting'
          : this.speaking
            ? 'speaking'
            : this.busy
              ? 'thinking'
              : this.muted
                ? 'muted'
                : 'listening',
      )
  }
  async start(text = '') {
    this.startText = text
    if (text) this.startedAt = performance.now()
    this.phase()
    try {
      if (this.cfg.provider === 'vapi' && !this.voice) {
        // A real silent audio track lets WebRTC join without opening a mic.
        this.recorder = new AudioContext()
        this.silentInput = this.recorder.createMediaStreamDestination()
        await this.recorder.resume()
      }
      if (this.cfg.provider === 'gemini' || localVoice(this.cfg)) {
        const native = this.cfg.provider === 'gemini' && !localVoice(this.cfg)
        this.player = new AudioContext({ latencyHint: 'interactive', ...(native && { sampleRate: 24000 }) })
        this.gain = this.player.createGain()
        this.gain.connect(this.player.destination)
        this.setSound(this.sound)
        await Promise.all([
          this.player.resume(),
          native && this.prepareOutput(this.player),
          this.voice && this.cfg.provider === 'gemini' && this.capture(),
        ])
      }
      if (this.cfg.provider === 'ollama' && this.voice) this.prepareRecognition()
      if (this.finished) return
      const ws = (this.socket = new OnlineCall(this.cfg))
      ws.binaryType = 'arraybuffer'
      ws.onmessage = (e) => {
        if (this.finished || this.closing) return
        if (typeof e.data === 'string') this.receive(JSON.parse(e.data))
        else if (!this.ignoreReply && !localVoice(this.cfg)) {
          this.responding = true
          this.play(e.data)
        }
      }
      ws.onclose = () => this.drain('The connection closed. Please start again.')
      ws.onerror = () => this.drain('Could not reach the local server.')
    } catch (e) {
      this.end(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser, then try again.'
          : e instanceof DOMException
            ? 'Microphone unavailable. Check your input device or use the keyboard.'
            : (e as Error).message,
      )
    }
  }
  private send(packet: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(packet))
  }
  private async prepareOutput(ctx: AudioContext) {
    if (!ctx.audioWorklet || ctx.sampleRate !== 24000) return
    try {
      await ctx.audioWorklet.addModule('/playback.js')
      if (this.finished) return
      const output = new AudioWorkletNode(ctx, 'voxa-playback', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      })
      output.connect(this.gain!)
      output.port.onmessage = ({ data }) => {
        if (this.finished || !this.pendingPCM) return
        if (data.started) this.firstSound()
        if (data.drained === this.lastPacket) {
          this.pendingPCM = false
          this.settle()
        }
      }
      output.onprocessorerror = () => {
        output.disconnect()
        this.output = undefined
        this.pendingPCM = false
        this.settle()
      }
      this.output = output
    } catch {
      // Browsers without worklet support use the AudioBuffer scheduler below.
    }
  }
  private firstSound(extra = 0) {
    if (this.startedAt === undefined || !this.sound) return
    const latency = performance.now() - this.startedAt + extra + this.outputDelay()
    this.startedAt = undefined
    this.events.latency(Math.round(latency))
  }
  private outputDelay() {
    return ((this.player?.outputLatency || 0) + (this.player?.baseLatency || 0)) * 1000
  }
  // Finishing a provider turn and physically finishing playback are independent.
  // Stay in speaking mode through network pauses and wait for both signals.
  private settle() {
    if (this.finished || this.pendingPCM || this.sources.size || this.queued || this.responding) return
    if (this.speaking) this.echoUntil = performance.now() + this.outputDelay() + 110
    this.speaking = false
    if (this.closing) {
      clearTimeout(this.tailTimer)
      const remaining = this.echoUntil - performance.now()
      if (remaining > 0) this.tailTimer = window.setTimeout(() => this.end(this.closing), remaining)
      else this.end(this.closing)
      return
    }
    this.phase()
    this.listen()
  }
  private finishOutput() {
    if (!this.ignoreReply && (this.cfg.provider === 'ollama' || localVoice(this.cfg)) && this.sound)
      this.speak('', true)
    this.output?.port.postMessage({ end: true })
    this.typedPending = false
    this.responding = false
    this.transcriptLength = 0
    this.river.reset()
    this.busy = false
    this.boundary.reset()
    this.settle()
  }
  private drain(error: string) {
    if (this.finished || this.closing) return
    this.closing = error
    stopTracks(this.mic)
    this.recognizer?.abort()
    this.finishOutput()
  }
  private receive(data: any) {
    switch (data.type) {
      case 'loading':
        this.events.partial('assistant', data.text)
        break
      case 'ready':
        if (data.provider !== this.cfg.provider)
          return this.end('Settings changed in another window. Refresh this page.')
        if (data.provider === 'vapi') {
          void this.startVapi(data.context)
          return
        }
        this.ready = true
        this.phase()
        for (const packet of this.preRoll) this.socket?.send(packet)
        this.preRoll = []
        if (this.startText) this.text(this.startText, true)
        else this.listen()
        break
      case 'error':
        this.drain(data.message)
        break
      case 'message':
        this.events.message(data.message)
        break
      case 'partial':
        this.events.partial(data.role, data.text)
        if (data.role === 'user' && localVoice(this.cfg) === expressive) this.river.hear(data.text)
        if (this.ignoreReply) break
        if (data.role === 'assistant') this.responding = true
        this.busy = true
        this.phase()
        if (data.token && this.sound) this.speak(data.token)
        if (this.cfg.provider === 'gemini' && localVoice(this.cfg) && data.role === 'assistant') {
          const fresh = data.text.slice(this.transcriptLength)
          this.transcriptLength = data.text.length
          if (this.sound && fresh) this.speak(fresh)
        }
        break
      case 'interrupt':
        // The provider may have already sent a full sentence. Only an explicit
        // Stop reply should discard samples that the user has yet to hear.
        this.finishOutput()
        this.ignoreReply = false
        break
      case 'done':
        this.finishOutput()
        this.ignoreReply = false
        break
    }
  }
  text(raw: string, initial = false) {
    const text = raw.trim()
    if (!this.ready || !text || this.finished || this.closing) return
    if (!initial) this.startedAt = performance.now()
    this.events.latency(null)
    this.boundary.reset()
    if (this.cfg.provider === 'vapi') {
      this.busy = true
      this.phase()
      this.vapi?.setMuted(true)
      this.vapi?.send({
        type: 'add-message',
        message: { role: 'user', content: text },
        triggerResponseEnabled: true,
      })
      this.send({ type: 'transcript', role: 'user', text })
      return
    }
    this.recognizer?.abort()
    this.ignoreReply = false
    this.typedPending = true
    if (localVoice(this.cfg) === expressive) this.river.hear(text)
    this.busy = true
    this.phase()
    this.send({ type: 'text', text })
  }
  async enableMic() {
    if (!this.ready || this.finished || this.closing) return false
    if (!this.voice) {
      if (this.cfg.provider === 'gemini') await this.capture()
      else if (this.cfg.provider === 'ollama') this.prepareRecognition()
      else if (this.vapi && this.silentInput) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        })
        if (this.finished || this.closing) {
          stopTracks(stream)
          return false
        }
        this.mic = stream
        this.recorder!.createMediaStreamSource(stream).connect(this.silentInput)
      }
      this.voice = true
    }
    if (this.finished || this.closing) return false
    this.mute(false)
    return true
  }
  private async capture() {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('Use Chrome or Edge at the local Voxa address for microphone access.')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, autoGainControl: true, noiseSuppression: true },
    })
    if (this.finished || this.closing) return stopTracks(stream)
    this.mic = stream
    const ctx = (this.recorder = new AudioContext({ sampleRate: 16000 }))
    try {
      await ctx.audioWorklet.addModule('/capture.js')
    } catch (err) {
      stopTracks(stream)
      void ctx.close()
      throw err
    }
    if (this.finished || this.closing) return
    const node = new AudioWorkletNode(ctx, 'voxa-capture')
    node.port.onmessage = (e) => {
      const ws = this.socket
      if (this.finished || this.closing || this.muted) return
      if (!this.ready) {
        // Keep the first syllables spoken while the Live handshake is in flight.
        this.preRoll.push(e.data)
        if (this.preRoll.length > 100) this.preRoll.shift()
        return
      }
      if (ws?.readyState !== 1 || ws.bufferedAmount > 64000) return
      const now = performance.now()
      if (this.typedPending || this.responding || this.speaking || now < this.echoUntil) return
      const level = volume(new Int16Array(e.data))
      const activity = this.boundary.push(level)
      if (activity === 'speech') this.startedAt = now
      ws.send(e.data)
      if (activity === 'end') this.send({ type: 'pause' })
      this.events.level(level)
    }
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
    await ctx.resume()
  }
  private play(bytes: ArrayBuffer, sampleRate = 24000) {
    if (!this.player || !this.gain || !bytes.byteLength) return
    const ctx = this.player
    const pcm = new Int16Array(bytes)
    if (ctx.state === 'suspended') void ctx.resume()
    this.speaking = true
    this.events.level(volume(pcm))
    this.phase()
    if (this.output && sampleRate === 24000) {
      this.pendingPCM = true
      this.output.port.postMessage({ id: ++this.lastPacket, samples: pcm }, [bytes])
      return
    }
    const audio = ctx.createBuffer(1, pcm.length, sampleRate)
    const target = audio.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) target[i] = pcm[i] / 32768
    const source = ctx.createBufferSource()
    source.buffer = audio
    source.connect(this.gain)
    this.sources.add(source)
    // Schedule adjacent PCM buffers on a single sample clock. Build a small
    // jitter buffer once at the start of a live burst, never between words.
    if (this.until < ctx.currentTime || this.until === 0)
      this.until = ctx.currentTime + (audio.duration < 0.1 && !localVoice(this.cfg) ? 0.075 : 0.012)
    this.firstSound((this.until - ctx.currentTime) * 1000)
    source.start(this.until)
    this.until += audio.duration
    source.onended = () => {
      if (this.sources.delete(source)) this.settle()
    }
  }
  private prepareRecognition() {
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!Recognition)
      throw Error('Your browser does not support voice recognition. Try Chrome or use the keyboard.')
    const r = (this.recognizer = new Recognition())
    r.lang = this.cfg.language === 'English' ? 'en-US' : this.cfg.language === 'Urdu' ? 'ur-PK' : 'hi-IN'
    r.interimResults = true
    r.continuous = false
    r.onresult = (e: any) => {
      if (this.muted || this.busy || this.finished || this.speaking) return
      const result = e.results[e.resultIndex]
      const t = result[0].transcript
      this.events.partial('user', t)
      this.events.level(0.5)
      if (result.isFinal && t.trim()) this.text(t)
    }
    r.onend = () => this.listen()
    r.onerror = (e: any) => {
      if (['aborted', 'no-speech'].includes(e.error)) return
      this.end(
        e.error === 'not-allowed'
          ? 'Please allow your microphone in the browser.'
          : 'Speech recognition is unavailable. Check the browser network connection or use the keyboard.',
      )
    }
  }
  private listen() {
    if (!this.recognizer) return
    clearTimeout(this.restart)
    this.restart = window.setTimeout(() => {
      if (this.ready && !this.busy && !this.muted && !this.finished && !this.closing && !this.speaking) {
        try {
          this.recognizer.start()
        } catch {
          /* Already listening. */
        }
      }
    }, 65)
  }
  private speakLocal(text: string) {
    // Capture the direction before queueing. The next turn can start while audio drains.
    const speaker = localVoice(this.cfg)
    const plan = speaker === expressive ? this.river.phrase(text) : undefined
    const current = this.generation
    const signal = this.speechAbort.signal
    this.queued++
    this.speaking = true
    this.phase()
    this.speechRequests = this.speechRequests.then(async () => {
      if (current !== this.generation) return
      try {
        const request = () => speechPCM(text, speaker, signal, undefined, plan)
        const { rate, bytes } = await request().catch((e) => {
          if (signal.aborted || localVoice(this.cfg).startsWith('google:')) throw e
          return request()
        })
        if (current !== this.generation) return
        this.queued--
        this.play(bytes, rate)
      } catch {
        if (current === this.generation) {
          this.queued--
          this.drain(
            localVoice(this.cfg).startsWith('google:')
              ? 'Check your Gemini speech quota and key.'
              : 'Could not load the selected voice. Check your connection or try Amy in Settings.',
          )
          this.settle()
        }
      }
    })
  }
  private speak(token: string, finish = false) {
    if (localVoice(this.cfg).startsWith('google:')) {
      this.googleText += token
      if (finish || this.googleText.length > 1000) {
        const boundary = finish ? this.googleText.length : this.googleText.lastIndexOf(' ')
        if (boundary < 1 && !finish) return
        const text = this.googleText
          .slice(0, boundary)
          .replace(/[*_#`]/g, '')
          .trim()
        this.googleText = this.googleText.slice(boundary)
        if (text) this.speakLocal(text)
      }
      return
    }
    for (const text of this.phrases.push(token, finish, localVoice(this.cfg))) {
      if (localVoice(this.cfg)) this.speakLocal(text)
      else this.speakBrowser(text)
    }
  }
  private speakBrowser(text: string) {
    if (!window.speechSynthesis) return this.end('Choose a local female voice in Settings to hear replies.')
    const u = new SpeechSynthesisUtterance(text)
    u.lang = /[\u0600-\u06ff]/.test(text) ? 'ur-PK' : /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-US'
    const voices = speechSynthesis.getVoices().filter(isFemaleBrowserVoice)
    const language = u.lang.split('-')[0]
    const matching = voices.filter((v) => v.lang.startsWith(language))
    u.voice =
      voices.find((v) => v.name === this.cfg.deviceVoice) ||
      matching.find((v) => v.lang === u.lang) ||
      matching[0] ||
      null
    if (!u.voice) return this.end('No matching female voice is available. Choose a local voice in Settings.')
    u.lang = u.voice.lang
    const generation = this.generation
    this.queued++
    this.speaking = true
    this.phase()
    u.onstart = () => {
      this.firstSound()
      this.events.level(0.65)
    }
    u.onend = () => {
      if (this.generation !== generation) return
      this.queued--
      this.settle()
    }
    u.onerror = () => {
      if (this.generation === generation)
        this.end(
          'No working voice for this language. Choose a browser voice in Settings, or mute replies to use text.',
        )
    }
    speechSynthesis.speak(u)
  }
  private async startVapi(context: string) {
    try {
      const module = await import('@vapi-ai/web')
      if (this.finished) return
      const Client =
        typeof module.default === 'function'
          ? module.default
          : ((module.default as any).default as typeof Vapi)
      const plan = savannahCall(context, this.cfg.assistant, this.cfg.language, this.cfg.savannahVersion)
      const call = (this.vapi = new Client(
        this.cfg.publicKey,
        undefined,
        { avoidEval: true },
        this.silentInput ? { audioSource: this.silentInput.stream.getAudioTracks()[0] } : undefined,
      ))
      call.setVolume(this.sound ? 1 : 0)
      call.on('call-start', () => {
        if (this.finished) {
          void call.stop()
          return
        }
        if (this.ready) return
        this.ready = true
        call.setMuted(this.muted)
        if (plan.overrides)
          call.send({
            type: 'add-message',
            message: { role: 'system', content: context },
            triggerResponseEnabled: false,
          })
        this.phase()
        if (this.startText) this.text(this.startText, true)
      })
      let serverFinished = false
      let lastAudible = 0
      const speakingNow = () => {
        lastAudible = performance.now()
        if (this.speaking || this.finished) return
        this.firstSound()
        this.busy = false
        this.speaking = true
        call.setMuted(true)
        this.phase()
      }
      const finishedSpeaking = () => {
        if (this.finished || !this.speaking) return
        this.speaking = false
        serverFinished = false
        call.setMuted(this.muted)
        this.phase()
      }
      call.on('speech-start', speakingNow)
      call.on('speech-end', finishedSpeaking)
      call.on('call-end', () => this.end())
      call.on('volume-level', (level) => {
        this.events.level(level)
        // The SDK keeps speech-start active for a full second of silence.
        // Open the mic sooner once both Vapi and the speaker are finished.
        if (level > 0.067) speakingNow()
        else if (serverFinished && performance.now() - lastAudible > 230) finishedSpeaking()
      })
      call.on('local-volume-level', (v) => {
        if (!this.speaking && !this.muted && !this.busy) {
          if (v > 0.04) this.startedAt = performance.now()
          this.events.level(v)
        }
      })
      call.on('message', (m) => {
        if (m.type === 'status-update' && outOfCredits(m.endedReason)) return this.end(creditError)
        if (m.type === 'speech-update' && m.role === 'assistant') {
          serverFinished = m.status === 'stopped'
          if (serverFinished && !this.speaking) {
            this.busy = false
            call.setMuted(this.muted)
            this.phase()
          }
        }
        if (m.type !== 'transcript' || !['assistant', 'user'].includes(m.role)) return
        if (m.transcriptType === 'final') this.send({ type: 'transcript', role: m.role, text: m.transcript })
        else this.events.partial(m.role, m.transcript)
      })
      call.on('error', (e) => {
        if (outOfCredits(e)) return this.end(creditError)
        if (['audio-processing-setup-error', 'audio-processor-recovery-error'].includes(e?.type)) return
        this.end(
          'Savannah could not start. Check the public key, allowed origin, transient assistants and Vapi balance.',
        )
      })
      const started = await call.start(plan.assistant, plan.overrides, undefined, undefined, undefined, {
        clientSideNoiseCancellationEnabled: this.voice,
        roomDeleteOnUserLeaveEnabled: true,
      })
      if (this.finished) void call.stop()
      else if (!started) this.end('Vapi did not accept this call. Check Settings.')
    } catch {
      this.end('Could not connect to Vapi. Check the public key and assistant ID.')
    }
  }
  mute(value: boolean) {
    this.muted = value
    this.mic?.getTracks().forEach((t) => {
      t.enabled = !value
    })
    if (value) {
      this.recognizer?.abort()
      this.boundary.reset()
      if (!this.responding) this.send({ type: 'pause' })
    } else this.listen()
    this.vapi?.setMuted(value || this.speaking || this.busy)
    this.phase()
  }
  setSound(value: boolean) {
    this.sound = value
    if (this.gain) this.gain.gain.value = value ? 1 : 0
    this.vapi?.setVolume(value ? 1 : 0)
    if (!value && (this.cfg.provider === 'ollama' || localVoice(this.cfg))) {
      this.stopAudio()
      this.phase()
      this.listen()
    }
  }
  interrupt() {
    if (this.closing) return this.end(this.closing)
    this.ignoreReply = this.cfg.provider === 'gemini' && (this.busy || this.responding)
    this.stopAudio()
    this.responding = false
    this.typedPending = false
    this.echoUntil = performance.now() + this.outputDelay() + 70
    this.boundary.reset()
    this.busy = false
    this.send({ type: 'interrupt' })
    this.phase()
    this.listen()
  }
  private stopAudio() {
    this.output?.port.postMessage({ reset: true })
    this.pendingPCM = false
    this.sources.forEach((n) => n.stop())
    this.sources.clear()
    this.until = 0
    this.generation++
    this.speechAbort.abort()
    this.speechAbort = new AbortController()
    this.speechRequests = Promise.resolve()
    if (this.queued && !localVoice(this.cfg)) window.speechSynthesis?.cancel()
    this.queued = 0
    this.phrases.reset()
    this.river.reset()
    this.googleText = ''
    this.speaking = false
  }
  end(error?: string) {
    if (this.finished) return
    this.finished = true
    this.ready = false
    this.stopAudio()
    this.preRoll = []
    clearTimeout(this.tailTimer)
    clearTimeout(this.restart)
    this.recognizer?.abort()
    stopTracks(this.mic)
    stopTracks(this.silentInput?.stream)
    void this.recorder?.close()
    void this.player?.close()
    void this.vapi?.stop()
    this.socket?.close()
    this.events.close(error)
  }
}
