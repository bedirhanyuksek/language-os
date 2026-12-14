import { existsSync } from 'node:fs'
import { catalog } from '../src/content/catalog'
import { assessmentBank, routeLanguage } from '../src/content/assessment/bank'
import { listeningSources } from '../src/content/assessment/listening-practice'
import { listeningPilotFor } from '../src/content/assessment/listening-pilot'
import offline from '../src/content/offline-tts-recordings.json'
import yearOne from '../src/content/year-one-tts-recordings.json'
import russian from '../src/content/russian-tts-recordings.json'
import { pilotModelForLesson } from '../src/content/pilot-audio'
import type { ListeningActivity } from '../src/content/pedagogy-schema'
import type { Course } from '../src/content/schema'
import { modelAudio } from '../src/content/teaching'
import { vocabularyIndex, vocabularyPool } from '../src/content/vocabulary'

export function runtimeAudioInventory(course: Course, includeNew = true) {
  const recordings: Record<string, { file: string; text: string; model: { id: string } }> = {
    ...Object.fromEntries(Object.entries(russian).map(([source, metadata]) => [source,
      { ...metadata, file: source.split('/').at(-1)!.replace(/\.mp3$/, '.silero.mp3') }])),
    ...yearOne,
    ...(includeNew ? offline : {}),
  }
  const media = new Map<string, { engine: string; source: string }>()
  const listeningTasks: { id: string; mode: 'script' | 'device'; file?: string }[] = []
  const availability = { textOnlyListening: 0, deviceVoiceListening: 0, missingRecording: 0, cardsWithoutAudio: 0, deviceVoiceModels: 0 }
  const exists = (name: string) => existsSync(new URL('../src/content/audio/' + name, import.meta.url))
  function add(audio: ListeningActivity['audio'], text: string) {
    if (audio.kind !== 'recording') return
    const fallback = audio.src.split('/').at(-1)!
    const replacement = audio.synthetic ? recordings[audio.src] : undefined
    const preferred = replacement?.text === text && exists(replacement.file) ? replacement : undefined
    if (!preferred && !exists(fallback)) { availability.missingRecording++; return }
    const originalEngine = !audio.synthetic ? (audio.source.includes('voanews.com') ? 'VOA' : 'human') :
      audio.source.includes('espeak-ng') ? 'eSpeak' : audio.source.includes('Kokoro') ? 'kokoro-82m-onnx' : 'other_synthetic'
    media.set(audio.src, { engine: preferred?.model.id ?? originalEngine, source: preferred?.file ?? fallback })
  }

  for (const lesson of course.unit.lessons) {
    for (const [index, model] of (lesson.teaching?.models ?? []).entries()) {
      const audio = modelAudio(lesson.id, index, course.language, lesson.teaching?.audioMode)
      if (audio.kind === 'synthesis') availability.deviceVoiceModels++
      else add(audio, model.phrase)
    }
    const pilot = pilotModelForLesson(lesson.id)
    if (pilot) add(pilot.audio, pilot.transcript)
    for (const [part, listening] of [
      ['input', lesson.pedagogy?.listening], ['retry', lesson.pedagogy?.receptionRetry?.listening],
    ] as const) {
      if (!listening) continue
      if (listening.audio.kind === 'recording') {
        add(listening.audio, listening.transcript)
        continue
      }
      const id = `${lesson.id}.${part}`
      const clip = recordings[`/audio/${id}.mp3`]
      const file = clip?.text === listening.transcript && exists(clip.file) ? clip.file : undefined
      const mode = lesson.teaching?.audioMode === 'script-practice' ? 'script' : 'device'
      listeningTasks.push({ id, mode, file })
      if (!file) {
        if (mode === 'script') availability.textOnlyListening++
        else availability.deviceVoiceListening++
      }
    }
    if (['en.experience', 'en.routine', 'ru.intro', 'ru.cyrillic'].includes(lesson.id)) {
      const listening = lesson.pedagogy?.diagnostic?.listening
      if (listening) add(listening.audio, listening.transcript)
    }
  }
  const pool = vocabularyPool(course)
  for (const { learning, card } of vocabularyIndex(course).values()) {
    const example = learning?.audio ?? pool.get(card.id)?.audio
    if (example) add(example, card.example)
    else availability.cardsWithoutAudio++
  }
  for (const { audio, transcript } of listeningSources(course)) add(audio, transcript)
  for (const item of assessmentBank) {
    if (!item.transcript || routeLanguage(item.route) !== course.language) continue
    add({ kind: 'recording', src: `/audio/${item.id}.mp3`, synthetic: true, license: 'MIT',
      locale: course.language === 'en' ? 'en-US' : 'ru-RU', source: 'https://github.com/espeak-ng/espeak-ng' }, item.transcript)
  }
  const pilot = listeningPilotFor(course.language)
  if (pilot) add(pilot.audio, pilot.transcript)
  const engines: Record<string, number> = {}
  for (const { engine } of media.values()) engines[engine] = (engines[engine] ?? 0) + 1
  return { engines, availability, listeningTasks, media: Object.fromEntries(media) }
}

export const inventories = Object.fromEntries(Object.values(catalog).map((course) => [
  course.language, { before: runtimeAudioInventory(course, false), after: runtimeAudioInventory(course) },
]))
