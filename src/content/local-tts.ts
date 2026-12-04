import clips from 'virtual:language-os-local-tts'
import bundledRussian from './russian-tts-recordings.json'
import introUrl from './audio/ru.intro.silero.mp3?url'
import cyrillicUrl from './audio/ru.cyrillic.silero.mp3?url'
import type { ListeningActivity } from './pedagogy-schema'

const bundled: Record<string, (typeof clips)[string]> = {
  '/audio/ru.intro.mp3': { ...bundledRussian['/audio/ru.intro.mp3'], url: introUrl },
  '/audio/ru.cyrillic.mp3': { ...bundledRussian['/audio/ru.cyrillic.mp3'], url: cyrillicUrl },
}

export function localTtsClip(audio: ListeningActivity['audio'], text: string) {
  if (audio.kind !== 'recording' || !audio.synthetic) return
  const local = clips[audio.src]
  const current = bundled[audio.src]
  return local?.text === text ? local : current?.text === text ? current : undefined
}

export function localTtsLabel(id: string) {
  return id === 'kokoro-82m-onnx' ? 'Kokoro 82M' : 'Silero v5 CIS Base'
}
