// River owns the vocal timbre (decoder, first 128 floats) in every case.
// Vary only the encoder's rhythm and pitch prediction, before Kokoro generates speech.
// Coefficients were calibrated on short/long US English utterances and questions.
export const profiles = {
  // Distinct tempo, dynamics, pitch gestures and phrasing. Ordinary speech keeps River's defaults.
  neutral: { rhythm: {}, speed: 1, level: 1, base: 0, accent: 0, end: 0, pause: 175 },
  happy: {
    rhythm: { jessica: 0.72, heart: 0.15 },
    speed: 1.13,
    level: 1.19,
    base: 0.45,
    accent: 1.9,
    end: -1.8,
    pause: 165,
  },
  surprised: {
    rhythm: { jessica: 0.55, sarah: 0.33 },
    speed: 0.98,
    level: 1.13,
    base: 0.35,
    accent: 2.3,
    end: 1.5,
    pause: 325,
  },
  concerned: {
    rhythm: { nicole: 0.4, nova: 0.24 },
    speed: 0.92,
    level: 0.76,
    base: -0.55,
    accent: 0.42,
    end: -1.65,
    pause: 365,
  },
  gentle: {
    rhythm: { nicole: 0.53, bella: 0.2 },
    speed: 0.94,
    level: 0.68,
    base: -0.22,
    accent: 0.58,
    end: -0.95,
    pause: 290,
  },
  urgent: {
    rhythm: { kore: 0.43, aoede: 0.28 },
    speed: 1.21,
    level: 1.25,
    base: 0.55,
    accent: 2,
    end: -1.9,
    pause: 85,
  },
  curious: {
    rhythm: { sarah: 0.53, heart: 0.22 },
    speed: 1.06,
    level: 1,
    base: 0,
    accent: 1.05,
    end: 0.8,
    pause: 210,
  },
  firm: {
    rhythm: { alloy: 0.24, kore: 0.45 },
    speed: 0.99,
    level: 1.18,
    base: -0.4,
    accent: 1.85,
    end: -1.8,
    pause: 205,
  },
} as const
export type Mood = keyof typeof profiles
export const expressive = 'river-expressive'

const urgent =
  /\b(urgent(ly)?|emergency|immediately|watch out|danger|look out|stop right now|hurry|running late|no time|only (a )?(few )?(seconds|minutes) left|leaving (in \w+ minutes|now)|about to (leave|miss)|miss (my|the) (train|flight|bus)|last chance|jaldi|jldi|der ho rahi|late ho|nikal (rahi|raha|rhi|rha)|waqt kam|khatra)\b|जल्दी|खतरा|فوری|جلدی/
const rushNegated =
  /\b(no rush|no hurry|take your time|not (an )?(emergency|urgent|in a hurry)|jaldi (nahi|nhi))\b/
const concern =
  /\b(not (feeling |very |so )?(happy|great|okay|fine|good|excited|well)|didn't (win|pass|get|make it)|did not (win|pass|get)|wasn't accepted|rejected|got fired|laid off|lost|passed away|died|death|grief|bad news|sad|sorry|scared|afraid|nervous|anxious|panic(king)?|worri(ed|es)|upset|disappointed|lonely|heartbroken|hurts?|pain|sick|hard day|tough|difficult|exhausted|stress(ed|ful)?|fail(ed)?|breakup|broke up|heart broke|miss (you|him|her|them)|angry|frustrated|terrible|devastated|crying|depressed|overwhelmed|udas|udaas|pareshan|dar lag|tension|dukhi|dukh|khush nahi|naukri chali|job chali|job se nikal|dil toot|dil tut|maut|naraz|gussa|ro raha|ro rahi|haar gaya|haar gayi|nahi mili|nhi mili|bura lag)\b|😢|😭|💔|उदास|परेशान|दुख|डर लग|दिल टूट|اداس|پریشان|دکھ/
const comfort =
  /\b(don't worry|no worries|not worried|not sad|not upset|take (a|your) (deep )?(breath|time)|i'm here|i've got you|you're safe|it's okay|it is okay|one step at a time|you can do this|you've got this|everything will be (fine|okay)|slowly|softly|gently|love you|chinta mat|fikr mat|sab theek|pyar se|aaram se|ahista)\b|चिंता मत|فکر مت/
