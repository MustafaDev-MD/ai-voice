import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'

const api = 'https://generativelanguage.googleapis.com/v1beta'
const endpoint =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'
const local = 'http://127.0.0.1:11434/api'
const liveModels = [
  'gemini-live-1',
  'gemini-4-live',
  'gemini-3.8-live',
  'gemini-3.1-flash-live-preview',
  'gemini-2.5-flash-native-audio-preview-12-2025',
]
export async function models(provider, key, request = fetch) {
  if (provider === 'ollama') {
    const result = await request(local + '/tags', { signal: AbortSignal.timeout(4000) })
    if (!result.ok) throw Error('Ollama server is unavailable.')
    return (await result.json()).models
      .filter((m) => !m.remote_host && !m.name.endsWith(':cloud'))
      .map((m) => m.name)
  }
  if (!key) throw Error('Add your Gemini API key first.')
  const result = await request(api + '/models?pageSize=1000', {
    headers: { 'x-goog-api-key': key },
    signal: AbortSignal.timeout(7000),
  })
  if (!result.ok)
    throw Error(
      result.status === 429
        ? 'Gemini quota reached. Check your plan.'
        : 'Gemini could not verify your API key.',
    )
  const names = (await result.json()).models
    .filter(
      (m) =>
        m.supportedGenerationMethods?.includes('bidiGenerateContent') || liveModels.includes(m.name.slice(7)),
    )
    .map((m) => m.name.slice(7))
  return [...new Set([...liveModels.filter((m) => names.includes(m)), ...names])]
}

function prompt(db, s, query) {
  const preferred =
    s.language === 'Auto' ? (s.memory && db.profile().language) || 'the user’s language' : s.language
  if (s.provider === 'ollama') {
    const system =
      preferred === 'Hindi' || preferred === 'Hinglish'
        ? 'आप वॉक्सा हैं, एक दोस्ताना AI सहायिका। सरल बोलचाल की हिंदी में देवनागरी लिपि में सीधा जवाब दें। पहला वाक्य छोटा रखें।'
        : 'You are Voxa, a warm, conversational voice assistant. Reply in ' +
          (preferred === 'English'
            ? 'American English, even when addressed in another language'
            : preferred) +
          '. Lead with the answer. Use natural contractions and short spoken sentences. No lists or markup.'
    return system + ' Keep it to 1 or 2 sentences unless asked for more. ' + db.context(s, query)
  }
  return (
    `You are Voxa, a warm, natural and expressive female AI voice companion. Start answering directly. Keep replies short, typically one or two sentences unless asked for detail. No markdown, emoji or stage directions. Speak with a relaxed conversational rhythm, natural pauses and friendly energy. Default to ` +
    preferred +
    '. For Hinglish use everyday Hindi with some English, like a conversation between friends. Match the user if they switch languages. Never invent memories. ' +
    (preferred === 'English'
      ? 'Use a friendly, relaxed, natural American English accent. Vary pace and inflection in conversation. '
      : '') +
    db.context(s, query)
  )
}

export function setup(db, s, model) {
  return {
    setup: {
      model: 'models/' + model,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.voice } } },
      },
      systemInstruction: { parts: [{ text: prompt(db, s) }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        activityHandling: 'NO_INTERRUPTION',
        automaticActivityDetection: { silenceDurationMs: 420, prefixPaddingMs: 250 },
      },
      ...(s.memory
        ? {
            tools: [
              {
                functionDeclarations: [
                  {
                    name: 'recall_history',
                    description:
                      'Find past user messages for specific personal questions not answered by available context. Use keywords from the topic.',
                    parameters: {
                      type: 'OBJECT',
                      properties: { query: { type: 'STRING' } },
                      required: ['query'],
                    },
                  },
                ],
              },
            ],
          }
        : {}),
    },
  }
}

