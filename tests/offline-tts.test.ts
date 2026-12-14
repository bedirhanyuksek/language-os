import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { materials } from '../scripts/curriculum-audio-inventory'
import { inventories } from '../scripts/runtime-audio-inventory'
import manifest from '../src/content/offline-tts-recordings.json'
import pronunciation from '../scripts/curriculum-tts-pronunciation.json'
import { approvedTtsRecording } from '../scripts/curriculum-tts-publish.mjs'
import { planCurriculumTts } from '../scripts/curriculum-tts.mjs'

test('published offline clips match the actual synthetic sources and checked bytes', () => {
  const raw = new Map(materials.map((item) => [item.id, item]))
  const files = new Set<string>()
  const matched = planCurriculumTts(Object.values(manifest).map(({ id }) => raw.get(id)!), pronunciation)
  for (const [source, item] of Object.entries(manifest)) {
    const material = raw.get(item.id)!
    expect(material, item.id).toMatchObject({ text: item.text, synthetic: true })
    const supplemental = 'supplemental' in material && material.supplemental
    const file = supplemental ? `${item.id}.mp3` : 'bundledFile' in material && material.bundledFile
    expect(source).toBe(`/audio/${file}`)
    const current = matched.find(({ id }) => id === item.id)!
    const candidate = {
      ...current, productionId: item.productionId, status: 'generated',
      artifact: { file: `${item.productionId}.${item.sha256}.mp3`, sha256: item.sha256 },
      qc: { duration: item.duration, segmentStarts: item.segmentStarts },
    }
    const review = { ...item.asr, productionId: item.productionId, sha256: item.sha256,
      expected: current.segments!.map(({ text }) => text).join(' ') }
    expect(approvedTtsRecording(candidate, review, item.asr.modelSha256, current), item.id).toEqual(item)
    expect(approvedTtsRecording(candidate, { ...review, recognized: '...' }, item.asr.modelSha256, current)).toBeUndefined()
    expect(approvedTtsRecording(candidate, { ...review, status: 'needs_review' }, item.asr.modelSha256, current)).toBeUndefined()
    expect(item.asr.status).toBe('matched')
    expect(item.asr.recognized).not.toBe('')
    expect(item.acousticReview).toBe('pending_human_review')
    expect(item.model.license).toBe(item.language === 'ru' ? 'MIT' : 'Apache-2.0')
    expect(item.segmentStarts[0]).toBe(0)
    expect(item.segmentStarts.at(-1)).toBeLessThan(item.duration)
    expect(item.voices, item.id).toEqual(matched.find(({ id }) => id === item.id)?.segments?.map(({ voice }) => voice))
    expect(files.has(item.file), item.file).toBe(false)
    files.add(item.file)
    const bytes = readFileSync(new URL(`../src/content/audio/${item.file}`, import.meta.url))
    expect(createHash('sha256').update(bytes).digest('hex'), item.file).toBe(item.sha256)
  }
})

test('runtime replacements reduce eSpeak usage while mismatches and VOA retain their sources', () => {
  for (const language of ['en', 'ru', 'es']) {
    const { before, after } = inventories[language]
    expect(after.engines.eSpeak).toBeLessThan(before.engines.eSpeak)
    const added = after.listeningTasks.filter(({ file }) => file)
    expect(after.availability).toEqual({
      ...before.availability,
      textOnlyListening: before.availability.textOnlyListening - added.filter(({ mode }) => mode === 'script').length,
      deviceVoiceListening: before.availability.deviceVoiceListening - added.filter(({ mode }) => mode === 'device').length,
    })
    expect(Object.keys(after.media)).toEqual(Object.keys(before.media))
  }
  for (const [source, item] of Object.entries(inventories.en.before.media)) {
    if (item.engine === 'VOA') expect(inventories.en.after.media[source]).toEqual(item)
  }
  expect(inventories.ru.after.media['/audio/ru.order.mp3'].engine).toBe('eSpeak')
  expect(inventories.es.after.media['/audio/es.cafe.retry.mp3'].engine).toBe('eSpeak')
})
