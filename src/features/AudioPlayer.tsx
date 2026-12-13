import { useEffect, useRef, useState } from 'react'
import { localTtsClip, localTtsLabel } from '../content/local-tts'
import type { ListeningActivity } from '../content/pedagogy-schema'

const recordings = import.meta.glob<string>('../content/audio/*.mp3', { eager: true, import: 'default', query: '?url' })

export function AudioPlayer({ audio, text, label = 'Dinle', onEnd, onStart, onUnavailable, requireFullPlayback, startAt, replaySegment }: {
  audio: ListeningActivity['audio']; text: string; label?: string
  onEnd?: () => void; onStart?: () => void; onUnavailable?: () => void
  requireFullPlayback?: boolean
  startAt?: number
  replaySegment?: number
}) {
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const [recordingAttempt, setRecordingAttempt] = useState(0)
  const [fallbackFor, setFallbackFor] = useState<string>()
  const [failedRecording, setFailedRecording] = useState<string>()
  const speech = useRef<SpeechSynthesisUtterance | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    if (speech.current) {
      speech.current.onend = null
      speech.current.onerror = null
      window.speechSynthesis?.cancel()
    }
  }, [])
  function unavailable() {
    window.clearTimeout(timer.current)
    if (speech.current) {
      speech.current.onend = null
      speech.current.onerror = null
      speech.current = null
      window.speechSynthesis?.cancel()
    }
    setPlaying(false)
    setMessage(audio.kind === 'recording' ? 'Ses kaydı açılamadı.' :
      'Bu cihazda uygun yerel ses açılamadı. Ses paketini kontrol edip tekrar deneyebilirsin.')
    onUnavailable?.()
  }
  function play() {
    if (audio.kind !== 'synthesis' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      unavailable()
      return
    }
    const voices = window.speechSynthesis.getVoices().filter((voice) => voice.localService)
    const locale = audio.locale.toLowerCase()
    const voice = voices.find((item) => item.lang.toLowerCase().replace('_', '-') === locale) ??
      voices.find((item) => item.lang.toLowerCase().split(/[-_]/)[0] === locale.split('-')[0])
    if (!voice) { unavailable(); return }
    const utterance = new SpeechSynthesisUtterance(text)
    speech.current = utterance
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = audio.rate
    utterance.onend = () => {
      window.clearTimeout(timer.current)
      speech.current = null
      setPlaying(false)
      setMessage('')
      onEnd?.()
    }
    utterance.onerror = unavailable
    setMessage('')
    setPlaying(true)
    timer.current = window.setTimeout(unavailable, 60_000)
    onStart?.()
    window.speechSynthesis.speak(utterance)
  }
  const candidate = localTtsClip(audio, text)
  const local = candidate?.url === fallbackFor ? undefined : candidate
  const replayAt = local ? local.segmentStarts[replaySegment ?? 0] : startAt
  if (audio.kind === 'recording') {
    const localPilot = import.meta.env.DEV && import.meta.env.VITE_PILOT_AUDIO_REVIEW === '1' && audio.src.startsWith('/audio/pilot.')
    const legacy = recordings[`../content${audio.src}`] ?? (localPilot || audio.src.startsWith('/audio-packs/') ? audio.src : undefined)
    const src = local?.url ?? legacy
    const hasFailed = failedRecording === src && Boolean(src)
    if (!src) return <p role="status">Bu çalışma için oynatılabilir ses kaydı yok.</p>
    return <>
      {!hasFailed && <audio key={recordingAttempt} controls preload="none" src={src}
        onPlay={onStart} onLoadedMetadata={({ currentTarget }) => {
          if (replayAt !== undefined && replayAt > 0 && replayAt < currentTarget.duration) currentTarget.currentTime = replayAt
        }} onEnded={({ currentTarget: { played, duration } }) => {
          if (requireFullPlayback) {
            const complete = Number.isFinite(duration) && played.length === 1 &&
              played.start(0) <= 0.15 && played.end(0) >= duration - 0.15
            if (!complete) {
              setMessage('Soruları açmak için kaydı başından sonuna kadar dinle.')
              return
            }
            setMessage('')
            setRecordingAttempt((attempt) => attempt + 1)
          }
          onEnd?.()
        }} onError={() => {
          if (local && legacy && local.url !== legacy) {
            setFallbackFor(local.url)
            setMessage('Yedek ses hazır. Dinlemek için oynat düğmesine bas.')
            return
          }
          setFailedRecording(src)
          unavailable()
        }} aria-label={label} />}
      {audio.synthetic && <p><small>{local ? `Sentetik ses · ${localTtsLabel(local.model.id)}` : 'Sentetik ses · doğal konuşma incelemesi bekliyor'}</small></p>}
      {hasFailed && <button type="button" className="secondary" onClick={() => {
        setMessage('')
        setFailedRecording(undefined)
        setRecordingAttempt((attempt) => attempt + 1)
      }}>Sesi yeniden yükle</button>}
      {message && <p role="status">{message}</p>}
    </>
  }
  return <>
    <button type="button" className="secondary" disabled={playing} onClick={play}>{playing ? 'Ses çalıyor…' : label}</button>
    {message && <p role="status">{message}</p>}
  </>
}