export function conversation(
  client,
  config,
  db,
  { connect = (url, options) => new WebSocket(url, options), request = fetch } = {},
) {
  const s = { ...config.prefs, id: randomUUID() }
  const send = (payload) => {
    if (client.readyState === 1) client.send(JSON.stringify(payload))
  }
  const fail = (message) => {
    send({ type: 'error', message })
    client.close()
  }
  const history = []
  let remote,
    finished = false,
    ready = false,
    job,
    deadline
  let input = '',
    output = ''
  function commit(role, text) {
    const message = db.message(s, role, text)
    if (!message) return
    history.push({ role, content: message.text })
    send({ type: 'message', message })
  }
  function flush() {
    if (input) commit('user', input)
    if (output) commit('assistant', output)
    input = output = ''
  }
  function done() {
    flush()
    send({ type: 'done' })
  }
  function start(extra = {}) {
    clearTimeout(deadline)
    ready = true
    send({ type: 'ready', id: s.id, provider: s.provider, ...extra })
  }
  const transmit = (obj) => {
    if (remote?.readyState === 1) remote.send(JSON.stringify(obj))
  }
  client.on('close', () => {
    finished = true
    clearTimeout(deadline)
    job?.abort()
    remote?.close()
    flush()
  })
  client.on('error', () => client.terminate())
  async function ollama(text) {
    if (job) return
    const messages = [
      { role: 'system', content: prompt(db, s, text) },
      ...history.slice(-16),
      { role: 'user', content: text },
    ]
    commit('user', text)
    const current = (job = new AbortController())
    try {
      const res = await request(local + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(120000)]),
        body: JSON.stringify({
          model: s.ollama,
          messages,
          think: false,
          stream: true,
          keep_alive: '30m',
          options: { temperature: 0.4, num_thread: 3 },
        }),
      })
      if (!res.ok) throw Error()
      let buffer = '',
        complete = false
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        if (current.signal.aborted) return
        buffer += chunk
        const rows = buffer.split('\n')
        buffer = rows.pop()
        if (buffer && buffer.trimEnd().endsWith('}')) {
          try {
            JSON.parse(buffer)
            rows.push(buffer)
            buffer = ''
          } catch {}
        }
        for (const row of rows) {
          if (!row.trim()) continue
          const data = JSON.parse(row)
          if (data.error) throw Error()
          const token = data.message?.content
          if (token) {
            output += token
            send({ type: 'partial', role: 'assistant', text: output, token })
          }
          if (data.done) complete = true
        }
      }
      if (!complete || !output.trim()) throw Error()
      done()
    } catch {
      if (!current.signal.aborted)
        fail('Ollama could not reply. Check the running model and available memory.')
    } finally {
      if (job === current) job = null
    }
  }
  client.on('message', (bytes, binary) => {
    if (!ready || finished) return
    try {
      if (binary) {
        if (s.provider === 'gemini')
          transmit({
            realtimeInput: { audio: { data: bytes.toString('base64'), mimeType: 'audio/pcm;rate=16000' } },
          })
        return
      }
      const m = JSON.parse(bytes)
      const text = typeof m.text === 'string' ? m.text.trim().slice(0, 8000) : ''
      if (s.provider === 'vapi') {
        if (m.type === 'transcript' && ['user', 'assistant'].includes(m.role) && text) commit(m.role, text)
      } else if (m.type === 'text' && text) {
        if (s.provider === 'ollama') void ollama(text)
        else {
          flush()
          commit('user', text)
          transmit({ realtimeInput: { text } })
        }
      } else if (m.type === 'pause') transmit({ realtimeInput: { audioStreamEnd: true } })
      else if (m.type === 'interrupt' && s.provider === 'ollama') {
        job?.abort()
        job = null
        done()
      }
    } catch {
      fail('Could not process this message. Please reconnect.')
    }
  })
  async function init() {
    deadline = setTimeout(() => fail('Connection timed out. Check your provider settings.'), 18000)
    if (s.provider === 'vapi') {
      if (!s.publicKey) return fail('Add your Vapi public key to use Savannah.')
      return start({ context: prompt(db, s) })
    }
    if (s.provider === 'ollama') {
      const installed = await models('ollama', null, request)
      if (!s.ollama) s.ollama = installed[0]
      if (!installed.includes(s.ollama)) return fail('Select an installed Ollama chat model in Settings.')
      return start({ model: s.ollama })
    }
    const key = config.geminiKey
    if (!key) return fail('Add your Gemini API key in Settings.')
    let model = s.model
    if (model === 'auto') {
      if (!config.cachedModel || config.cachedModel.expires < Date.now()) {
        const available = await models('gemini', key, request)
        const selected =
          available.find((m) => liveModels.includes(m)) ||
          available.find((m) => !/(translate|duplex|transcribe)/i.test(m)) ||
          liveModels[0]
        if (key === config.geminiKey)
          config.cachedModel = { name: selected, expires: Date.now() + 10 * 60 * 1000 }
        model = selected
      } else model = config.cachedModel.name
    }
    if (finished) return
    remote = connect(endpoint, { headers: { 'x-goog-api-key': key }, handshakeTimeout: 9000 })
    remote.on('open', () => transmit(setup(db, s, model)))
    remote.on('error', () => {
      if (!finished) fail('Gemini Live could not connect. Check your key and network.')
    })
    remote.on('close', (code, reason) => {
      if (!finished)
        fail(
          ready
            ? 'Gemini ended the session. Start a new call to continue.'
            : /quota|limit|exhaust/i.test(reason.toString())
              ? 'Gemini quota reached. Check your plan.'
              : 'Gemini rejected the session. Check your API key, Live model and voice.',
        )
    })
    remote.on('message', (raw) => {
      if (finished) return
      try {
        const packet = JSON.parse(raw)
        if (packet.error) return fail('Gemini returned an error. Check your API key, model and quota.')
        if (packet.setupComplete) start({ model })
        if (s.memory && packet.toolCall) {
          const functionResponses = packet.toolCall.functionCalls.map(({ id, name, args }) => ({
            id,
            name,
            response: {
              results: name === 'recall_history' ? db.search(String(args?.query || ''), s.id) : [],
            },
          }))
          transmit({ toolResponse: { functionResponses } })
        }
        const c = packet.serverContent
        if (!c) return
        if (c.interrupted) {
          send({ type: 'interrupt' })
          flush()
        }
        if (c.inputTranscription?.text) {
          input += c.inputTranscription.text
          send({ type: 'partial', role: 'user', text: input })
        }
        for (const part of c.modelTurn?.parts || []) {
          const data = part.inlineData
          if (data?.mimeType?.startsWith('audio/pcm') && client.readyState === 1)
            client.send(Buffer.from(data.data, 'base64'))
        }
        if (c.outputTranscription?.text) {
          output += c.outputTranscription.text
          send({ type: 'partial', role: 'assistant', text: output })
        }
        if (c.turnComplete) done()
      } catch {
        fail('Could not read the live response. Please reconnect.')
      }
    })
  }
  void init().catch((e) =>
    fail(
      s.provider === 'ollama'
        ? 'Ollama is offline. Start Ollama and refresh models.'
        : e.message.startsWith('Gemini')
          ? e.message
          : 'Cannot reach Gemini. Check your network and key.',
    ),
  )
}
