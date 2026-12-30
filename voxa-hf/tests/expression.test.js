import test from 'node:test'
import assert from 'node:assert/strict'
import { RiverTurn, delivery } from '../src/delivery.ts'
import { intonate } from '../src/intonation.ts'

test('The same sentence changes delivery with the user’s situation and resets on a new turn', () => {
  const turn = new RiverTurn()
  const words = 'Tell me what happened.'
  turn.hear('I got the job!')
  const joy = turn.phrase(words)
  turn.hear('I lost my job.')
  const concern = turn.phrase(words)
  assert.equal(joy.mood, 'happy')
  assert.equal(concern.mood, 'concerned')
  assert.ok(joy.speed > concern.speed && joy.level > concern.level && joy.base > concern.base)
  assert.equal(turn.phrase('Take a breath.').mood, 'gentle')
  assert.equal(turn.phrase('Watch out!').mood, 'urgent')
  turn.reset()
  assert.equal(turn.phrase(words).mood, 'neutral')
  assert.equal(turn.phrase('Are you serious?').mood, 'surprised')
  assert.ok(delivery('Is that you?').end > delivery('That is you.').end)
  assert.ok(delivery('Only you can decide.').stressed < delivery('You can decide right now.').stressed)
})

test('English, Hindi and Roman Urdu cues work and negations do not sound cheerful', () => {
  const turn = new RiverTurn()
  for (const [input, mood] of [
    ['Mujhe job mil gayi!', 'happy'],
    ['Main bohot pareshan hun', 'concerned'],
    ['मैं बहुत खुश हूँ', 'happy'],
    ['میں اداس ہوں', 'concerned'],
    ["I didn't win.", 'concerned'],
    ["I'm not happy!", 'concerned'],
    ['I feel so sad 😢', 'concerned'],
    ['The store opens tomorrow.', 'neutral'],
  ]) {
    turn.hear(input)
    assert.equal(turn.phrase('Tell me more.').mood, mood, input)
  }
})

test('Measured pitch changes across emotions and at the end of a question without losing a tail', () => {
  const rate = 24000
  const src = Float32Array.from(
    { length: rate * 2 },
    (_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / rate),
  )
  const hz = (signal, t, secs) => {
    let count = 0
    for (let i = Math.floor(t * rate); i < Math.floor((t + secs) * rate); i++)
      if (signal[i] < 0 && signal[i + 1] >= 0) count++
    return count / secs
  }
  const render = (text) => intonate(src, delivery(text))
  const up = render('Congratulations!')
  const down = render('I am sorry.')
  assert.ok(hz(up, 0.15, 1.5) > hz(down, 0.15, 1.5) + 12)
  assert.ok(hz(render('Is that you?'), 1.8, 0.15) > hz(render('That is you.'), 1.8, 0.15) + 10)
  for (const audio of [up, down]) {
    assert.ok(audio.length >= src.length)
    assert.ok(Math.abs(audio[src.length - 1]) > 0.01)
    assert.ok(audio.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
  }
  const silent = new Float32Array(2000)
  assert.deepEqual(intonate(silent, delivery('Okay.')), silent)
})
