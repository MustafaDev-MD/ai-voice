type Sound = { rate: number; bytes: ArrayBuffer }
export async function googleSpeech(
  text: string,
  voice: string,
  key: string,
  signal?: AbortSignal,
  request = fetch,
): Promise<Sound> {
  if (!key) throw Error('A Gemini API key is required for this voice.')
  const res = await request('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal,
    body: JSON.stringify({
      model: 'gemini-3.8-flash-tts',
      store: false,
      input: [{ type: 'user_input', content: [{ type: 'text', text }] }],
      response_format: { type: 'audio', mime_type: 'audio/l16' },
      generation_config: { speech_config: [{ voice }] },
    }),
  })
  if (!res.ok) throw Error('Check Gemini TTS access and quota.')
  const payload = await res.json()
  const parts = payload.steps
    .filter((s: any) => s.type === 'model_output')
    .flatMap((s: any) => s.content)
    .filter((p: any) => p.type === 'audio' && p.data)
  const audio = parts.map((p: any) => atob(p.data)).join('')
  if (!audio || audio.length % 2) throw Error('No Gemini speech returned.')
  return { rate: 24000, bytes: Uint8Array.from(audio, (x: string) => x.charCodeAt(0)).buffer }
}
