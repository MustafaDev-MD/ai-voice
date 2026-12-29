// The built-in assistant is created only for the lifetime of a web call.
// Store a stable identifier so older Voxa servers can also open these sessions.
export const builtInAssistant = 'voxa:savannah'
export const creditError = 'Vapi credits are exhausted.'
export function outOfCredits(error: unknown, depth = 0): boolean {
  if (depth > 5) return false
  if (typeof error === 'string')
    return /(?:insufficient|out of|no more|not enough|zero|ran out of|run out of) (?:available |remaining )?(?:credits?|funds|balance)|(?:credit[s]?|balance) (?:exhausted|depleted|too low|is too low|is insufficient)|payment required/i.test(
      error.replace(/[_-]/g, ' '),
    )
  if (!error || typeof error !== 'object') return false
  if (Array.isArray(error)) return error.some((item) => outOfCredits(item, depth + 1))
  const e = error as Record<string, unknown>
  return (
    e.status === 402 ||
    e.statusCode === 402 ||
    ['message', 'error', 'reason', 'endedReason', 'code', 'details', 'cause', 'data', 'response'].some((k) =>
      outOfCredits(e[k], depth + 1),
    )
  )
}
export const savannahSample =
  'https://docs.vapi.ai/_fern-files/vapi.docs.buildwithfern.com/2e546c5711500d4c0548915e43f77c45895ea42d618e3b09ac8ee58856e6dae9/static/audio/savannah-sample.wav'

export function savannahCall(context: string, assistant: string, language: string, version: '1' | '2') {
  const options = {
    voice: {
      provider: 'vapi' as const,
      voiceId: 'Savannah',
      version,
      ...(version === '2' && language === 'English' ? { language: 'en-US' as const } : {}),
    },
    backgroundSound: 'off' as const,
    firstMessageMode: 'assistant-waits-for-user' as const,
    artifactPlan: { recordingEnabled: false },
    startSpeakingPlan: { waitSeconds: 0.2 },
    stopSpeakingPlan: { numWords: 3 },
  }
  if (assistant && assistant !== builtInAssistant) return { assistant, overrides: options }
  return {
    assistant: {
      ...options,
      name: 'Voxa',
      model: {
        provider: 'google' as const,
        model: 'gemini-3.1-flash-lite' as const,
        messages: [{ role: 'system' as const, content: context }],
      },
      transcriber: {
        provider: 'deepgram' as const,
        model: 'nova-3' as const,
        language: language === 'English' ? ('en-US' as const) : ('multi' as const),
      },
    },
    overrides: undefined,
  }
}
