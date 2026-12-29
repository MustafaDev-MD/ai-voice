import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFile, mkdir } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { extname, join, resolve } from 'node:path'
import { WebSocketServer } from 'ws'
import { PersonalDB } from './memory.js'
import { Config } from './config.js'
import { googleSpeech } from '../src/googleSpeech.ts'
import { startLocal, startSpeech } from './local.js'
import { conversation, models } from './conversation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}
function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data))
}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Error()
  let raw = ''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 16000) throw Error()
  }
  return JSON.parse(raw)
}
export async function createApp({ file, transport, startCompanion = false } = {}) {
  if (!file) {
    await mkdir(join(root, 'data'), { recursive: true })
    file = join(root, 'data', 'voxa.sqlite')
  }
  const db = new PersonalDB(file)
  const config = new Config(db)
  if (startCompanion) {
    void startSpeech().catch(() => console.warn('Local voice could not load.'))
    void startLocal(config.prefs.ollama).catch(() => console.warn('Ollama is unavailable. Check Settings.'))
  }
  function local(req) {
    const host = req.headers.host
    return (
      ['127.0.0.1', 'localhost'].some((name) => host === name + ':' + req.socket.localPort) &&
      (!req.headers.origin || req.headers.origin === 'http://' + host)
    )
  }
  async function route(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (!local(req)) return json(res, {}, 403)
    const path = new URL(req.url, 'http://localhost').pathname
    if (path.startsWith('/api/')) {
      if (req.headers['x-voxa'] !== '1') return json(res, {}, 403)
      const id = path.split('/')[3]
      if (req.method === 'GET') {
        if (path === '/api/settings') return json(res, config.state())
        if (path === '/api/history') return json(res, db.sessions())
        if (path.startsWith('/api/history/') && id) return json(res, db.transcript(id))
        if (path === '/api/memory') return json(res, { items: db.memories(), profile: db.profile() })
      }
      if (req.method === 'POST') {
        const data = await body(req)
        if (path === '/api/speech') {
          if (
            typeof data.text !== 'string' ||
            !data.text.trim() ||
            data.text.length > 3500 ||
            typeof data.speaker !== 'string' ||
            !/^google:(Aoede|Sulafat|Achernar|Leda|Zephyr|Kore)$/.test(data.speaker) ||
            !config.geminiKey
          )
            return json(res, { error: 'Check Gemini speech settings.' }, 400)
          try {
            const { rate, bytes } = await googleSpeech(
              data.text,
              data.speaker.slice(7),
              config.geminiKey,
              AbortSignal.timeout(30000),
              transport?.request,
            )
            res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Sample-Rate': String(rate) })
            return res.end(Buffer.from(bytes))
          } catch {
            return json(res, { error: 'Check Gemini TTS access and quota.' }, 502)
          }
        }
        if (path === '/api/settings') {
          try {
            const previous = config.prefs
            const updated = config.update(data)
            if (
              startCompanion &&
              updated.provider === 'ollama' &&
              (previous.provider !== updated.provider || previous.ollama !== updated.ollama)
            )
              void startLocal(updated.ollama).catch(() => {})
            return json(res, updated)
          } catch (e) {
            return json(res, { error: e.message }, 400)
          }
        }
        if (path === '/api/models') {
          const ollama = data.provider === 'ollama'
          try {
            return json(
              res,
              await models(data.provider, data.key?.trim() || config.geminiKey, transport?.request),
            )
          } catch (e) {
            return json(
              res,
              {
                error: ollama
                  ? 'Ollama is offline. Start Ollama and try again.'
                  : /^(Gemini|Add your)/.test(e.message)
                    ? e.message
                    : 'Cannot reach Gemini. Check your internet connection.',
              },
              400,
            )
          }
        }
        if (
          path === '/api/memory' &&
          typeof data.text === 'string' &&
          data.text.trim() &&
          data.text.length <= 240
        ) {
          db.remember(data.text.trim())
          return json(res, { ok: true })
        }
      }
      if (req.method === 'DELETE') {
        if (path.startsWith('/api/history/') && id) db.remove(id)
        else if (path === '/api/memory') db.reset()
        else if (path.startsWith('/api/memory/') && id) db.forget(id)
        else return json(res, {}, 404)
        return json(res, { ok: true })
      }
      return json(res, { error: 'Unknown request.' }, 404)
    }
    const asset = path === '/' ? '/index.html' : path
    if (req.method !== 'GET' || !/^\/(?:assets\/)?[\w.-]+$/.test(asset) || !types[extname(asset)])
      return json(res, {}, 404)
    try {
      const bytes = await readFile(join(root, 'dist', asset))
      res.writeHead(200, { 'Content-Type': types[extname(asset)] })
      res.end(bytes)
    } catch {
      res.writeHead(404)
      res.end('Run npm run build first.')
    }
  }
  const server = createServer((req, res) =>
    route(req, res).catch(() => json(res, { error: 'Request could not be completed.' }, 400)),
  )
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 65536 })
  server.on('upgrade', (req, socket, head) => {
    if (!local(req) || !req.headers.origin || req.url !== '/live') return socket.destroy()
    sockets.handleUpgrade(req, socket, head, (client) => conversation(client, config, db, transport))
  })
  server.on('close', () => db.close())
  return server
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const server = await createApp({ startCompanion: true })
  const port = Number(process.env.PORT || 4317)
  const url = 'http://127.0.0.1:' + port
  function openApp() {
    if (process.platform === 'win32' && process.argv.includes('--open'))
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
      }).unref()
  }
  server.on('error', async (error) => {
    if (error.code === 'EADDRINUSE') {
      try {
        const check = await fetch(url + '/api/settings', {
          headers: { 'x-voxa': '1' },
          signal: AbortSignal.timeout(2000),
        })
        const saved = await check.json()
        if (typeof saved.memory === 'boolean' && 'hasKey' in saved) {
          console.log('Voxa already running at ' + url)
          openApp()
          return
        }
      } catch {}
    }
    console.error('Voxa cannot start at ' + url + '. ' + error.message)
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    console.log('Voxa is ready at ' + url + '\nPress Ctrl+C to stop this server.')
    openApp()
  })
}
