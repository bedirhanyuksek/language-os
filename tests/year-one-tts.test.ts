import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { materials } from '../scripts/curriculum-audio-inventory'
import assets from '../src/content/year-one-tts-recordings.json'

test('offline TTS replacements match the published synthetic sources, bytes and model provenance', () => {
  const count = { en: 0, ru: 0 }
  for (const [source, recording] of Object.entries(assets)) {
    const material = materials.find((item) => 'bundledFile' in item && 'synthetic' in item &&
      item.synthetic && source === `/audio/${item.bundledFile}` && recording.text === item.text)
    expect(material, source).toBeDefined()
    if (material?.language !== 'en' && material?.language !== 'ru') throw new Error(source)
    count[material.language]++
    expect(recording.model.id).toBe(material.language === 'en' ? 'kokoro-82m-onnx' : 'silero-v5-cis-base')
    expect(recording.acousticReview).toBe('pending_human_review')
    expect(recording.segmentStarts[0]).toBe(0)
    const bytes = readFileSync(new URL(`../src/content/audio/${recording.file}`, import.meta.url))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(recording.sha256)
  }
  expect(count).toEqual({ en: 15, ru: 9 })
})
