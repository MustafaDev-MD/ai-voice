import { useEffect, useRef, useState } from 'react'
import { Play, Square, Check } from 'lucide-react'
import { Dialog } from './Settings'
import { extendedPreview, previewDuration, localNames, localVoice, type Config } from './shared'
import { demoVoices, isDemoVoice } from './demo-voices.ts'
import { expressive } from './delivery.ts'
import scenes from '../demo-samples/river-scenes.json'
const gallery = Object.entries(localNames)
const featured = [expressive, 'river', 'kristin']
const rank = (id: string) => (featured.includes(id) ? featured.indexOf(id) : featured.length)
if (extendedPreview('kristin')) gallery.sort(([a], [b]) => rank(a) - rank(b))
const tones: Record<string, string> = {
  maya: 'Warm',
  amy: 'Clear',
  heart: 'Gentle',
  bella: 'Bright',
  sarah: 'Relaxed',
  nicole: 'Soft',
  sky: 'Light',
  kristin: 'Narrator',
  priyamvada: 'Hindi',
}
export function VoiceGallery({
  cfg,
  close,
  save,
}: {
  cfg: Config
  close: () => void
  save: (p: object) => Promise<void>
}) {
  const [selected, choose] = useState(localVoice(cfg) in localNames ? localVoice(cfg) : 'maya')
  const [playing, play] = useState('')
  const [situation, setSituation] = useState('')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const player = useRef<HTMLAudioElement | null>(null)
  function stop() {
    player.current?.pause()
    player.current = null
    play('')
    setSituation('')
  }
  useEffect(
    () => () => {
      player.current?.pause()
    },
    [],
  )
  async function hear(id: string) {
    stop()
    choose(id)
    warn('')
    if (id === playing) return
    const clip = (player.current = new Audio(extendedPreview(id) || '/samples/' + id + '.wav'))
    if (id === expressive) {
      setSituation(scenes[0].text)
      clip.ontimeupdate = () => {
        if (player.current !== clip) return
        const cue = scenes.filter((scene) => scene.at <= clip.currentTime).at(-1)
        if (cue) setSituation(cue.text)
      }
    }
    clip.onended = () => {
      if (player.current === clip) stop()
    }
    play(id)
    try {
      await clip.play()
    } catch {
      if (player.current === clip) {
        stop()
        warn('Could not play the preview. Please try again.')
      }
    }
  }
  async function apply() {
    stop()
    wait(true)
    try {
      await save({
        geminiPlayback: selected,
        deviceVoice: 'voxa:' + selected,
        ...(selected === 'priyamvada'
          ? { language: 'Hindi' }
          : cfg.language === 'Hindi'
            ? { language: 'English' }
            : {}),
      })
      close()
    } catch {
      warn('Could not save this voice.')
      wait(false)
    }
  }
  return (
    <Dialog title="Try voices" close={close}>
      <div className="settingsBody">
        <p className="help">
          Preview all {Object.keys(localNames).length} voices without a key. Use your favorite with Gemini or
          an on-device model.
        </p>
        <div className="voice-list">
          {gallery.map(([id, name]) => (
            <button
              key={id}
              disabled={busy}
              className={
                'voice-tile ' + (selected === id ? 'selected ' : '') + (id === expressive ? 'expressive' : '')
              }
              aria-pressed={selected === id}
              onClick={() => hear(id)}
            >
              <span className="voice-play">
                {playing === id ? (
                  <Square size={15} fill="currentColor" />
                ) : (
                  <Play size={16} fill="currentColor" />
                )}
              </span>
              <span>
                <strong>{name}</strong>
                <small>
                  {id === expressive
                    ? 'Adapts to what you say'
                    : isDemoVoice(id)
                      ? demoVoices[id].tone
                      : tones[id]}
                  {id === 'priyamvada' ? '' : ' · US'}
                </small>
              </span>
              <span className="voice-meta">
                {selected === id ? (
                  <Check size={15} />
                ) : (
                  isDemoVoice(id) && <span className="voice-new">New</span>
                )}
                {previewDuration(id) > 0 && <span className="voice-duration">{previewDuration(id)}s</span>}
              </span>
              {id === expressive && situation && (
                <span className="voice-situation" aria-live="polite">
                  <span>You</span> “{situation}”
                </span>
              )}
            </button>
          ))}
        </div>
        <p className="help">
          Live speech downloads a voice model on first use. Choosing Priyamvada also selects Hindi.
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
      <div className="actions">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={busy} onClick={apply}>
          Use {localNames[selected]}
        </button>
      </div>
    </Dialog>
  )
}
