// Only the expressive preset uses these cues. A turn keeps a mood, never a copy of the user's words.
export const expressive = 'river-expressive'
type Mood = 'neutral' | 'happy' | 'surprised' | 'concerned' | 'gentle' | 'urgent' | 'curious'
const profiles = {
  // Kokoro speed, vocal level, pitch offset, accent and closing pitch in semitones, pause in ms.
  neutral: { speed: 1.0, level: 0.97, base: 0.0, accent: 0.85, end: -0.8, pause: 160 },
  happy: { speed: 1.07, level: 1.08, base: 0.85, accent: 1.65, end: -0.95, pause: 165 },
  surprised: { speed: 1.02, level: 1.06, base: 0.65, accent: 2.1, end: 0.45, pause: 210 },
  concerned: { speed: 0.91, level: 0.87, base: -0.8, accent: 0.55, end: -0.85, pause: 280 },
  gentle: { speed: 0.93, level: 0.91, base: -0.4, accent: 0.8, end: -0.65, pause: 245 },
  urgent: { speed: 1.05, level: 1.09, base: -0.3, accent: 1.55, end: -1.15, pause: 125 },
  curious: { speed: 0.98, level: 0.98, base: 0.1, accent: 1.15, end: 0.45, pause: 195 },
}

function moodOf(raw: string): Mood {
  const line = raw.toLowerCase().replace(/[’‘]/g, "'")
  if (
    /\b(speak|say (it|this)|talk|sound|reply|read (this|it))\b.{0,25}\b(softly|gently|calmly|soft|calm|soothing|pyar se|aaram se)\b/i.test(
      line,
    )
  )
    return 'gentle'
  if (
    /\b(heart broke|breakup|broke up|got fired|laid off|miss (you|him|her|them)|didn't make it|maut|dil toot|job chali|naraz|gussa|angry|frustrated|terrible|devastated|crying|depressed|overwhelmed)\b|दिल टूट|परेशानी|اداسی/.test(
      line,
    )
  )
    return 'concerned'
  if (
    /\b(happy birthday|birthday today|anniversary|got married|got engaged|best news|so excited|accepted|great job|won the match|passed the exam|achieved|khushkhabri|kamyaab|jeet gaya|jeet gayi)\b/.test(
      line,
    ) &&
    !/\b(not|never|wasn't|didn't|isn't|nahi)\b/.test(line)
  )
    return 'happy'
  if (/\b(love you|thank you|grateful)\b/.test(line)) return 'gentle'
  if (
    /\b(emergency|urgent|immediately|danger|watch out|be careful|stop right now|jaldi karo|khatra)\b|खतरा|فوری/.test(
      line,
    )
  )
    return 'urgent'
  if (
    /\b(don't worry|no worries|not worried|not sad|not upset|take (a|your) (deep )?(breath|time)|i'm here|i've got you|you're safe|it's okay|it is okay|one step at a time|you can do this|you've got this|no rush|chinta mat|fikr mat|sab theek)\b|चिंता मत|فکر مت/.test(
      line,
    )
  )
    return 'gentle'
  if (
    /\b(not (feeling )?(happy|great|okay|good|excited)|didn't (win|pass|get)|lost|passed away|died|death|grief|bad news|sad|sorry|scared|afraid|nervous|anxious|worri(ed|es)|upset|disappointed|lonely|heartbroken|hurts?|pain|sick|hard day|tough|difficult|exhausted|stress(ed|ful)?|fail(ed)?|udas|udaas|pareshan|dar lag|tension|dukhi|dukh|khush nahi|naukri chali)\b|😢|😭|💔|उदास|परेशान|दुख|डर लग|اداس|پریشان|دکھ/.test(
      line,
    )
  )
    return 'concerned'
  if (
    /\b(congrat(s|ulations)?|happy|excited|thrilled|amazing|fantastic|awesome|wonderful|brilliant|great news|proud|celebrat(e|ing)|love (it|that)|you did it|we did it|won|got (the|a) (job|promotion)|passed (my|the)|well done|yay|khush(i)?|jeet|mubarak|mil ga(yi|ya)|zabardast)\b|🎉|🥳|खुश|बधाई|जीत|خوش|مبارک/.test(
      line,
    )
  )
    return 'happy'
  if (
    /\b(wow|no way|wait a second|are you serious|really(?=\?)|oh my gosh|guess what|unexpected|sach mein)\b|[!?]{2,}|😮/.test(
      line,
    )
  )
    return 'surprised'
  return 'neutral'
}

const focusWords =
  /\b(never|actually|only|really|exactly|right now|important|wait|congratulations|amazing|proud|fantastic|job|celebrating|sorry|hard|tough|worried|okay|safe|breath|together|here|wow|did it)\b/i
export function delivery(text: string, context: Mood = 'neutral') {
  const own = moodOf(text)
  const question = /[?؟]["'’”)]*\s*$/.test(text)
  const soft = context === 'concerned' || context === 'gentle'
  let mood = own === 'neutral' ? context : own
  if (question && (mood === 'neutral' || (own === 'neutral' && !soft && mood !== 'urgent'))) mood = 'curious'
  if (mood === 'neutral' && /!\s*$/.test(text)) mood = 'surprised'
  const profile = profiles[mood]
  const focus = focusWords.exec(text)
  const stressed = focus
    ? (focus.index + focus[0].length / 2) / text.length
    : mood === 'surprised'
      ? 0.18
      : 0.55
  // A yes/no question lifts much more than a question beginning with "what" or "why".
  const open = /^(what|where|why|when|which|who|how)\b/i.test(text.trim())
  const end = question ? (open ? 0.35 : mood === 'gentle' || mood === 'concerned' ? 1.55 : 2.35) : profile.end
  const continuing = /[,،;:]$/.test(text) || !/[.!?।؟]["'’”)]*\s*$/.test(text)
  return { ...profile, mood, stressed, end: continuing ? 0.25 : end, pause: continuing ? 65 : profile.pause }
}
export type Delivery = ReturnType<typeof delivery>

export class RiverTurn {
  private context: Mood = 'neutral'
  hear(text: string) {
    this.context = moodOf(text)
  }
  phrase(text: string) {
    const plan = delivery(text, this.context)
    if (plan.mood !== 'curious' && plan.mood !== 'surprised') this.context = plan.mood
    return plan
  }
  reset() {
    this.context = 'neutral'
  }
}
