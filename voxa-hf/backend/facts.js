// Only direct statements by the user are promoted to durable preferences.
export const secret =
  /(?:api[ -]?key|password|passwd|otp\b|pin\b|token\b|पासवर्ड|پاس ورڈ|AIza[\w-]{10}|(?:\d[ -]?){10})/iu
const factPatterns = [
  ['name', /^(?:my name(?: is|'s)|call me|mer[ai] (?:naam|nam)|मेरा नाम|میرا نام)\s+(.{1,60})$/iu],
  [
    'home',
    /^(?:i live in|i am from|i'm from|main .+ (?:mein|me|se) (?:reht[ai]|hu)|मैं .+ (?:में|से) |میں .+ میں )/iu,
  ],
  ['work', /^(?:i work (?:as|at|in)|my job is|main .+ kaam kart|मैं .+ काम कर)/iu],
  [
    '',
    /^(?:remember (?:that |this )?|please remember |yaad rakh|yad rakh|याद रख|یاد رکھ|i (?:like|love|prefer|hate|don't like) |my (?:favou?rite|dog|cat|wife|husband|daughter|son|birthday|project) |mujh?e? .+(?:pasand|acch|acha)|mer[ia] favou?rite|मुझे .+पसंद|मेरा पसंदीदा|مجھے .+پسند)/iu,
  ],
]
export function factFor(line) {
  const t = line.trim()
  if (
    t.length < 4 ||
    t.length > 240 ||
    secret.test(t) ||
    /[?؟]|(?:\b(?:what|how|kya|kaun|kyu|kyun)\b|क्या|کیا)/iu.test(t)
  )
    return
  for (const [slot, pattern] of factPatterns) {
    if (pattern.test(t)) return { slot: slot || t.toLowerCase().replace(/[.!।]+$/u, ''), text: t }
  }
}
