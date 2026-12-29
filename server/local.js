import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

export const runtime = fileURLToPath(new URL('../runtime/', import.meta.url))
const executable = join(runtime, 'ollama', 'ollama.exe')
const ollama = 'http://127.0.0.1:11434/api/'
export async function startSpeech() {
  const python = join(runtime, 'voice-python', 'Scripts', 'python.exe')
  if (!existsSync(python)) return
  try {
    const r = await fetch('http://127.0.0.1:4318/health', { signal: AbortSignal.timeout(1500) })
    if (r.ok && (await r.json()).engine === 'voxa-python') return
  } catch {}
  const child = spawn(
    python,
    [fileURLToPath(new URL('voice.py', import.meta.url)), String(process.env.PORT || 4317)],
    {
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
      cwd: runtime,
    },
  )
  child.on('error', () => console.error('Local voice could not start.'))
  child.unref()
}
async function reachable() {
  try {
    const response = await fetch(ollama + 'version', { signal: AbortSignal.timeout(1200) })
    return response.ok && !!(await response.json()).version
  } catch {
    return false
  }
}

// Only start the portable copy installed next to this app. Leave an existing daemon alone.
export async function startLocal(model) {
  if (!existsSync(executable) || process.platform !== 'win32') return
  if (!(await reachable())) {
    const child = spawn(executable, ['serve'], {
      cwd: join(runtime, 'ollama'),
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        OLLAMA_HOST: '127.0.0.1:11434',
        OLLAMA_MODELS: join(runtime, 'models'),
        OLLAMA_CONTEXT_LENGTH: '4096',
        OLLAMA_NO_CLOUD: '1',
      },
    })
    child.on('error', () => console.error('Could not start the portable Ollama runtime.'))
    child.unref()
    for (let i = 0; i < 30; i++) {
      await delay(350)
      if (await reachable()) break
    }
  }
  if (!model) return
  const res = await fetch(ollama + 'tags', { signal: AbortSignal.timeout(3000) })
  const { models } = await res.json()
  if (!models.some((m) => m.name === model && !m.remote_host && !m.name.endsWith(':cloud'))) return
  // Preload weights without sending conversation data.
  const warm = await fetch(ollama + 'generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, options: { num_thread: 3 }, keep_alive: '30m' }),
    signal: AbortSignal.timeout(60000),
  })
  await warm.text()
}
