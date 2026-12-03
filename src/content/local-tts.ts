import clips from 'virtual:language-os-local-tts'
import type { ListeningActivity } from './pedagogy-schema'

export function localTtsClip(audio: ListeningActivity['audio'], text: string) {
  const clip = audio.kind === 'recording' && audio.synthetic ? clips[audio.src] : undefined
  return clip?.text === text ? clip : undefined
}

export function localTtsLabel(id: string) {
  return id === 'kokoro-82m-onnx' ? 'Kokoro 82M' : 'Silero v5 CIS Base'
}
