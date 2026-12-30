import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { demoVoices } from './src/demo-voices.ts'

// Keep the extra previews and voice weights out of the personal Space.
function demoAudio(): Plugin {
  const files = new Map<string, string>()
  files.set('samples/kristin.wav', 'demo-samples/kristin.wav')
  for (const id of Object.keys(demoVoices)) {
    files.set('engines/' + id + '.bin', 'node_modules/kokoro-js/voices/af_' + id + '.bin')
    files.set('samples/' + id + '.wav', 'demo-samples/' + id + '.wav')
  }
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
