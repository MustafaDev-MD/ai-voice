import type { Delivery } from './delivery.ts'
type Sound = { rate: number; bytes: ArrayBuffer }
let worker: Worker | undefined
const tasks = new Map<number, { resolve: (s: Sound) => void; reject: (e: Error) => void }>()
let nonce = 0
export function browserSpeech(text: string, speaker: string, signal?: AbortSignal, plan?: Delivery) {
  return new Promise<Sound>((resolve, reject) => {
    signal?.throwIfAborted()
    if (!worker) {
      worker = new Worker(new URL('./voice-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        const task = tasks.get(data.id)
        tasks.delete(data.id)
        if (data.error) task?.reject(Error(data.error))
        else task?.resolve(data)
      }
      worker.onerror = () => {
        worker?.terminate()
        worker = undefined
        for (const t of tasks.values()) t.reject(Error('Speech engine failed'))
        tasks.clear()
      }
    }
    const id = ++nonce
    const abort = () => {
      tasks.delete(id)
      reject(new DOMException('Stopped', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
    tasks.set(id, {
      resolve: (s) => {
        signal?.removeEventListener('abort', abort)
        resolve(s)
      },
      reject: (e) => {
        signal?.removeEventListener('abort', abort)
        reject(e)
      },
    })
    worker.postMessage({ id, text, speaker, plan })
  })
}
export { googleSpeech } from '../../src/googleSpeech.ts'