const goodNews =
  /\b(congrat(s|ulations)?|happy|excited|thrilled|amazing|fantastic|awesome|wonderful|brilliant|great news|good news|proud|celebrat(e|ing)|love (it|that)|you did it|we did it|won|got (the|a|my) (job|promotion|offer)|passed (my|the)|got in|got (married|engaged|accepted)|well done|great job|yay|birthday|anniversary|khush(i)?|khushkhabri|jeet|mubarak|mil ga(yi|ya|i)|mil gyi|mil gya|zabardast|kamyaab|pass ho)\b|🎉|🥳|खुश|बधाई|जीत|خوش|مبارک/
const surprise =
  /\b(wow|no way|are you serious|really(?=\?)|oh my gosh|guess what|unexpected|sach mein|sach me|can you believe)\b|[!?]{2,}|😮/
const firm =
  /\b(i mean it|enough|i said no|listen (to me|carefully)|stop it|not acceptable|that's not okay|absolutely not|you must|bilkul nahi|bas karo)\b/

function moodOf(raw: string, user = false): Mood {
  const line = raw.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
  if (rushNegated.test(line)) return 'gentle'
  if (urgent.test(line)) return 'urgent'
  if (!user && firm.test(line)) return 'firm'
  if (comfort.test(line)) return 'gentle'
  // "I lost the first round, but I won!" should follow the outcome.
  const outcome = line.split(/\b(?:but now|but then|but|lekin|magar|par ab)\b/).at(-1)!
  if (concern.test(outcome)) return 'concerned'
  if (goodNews.test(outcome)) return 'happy'
  if (concern.test(line)) return 'concerned'
  if (goodNews.test(line)) return 'happy'
  if (surprise.test(line)) return 'surprised'
  if (/\b(thank you|grateful|it's all right)\b/.test(line)) return 'gentle'
  return 'neutral'
}

const focusWords =
  /\b(never|actually|only|really|exactly|right now|important|wait|congratulations|amazing|proud|fantastic|job|celebrating|sorry|hard|tough|worried|okay|safe|breath|together|here|wow|did it|go|stop|run|quick|hurry|now|won|listen|enough)\b/i
const soft = (mood: Mood) => mood === 'concerned' || mood === 'gentle'

export function delivery(text: string, context: Mood = 'neutral') {
  const own = moodOf(text)
  const question = /[?؟]["'’”)]*\s*$/.test(text)
  const continuing = !/[.!?।؟]["'’”)]*\s*$/.test(text)
  let mood = own === 'neutral' ? context : own
  // A reaction like "Oh, wow!" shouldn't cheer over someone's loss.
  if (context === 'concerned' && (own === 'surprised' || own === 'happy')) mood = context
  if (context === 'urgent' && !soft(own) && own !== 'firm') mood = context
  if (question && own === 'neutral' && !soft(mood) && mood !== 'urgent') mood = 'curious'
  if (mood === 'neutral' && /!\s*$/.test(text)) mood = 'surprised'
  const profile = profiles[mood]
  const focus = focusWords.exec(text)
  const stressed = focus
    ? (focus.index + focus[0].length / 2) / text.length
    : mood === 'surprised' || mood === 'urgent'
      ? 0.16
      : 0.56
  const open = /^(what|where|why|when|which|who|how)\b/i.test(text.trim())
  const end = question ? (open ? -0.3 : soft(mood) ? 1.45 : 2.65) : profile.end
  return {
    ...profile,
    mood,
    stressed,
    question,
    end: continuing ? 0.15 : end,
    pause: continuing ? (soft(mood) ? 145 : 60) : profile.pause,
  }
}
export type Delivery = ReturnType<typeof delivery>

// Each Kokoro row has 128 decoder values and 128 predictor values.
// Keep River's decoder byte-for-byte and only condition the pronunciation rhythm.
export function riverStyle(
  table: Float32Array,
  start: number,
  plan: Delivery,
  styles: Map<string, Float32Array>,
) {
  const row = table.slice(start, start + 256)
  for (const [name, weight] of Object.entries(plan.rhythm)) {
    const reference = styles.get(name)
    if (!reference || reference.length !== table.length) continue
    for (let i = 128; i < 256; i++) row[i] += weight * (reference[start + i] - table[start + i])
  }
  return row
}

export class RiverTurn {
  private context: Mood = 'neutral'
  private situation: Mood = 'neutral'
  hear(text: string) {
    this.situation = this.context = moodOf(text, true)
  }
  phrase(text: string): Delivery {
    const plan = delivery(text, this.context)
    // Keep the situation across filler, questions and brief acknowledgements.
    if (this.situation === 'urgent' && plan.mood !== 'gentle') this.context = 'urgent'
    else if (plan.mood !== 'curious' && plan.mood !== 'surprised') this.context = plan.mood
    return plan
  }
  reset() {
    this.situation = this.context = 'neutral'
  }
}
