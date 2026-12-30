import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { baseVoice, demoVoices, sharedVoiceNames } from './src/demo-voices.ts'

const previewIds = Object.keys({ ...sharedVoiceNames, ...demoVoices })

function previewManifest() {
  return Object.fromEntries(
    previewIds.map((id) => {
      // demo_samples.py writes standard 44-byte PCM WAV headers.
      const wav = readFileSync('demo-samples/' + id + '.wav')
      const seconds = wav.readUInt32LE(40) / wav.readUInt32LE(28)
      if (!Number.isFinite(seconds) || seconds <= 30 || wav.length !== 44 + wav.readUInt32LE(40))
        throw Error('Expected a complete preview over 30 seconds for ' + id)
      const version = createHash('sha256').update(wav).digest('hex').slice(0, 12)
      return [id, { seconds: Math.round(seconds), version }]
    }),
  )
}

// Keep the extra previews and voice weights out of the personal Space.
function demoAudio(): Plugin {
  const files = new Map<string, string>()
  for (const id of previewIds) files.set('samples/' + id + '.wav', 'demo-samples/' + id + '.wav')
  for (const id of new Set(Object.keys(demoVoices).map(baseVoice)))
    files.set('engines/' + id + '.bin', 'node_modules/kokoro-js/voices/af_' + id + '.bin')
  return {
    name: 'demo-audio',
    generateBundle() {
      for (const [fileName, path] of files)
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path) })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = files.get((req.url || '').split('?')[0].slice(1))
        if (!path) return next()
        res.setHeader('Content-Type', path.endsWith('.wav') ? 'audio/wav' : 'application/octet-stream')
        res.end(readFileSync(path))
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  define: { __DEMO_PREVIEWS__: JSON.stringify(mode === 'demo' ? previewManifest() : {}) },
  plugins: mode === 'demo' ? [demoAudio()] : [],
  resolve: {
    alias:
      mode === 'demo'
        ? [
            {
              find: /^\.\/access$/,
              replacement: fileURLToPath(new URL('./src/demo-access.ts', import.meta.url)),
            },
          ]
        : [],
  },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 3500, outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
}))
