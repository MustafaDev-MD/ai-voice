import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
export default defineConfig(({ mode }) => ({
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
