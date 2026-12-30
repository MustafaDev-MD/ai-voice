import test from 'node:test'
import assert from 'node:assert/strict'
import { PhraseStream } from '../src/phrases.ts'
import { voices, localVoice, isFemaleBrowserVoice, sharedVoice, voiceName } from '../src/shared.ts'
import { outOfCredits } from '../src/savannah.ts'
test('All six Gemini speakers and all nine desktop voices work as explicit Ollama selections', () => {
  for (const [v] of voices) {
    const cfg = { provider: 'ollama', deviceVoice: 'google:' + v }
    assert.equal(localVoice(cfg), 'google:' + v)
    assert.equal(voiceName(cfg), v)
  }
  for (const v of ['maya', 'amy', 'heart', 'bella', 'sarah', 'priyamvada', 'nicole', 'sky', 'kristin']) {
    assert.equal(localVoice({ provider: 'ollama', localSpeech: true, deviceVoice: 'voxa:' + v }), v)
    assert.equal(localVoice({ provider: 'gemini', localSpeech: true, geminiPlayback: v }), v)
  }
})
test('Nicole, Sky and Kristin speak connected clauses without changing Sarah’s early start', () => {
  const first = "I was just thinking about "
  const rest = "what you said yesterday. How did it go?"
  for (const name of ['nicole', 'sky', 'kristin']) {
    const stream = new PhraseStream()
    assert.deepEqual(stream.push(first, false, name), [])
    const pieces = [...rest].flatMap(c => stream.push(c, false, name))
    pieces.push(...stream.push('', true, name))
    assert.deepEqual(pieces, [first + "what you said yesterday.", "How did it go?"])
  }
  assert.deepEqual(new PhraseStream().push(first, false, 'sarah'), [first.trim()])
})
test('Maya is identical across Gemini and Ollama, with Vapi Savannah separate', () => {
  for (const provider of ['gemini', 'ollama']) {
    const cfg = { ...sharedVoice(provider), localSpeech: true }
    assert.equal(localVoice(cfg), 'maya')
    assert.equal(voiceName(cfg), 'Maya')
    assert.equal(voiceName({ ...cfg, provider: 'vapi' }), 'Savannah')
  }
})
test('only explicit credit errors select the local fallback', () => {
  assert.ok(outOfCredits({ error: { message: 'call.start.error-subscription-insufficient-credits' } }))
  assert.ok(outOfCredits({ error: { code: 'insufficient_credits' } }))
  assert.ok(outOfCredits({ response: { status: 402 } }))
  assert.equal(outOfCredits({ message: 'network unavailable' }), false)
  assert.equal(outOfCredits('API key missing'), false)
})
import { Config } from '../server/config.js'
import { PersonalDB } from '../server/memory.js'

test('only female voices are selectable and stale provider choices migrate safely', () => {
  const db = new PersonalDB(':memory:')
  db.set('prefs', JSON.stringify({ voice: 'Charon' }))
  const cfg = new Config(db)
  assert.equal(cfg.prefs.voice, 'Leda')
  for (const [voice] of voices) assert.equal(cfg.update({ voice }).voice, voice)
  for (const voice of ['Puck', 'Fenrir', 'Charon', 'Unknown']) assert.throws(() => cfg.update({ voice }))
  assert.equal(isFemaleBrowserVoice({ name: 'Microsoft Zira - English (United States)' }), true)
  for (const name of ['Microsoft David', 'Microsoft Mark', 'System Default', 'Unverified'])
    assert.equal(isFemaleBrowserVoice({ name }), false)
  const c = { provider: 'ollama', deviceVoice: '', localSpeech: true, language: 'English' }
  assert.equal(localVoice(c), 'amy')
  assert.equal(localVoice({ ...c, language: 'Hindi' }), 'priyamvada')
  assert.equal(localVoice({ ...c, provider: 'gemini', geminiPlayback: 'heart' }), 'heart')
  assert.equal(localVoice({ ...c, provider: 'gemini', geminiPlayback: 'unknown' }), '')
  db.close()
})

test('split model tokens do not cut, discard, or repeat words during speech', () => {
  const phrases = new PhraseStream()
  const tokens = [
    'Your',
    ' app is',
    ' read',
    'y and',
    ' it works',
    ' beau',
    'tiful',
    'ly.',
    ' I',
    ' can re',
    'mem',
    'ber',
    ' your na',
    'me.',
  ]
  let chunks = tokens.flatMap((t) => phrases.push(t))
  chunks.push(...phrases.push('', true))
  assert.equal(chunks.join(' '), tokens.join(''))
  assert.ok(chunks.length > 1)
  assert.deepEqual(phrases.push('', true), [])
})
test('speech waits for complete decimals and abbreviations and flushes the final word', () => {
  const p = new PhraseStream()
  assert.deepEqual(p.push('Dr.'), [])
  assert.deepEqual(p.push(' Smith wrote 3.'), [])
  assert.deepEqual(p.push('14.'), [])
  assert.deepEqual(p.push(' Next'), ['Dr. Smith wrote 3.14.'])
  assert.deepEqual(p.push('', true), ['Next'])
  assert.deepEqual(p.push('नमस्ते!'), ['नमस्ते!'])
  assert.deepEqual(p.push('यह बहुत अच्छ'), [])
  assert.deepEqual(p.push('ा है।'), ['यह बहुत अच्छा है।'])
})
test('a long reply starts speaking before the entire first sentence arrives', () => {
  const p = new PhraseStream()
  assert.deepEqual(p.push('I would start by making a'), ['I would start by making'])
  p.reset()
  assert.deepEqual(p.push('New reply', true), ['New reply'])
})
