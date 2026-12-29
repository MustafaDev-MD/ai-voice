import { remote, isDemo } from './access'
export const deviceModels = ['gemma3:1b', 'qwen3:1.7b']
export const onDevice = (model: string) => deviceModels.includes(model)
export let cloudKey = ''
export function setCloudKey(key: string) {
  cloudKey = key.trim()
}
export async function models() {
  if (isDemo) return [...deviceModels]
  try {
    const names: string[] = await (await remote('models')).json()
    return [...deviceModels, ...names.map((n) => 'cloud:' + n)]
  } catch {
    return [...deviceModels, 'cloud:gpt-oss:20b']
  }
}
export type Line = { role: 'assistant' | 'user' | 'system'; content: string }
let engine: import('@wllama/wllama').Wllama | undefined
let current = ''
let pending = Promise.resolve()
export function loadDevice(name: string, progress: (status: string) => void) {
  const next = pending.then(async () => {
    if (current === name && engine) return
    if (!onDevice(name)) throw Error('Unknown device model.')
    progress('Opening ' + name + '…')
    const { Wllama } = await import('@wllama/wllama')
    if (engine) await engine.exit()
    current = ''
    const w = new Wllama({ default: location.origin + '/engines/wllama.wasm' })
    const source =
      name === deviceModels[0]
        ? { repo: 'unsloth/gemma-3-1b-it-GGUF', file: 'gemma-3-1b-it-Q4_K_M.gguf' }
        : { repo: 'unsloth/Qwen3-1.7B-GGUF', file: 'Qwen3-1.7B-Q4_K_M.gguf' }
    try {
      await w.loadModelFromHF(source, {
        n_ctx: 2048,
        n_threads: 1,
        progressCallback: ({ loaded, total }) =>
          progress(
            'Loading ' +
              name +
              ' · ' +
              (total ? Math.round((loaded * 100) / total) + '%' : Math.round(loaded / 1e6) + ' MB'),
          ),
      })
      engine = w
      current = name
    } catch (e) {
      await w.exit().catch(() => {})
      engine = undefined
      throw e
    }
  })
  pending = next.catch(() => {})
  return next
}
export async function respond(
  model: string,
  messages: Line[],
  signal: AbortSignal,
  delta: (s: string) => void,
) {
  if (onDevice(model)) {
    if (current !== model || !engine) throw Error('Reopen the model to continue.')
    const input = messages.map((m) => ({ ...m }))
    if (model === 'gemma3:1b' && input[0].role === 'system' && input[1]) {
      input[1].content = input[0].content + '\n\n' + input[1].content
      input.shift()
    }
    const stream = await engine.createChatCompletion({
      messages: input,
      stream: true,
      temperature: 0.6,
      max_tokens: 300,
      chat_template_kwargs: { enable_thinking: false },
      abortSignal: signal,
    })
    for await (const packet of stream) {
      const t = packet.choices[0]?.delta?.content
      if (t && !signal.aborted) delta(t)
    }
    return
  }
  if (isDemo) throw Error('Choose an on-device model for this demo.')
  if (!model.startsWith('cloud:') || !cloudKey)
    throw Error('Add your Ollama Cloud key or choose an on-device model.')
  const res = await remote('chat', { model: model.slice(6), messages, credential: cloudKey }, 'POST', signal)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    buffer += value || ''
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const data = JSON.parse(line)
      if (data.error) throw Error('Ollama could not complete the response.')
      if (data.message?.content) delta(data.message.content)
    }
    if (done) return
  }
}
