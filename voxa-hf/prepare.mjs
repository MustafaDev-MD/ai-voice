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
const bytes = 510 * 256 * 4
const mix = readFileSync('../runtime/voxa-kokoro-styles-v1.bin')
if (mix.length !== 54 * bytes) throw Error('Kokoro voice table unavailable')
for (const [name, i] of Object.entries({ maya: 11, heart: 3, bella: 2, sarah: 9 })) {
  writeFileSync(dir + name + '.bin', mix.subarray(i * bytes, (i + 1) * bytes))
}
copyFileSync('../runtime/kokoro-multi-lang-v1_0/LICENSE', dir + 'kokoro-license.txt')
for (const [id, code] of [
  ['amy', 'en_US-amy-medium'],
  ['priyamvada', 'hi_IN-priyamvada-medium'],
]) {
  copyFileSync('../runtime/vits-piper-' + code + '/MODEL_CARD', dir + id + '-license.txt')
}
