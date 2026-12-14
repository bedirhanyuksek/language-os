import console from 'node:console'
import process from 'node:process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { createServer } from 'vite'
import { planCurriculumTts } from './curriculum-tts.mjs'
import pronunciation from './curriculum-tts-pronunciation.json' with { type: 'json' }
import models from './curriculum-tts-models.json' with { type: 'json' }
import yearOne from '../src/content/year-one-tts-recordings.json' with { type: 'json' }
import russian from '../src/content/russian-tts-recordings.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const content = join(root, 'src/content')
const index = join(content, 'offline-tts-recordings.json')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const whisperBase = 'd01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9'
const sha = /^[a-f0-9]{64}$/u
function transcriptWords(text, language) {
  const normalized = text.normalize('NFC').toLocaleLowerCase(language).replace(/’/gu, "'")
  return (language === 'ru' ? normalized.replace(/ё/gu, 'е') : normalized).match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []
}

// Device-voice activities have no legacy MP3. Reserve a lookup key only at publication.
function sourceFile(current) {
  return current?.supplemental ? `${current.id}.mp3` : current?.bundledFile
}

export function approvedTtsRecording(item, audioReview, modelSha256, current) {
  const { artifact, model, productionId, segments, qc } = item
  const source = sourceFile(current)
  if (!current?.synthetic || current.id !== item.id || current.text !== item.text || current.bundledFile !== item.bundledFile ||
      !/^[a-z0-9.-]+\.mp3$/u.test(source) ||
      !['generated', 'unchanged'].includes(item.status) || !artifact || !sha.test(artifact.sha256) ||
      !sha.test(productionId) || artifact.file !== `${productionId}.${artifact.sha256}.mp3` ||
      model.id !== models[current.language].id || model.license !== models[current.language].license ||
      model.version !== models[current.language].version || model.source !== models[current.language].source ||
      !Number.isFinite(qc?.duration) || qc.duration < .2 || qc.duration > Math.max(5, item.text.split(/\s+/u).length * 3) || !Array.isArray(segments) || !Array.isArray(qc.segmentStarts) ||
      JSON.stringify(segments) !== JSON.stringify(current.segments) || qc.segmentStarts.length !== segments.length || !segments.every(({ voice }) => models[current.language].voices.includes(voice)) ||
      qc.segmentStarts[0] !== 0 ||
      qc.segmentStarts.some((start, i) => !Number.isFinite(start) || start >= qc.duration || i > 0 && start <= qc.segmentStarts[i - 1]) ||
      modelSha256 !== whisperBase || audioReview?.status !== 'matched' || audioReview.sha256 !== artifact.sha256 ||
      audioReview.productionId !== productionId || audioReview.expected !== segments.map(({ text }) => text).join(' ') ||
      !audioReview.recognized?.trim() ||
      transcriptWords(audioReview.expected, current.language).join(' ') !==
        transcriptWords(audioReview.recognized, current.language).join(' ')) return
  const suffix = current.language === 'ru' ? 'silero' : 'kokoro'
  const file = source.replace(/\.mp3$/u, `.${artifact.sha256.slice(0, 12)}.${suffix}.mp3`)
  return {
    file, id: item.id, language: current.language, text: item.text, sha256: artifact.sha256, productionId,
    duration: qc.duration, segmentStarts: qc.segmentStarts, voices: segments.map(({ voice }) => voice),
    model: { id: model.id, version: model.version, source: model.source, license: model.license, attribution: models[current.language].attribution },
    acousticReview: 'pending_human_review',
    asr: { engine: 'Whisper base', modelSha256, status: audioReview.status, recognized: audioReview.recognized },
    ...(current.language === 'ru' ? { pronunciationRisk: 'stress_and_proper_names' } : {}),
  }
}

async function publish(directories) {
  const server = await createServer({ root, configFile: false, logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  try {
    const { materials } = await server.ssrLoadModule('/scripts/curriculum-audio-inventory.ts')
    const indexed = new Map(planCurriculumTts(materials, pronunciation).map((item) => [item.id, item]))
    const next = existsSync(index) ? read(index) : {}
    const copies = []
    for (const directory of directories) {
      const { items } = read(join(directory, 'curriculum-tts-report.json'))
      const reviews = read(join(directory, 'curriculum-tts-asr.json'))
      if (reviews.format !== 1) throw new Error('Desteklenmeyen transkripsiyon raporu.')
      for (const item of items) {
        const current = indexed.get(item.id)
        const source = sourceFile(current)
        if (!source) continue
        const key = `/audio/${source}`
        if (Object.hasOwn(yearOne, key) || Object.hasOwn(russian, key) || Object.hasOwn(next, key)) continue
        const recording = approvedTtsRecording(item, reviews.items[item.id], reviews.modelSha256, current)
        if (!recording) continue
        const path = join(directory, item.artifact.file)
        const legacy = join(content, 'audio', source)
        const target = join(content, 'audio', recording.file)
        if ((!current.supplemental && !existsSync(legacy)) || digest(path) !== recording.sha256) throw new Error(`Ses bütünlüğü geçersiz: ${item.id}`)
        if (existsSync(target) && digest(target) !== recording.sha256) throw new Error(`Ses dosyası çakışıyor: ${recording.file}`)
        copies.push({ path, target })
        next[key] = recording
      }
    }
    for (const { path, target } of copies) if (!existsSync(target)) copyFileSync(path, target)
    writeFileSync(index + '.next', JSON.stringify(Object.fromEntries(Object.entries(next).sort()), null, 2) + '\n')
    renameSync(index + '.next', index)
    console.log(`Üretim paketine yeni eklenen kayıt: ${copies.length}`)
  } finally {
    await server.close()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.length < 3) throw new Error('En az bir denetlenmiş aday klasörü belirt.')
  await publish(process.argv.slice(2))
}
