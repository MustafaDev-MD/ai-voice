import test from 'node:test'
import assert from 'node:assert/strict'
import { RiverTurn, delivery, riverStyle } from '../src/delivery.ts'
import { PhraseStream } from '../src/phrases.ts'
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
    ['Meri job chali gayi.', 'concerned'],
    ['Jaldi batao, train nikal rahi hai', 'urgent'],
    ['No rush, I have plenty of time.', 'gentle'],
    ['I lost the first round but I won the match!', 'happy'],
    ['I was happy but then I got fired.', 'concerned'],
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

test('Context controls changes within a sentence, with no random tempo changes or added words', () => {
  const turn = new RiverTurn()
  const stream = new PhraseStream()
  const reply = "Watch out, stop right now, you're safe."
  const phrases = [...reply].flatMap((ch) => stream.push(ch, false, 'river-expressive'))
  phrases.push(...stream.push('', true, 'river-expressive'))
  assert.equal(phrases.join(' '), reply)
  const [alert, safe] = phrases.map((text) => turn.phrase(text))
  assert.equal(alert.mood, 'urgent')
  assert.equal(safe.mood, 'gentle')
  assert.ok(alert.speed > safe.speed * 1.2 && alert.level > safe.level * 1.6)
  turn.hear('My dog died yesterday.')
  assert.equal(turn.phrase('Oh wow!').mood, 'concerned')
  turn.hear('Is the store open?')
  assert.deepEqual(turn.phrase('It opens at nine.'), delivery('It opens at nine.'))
  assert.equal(turn.phrase('It opens at nine.').speed, 1)
  assert.equal(delivery('Listen carefully.').mood, 'firm')
})

test('Different situations change the predictor without changing River’s decoder or cached values', () => {
  const table = Float32Array.from({ length: 512 }, (_, i) => i / 512)
  const backup = table.slice()
  const anchors = new Map([
    ['jessica', new Float32Array(512).fill(2)],
    ['nicole', new Float32Array(512).fill(-1)],
  ])
  const row = (text) => riverStyle(table, 256, delivery(text), anchors)
  const happy = row('Great news!')
  const sad = row('I am so sorry.')
  assert.deepEqual(happy.slice(0, 128), backup.slice(256, 384))
  assert.deepEqual(sad.slice(0, 128), backup.slice(256, 384))
  assert.notDeepEqual(sad.slice(128), happy.slice(128))
  assert.deepEqual(row('It is Monday.'), backup.slice(256))
  assert.deepEqual(riverStyle(table, 256, delivery('Great news!'), new Map()), backup.slice(256))
  assert.deepEqual(table, backup)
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
    // The soft delivery tapers in level. The last cycle must still be present and in phase.
    const tail = audio.subarray(src.length - 120, src.length)
    const reference = src.subarray(-120)
    assert.ok(
      tail.every((value, i) => Math.abs(value) >= 0.59 * Math.abs(reference[i]) && value * reference[i] >= 0),
    )
    assert.ok(audio.subarray(src.length).every((value) => value === 0))
    assert.ok(audio.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
  }
  const silent = new Float32Array(2000)
  assert.deepEqual(intonate(silent, delivery('Okay.')), silent)
})
