import { createHash } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const localTtsIndex = 'curriculum-tts-local.json'
const checksum = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

export function writeLocalTtsIndex(directory, items) {
  const clips = {}
  for (const item of items) {
    if (!['generated', 'unchanged'].includes(item.status) || !item.artifact || !item.synthetic ||
        !['en', 'ru'].includes(item.language) || !/^[\w.-]+\.mp3$/u.test(item.bundledFile ?? '')) {
      throw new Error(`Yerel pakete alınamadı: ${item.id}`)
    }
    const key = `/audio/${item.bundledFile}`
    if (Object.hasOwn(clips, key)) throw new Error(`Bir ses dosyası iki kez seçildi: ${key}`)
    const { id, text, artifact, productionId, model, qc } = item
    clips[key] = { id, text, artifact, productionId, model: { id: model.id, source: model.source, license: model.license },
      segmentStarts: qc.segmentStarts ?? [] }
  }
  if (!Object.keys(clips).length) throw new Error('Yerel paket için mevcut sentetik kayıt seç.')
  const temporary = join(directory, localTtsIndex + '.next')
  writeFileSync(temporary, JSON.stringify({ format: 1, clips }, null, 2) + '\n')
  renameSync(temporary, join(directory, localTtsIndex))
}

export function verifiedLocalTtsClips(directory) {
  const index = JSON.parse(readFileSync(join(directory, localTtsIndex), 'utf8'))
  if (index.format !== 1 || !Object.keys(index.clips ?? {}).length) throw new Error('Yerel TTS dizini geçersiz.')
  return Object.entries(index.clips).map(([src, clip]) => {
    const { artifact, productionId, model, text, segmentStarts } = clip
    const sha = /^[a-f0-9]{64}$/
    const engine = src.startsWith('/audio/en.') ? 'kokoro-82m-onnx' :
      src.startsWith('/audio/ru.') ? 'silero-v5-cis-base' : undefined
    if (!/^\/audio\/[\w.-]+\.mp3$/u.test(src) || !sha.test(productionId) || !sha.test(artifact.sha256) ||
        artifact.file !== `${productionId}.${artifact.sha256}.mp3` || !text?.trim() ||
        !engine || model.id !== engine || !/^https:\/\//u.test(model.source) ||
        !Array.isArray(segmentStarts) || segmentStarts.some((start, index) =>
          !Number.isFinite(start) || start < 0 || index > 0 && start <= segmentStarts[index - 1])) {
      throw new Error(`Yerel TTS metadatası geçersiz: ${src}`)
    }
    const file = join(directory, artifact.file)
    if (checksum(file) !== artifact.sha256) throw new Error(`Yerel TTS SHA-256 eşleşmiyor: ${src}`)
    return { src, text, model, segmentStarts, file }
  })
}
