import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
const dir = 'public/engines/'
mkdirSync(dir, { recursive: true })
const copy = (src, dst) => copyFileSync('node_modules/' + src, dir + dst)
for (const ext of ['data', 'wasm'])
  copy('@diffusionstudio/piper-wasm/build/piper_phonemize.' + ext, 'piper_phonemize.' + ext)
writeFileSync(
  dir + 'piper.mjs',
  readFileSync('node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.js', 'utf8') +
    '\nexport default createPiperPhonemize;',
)
for (const ext of ['wasm', 'mjs'])
  copy('onnxruntime-web/dist/ort-wasm-simd-threaded.' + ext, 'ort-wasm-simd-threaded.' + ext)
copy('@wllama/wllama/esm/wasm/wllama.wasm', 'wllama.wasm')
// These packaged styles are byte-identical to the respective desktop slots.
// Only the custom Maya blend needs a separate source file for a clean checkout.
for (const name of ['heart', 'bella', 'sarah', 'nicole', 'sky'])
  copy('kokoro-js/voices/af_' + name + '.bin', name + '.bin')
for (const file of ['maya.bin', 'kokoro-license.txt', 'amy-license.txt', 'priyamvada-license.txt', 'kristin-license.txt'])
  copyFileSync('voice-assets/' + file, dir + file)
