import { z } from 'zod'
import { goalSchema, idSchema, languageSchema, levelSchema, skillSchema } from '../domain/model'
import { studyContentRevision } from '../domain/study-session'
import { exerciseSchema, type Course, type VocabularyItem } from './schema'
import type { Pedagogy } from './pedagogy-schema'

const text = z.string().trim().min(1)
const senseSchema = z.strictObject({
  id: idSchema.regex(/^(en|ru|es)\.[a-z0-9-]+\.[a-z0-9-]+$/),
  language: languageSchema,
  lemma: text,
  partOfSpeech: text,
  forms: z.record(text, text).optional(),
  band: levelSchema,
  meaning: text,
  example: text,
  usage: text,
  revision: z.number().int().positive(),
  change: text,
  links: z.array(z.strictObject({
    cardId: idSchema, lessonId: idSchema, objectiveId: idSchema, band: levelSchema,
    assessmentRevision: z.string().regex(/^[a-f0-9]{1,8}$/),
  })).min(1),
})
const poolSenseSchema = senseSchema.omit({ links: true }).extend({
  id: idSchema.regex(/^(en|ru|es)\.pool-[a-z0-9-]+\.[a-z0-9-]+$/),
  links: z.tuple([]),
  context: text,
  goals: z.array(goalSchema).min(1),
  useSkills: z.array(skillSchema).min(1),
  pronunciation: text,
  collocations: z.array(text).min(2),
  recognition: z.strictObject({ prompt: text, distractors: z.tuple([text, text]), answerPosition: z.number().int().min(0).max(2) }),
  recall: z.strictObject({ prompt: text, alternatives: z.array(text).optional() }),
  use: z.strictObject({ prompt: text, sample: text, criterion: text }),
  assessmentRevision: z.string().regex(/^[a-f0-9]{1,8}$/),
})
const vocabularySenseSchema = z.union([senseSchema, poolSenseSchema])
export type VocabularySense = z.infer<typeof vocabularySenseSchema>
type PoolSense = z.infer<typeof poolSenseSchema>
type Learning = Pedagogy['vocabulary'][number]

function poolEntry(sense: PoolSense) {
  const cardId = `${sense.id}.card`
  const card: VocabularyItem = {
    id: cardId, term: sense.lemma, meaning: sense.meaning, example: sense.example, context: sense.context,
    partOfSpeech: sense.partOfSpeech, grammar: sense.usage, pronunciation: sense.pronunciation,
  }
  const skill = 'vocabulary' as const
  const options = [...sense.recognition.distractors]
  options.splice(sense.recognition.answerPosition, 0, sense.meaning)
  const learning: Learning = {
    cardId, collocations: sense.collocations, pronunciation: sense.pronunciation,
    recognize: exerciseSchema.parse({ kind: 'single', id: `${cardId}.recognize`, skill, prompt: sense.recognition.prompt,
      options, accepted: sense.meaning, explanation: sense.usage }),
    recall: exerciseSchema.parse({ kind: 'fill', id: `${cardId}.recall`, skill, prompt: sense.recall.prompt,
      accepted: [sense.lemma, ...(sense.recall.alternatives ?? [])], explanation: sense.usage }),
    use: exerciseSchema.parse({ kind: 'open', id: `${cardId}.use`, skill, prompt: sense.use.prompt,
      sample: sense.use.sample, explanation: sense.use.criterion }),
  }
  return { card, learning, senseId: sense.id, sense }
}

export function validateVocabularySenses(input: unknown, courses: Record<Course['language'], Course>) {
  const senses = z.array(vocabularySenseSchema).parse(input)
  const ids = new Set<string>()
  const meanings = new Set<string>()
  const cards = new Set<string>()
  const catalogs = new Map(Object.values(courses).map((course) =>
    [course.language, new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson]))]))
  const poolIds = new Set(Object.values(courses).flatMap((course) => course.unit.lessons
    .flatMap((lesson) => lesson.vocabulary.map(({ id }) => id))))
  for (const sense of senses) {
    const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase(sense.language)
    const meaningKey = JSON.stringify([sense.language, normalize(sense.lemma), normalize(sense.partOfSpeech), normalize(sense.meaning)])
    if (!sense.id.startsWith(sense.language + '.') || ids.has(sense.id) || meanings.has(meaningKey)) {
      throw new Error(`Tekrarlanan veya geçersiz kelime anlamı: ${sense.id}`)
    }
    ids.add(sense.id)
    meanings.add(meaningKey)
    if ('assessmentRevision' in sense) {
      const { card, learning } = poolEntry(sense)
      // Published exercises remain resolvable when further packages are registered.
      if (poolIds.has(card.id) ||
          sense.assessmentRevision !== studyContentRevision([card.term, card.meaning, learning.recognize, learning.recall, learning.use])) {
        throw new Error(`Çakışan veya sürümlenmemiş havuz kartı: ${sense.id}`)
      }
      poolIds.add(card.id)
      continue
    }
    if (!sense.links.some(({ band }) => band === sense.band)) {
      throw new Error(`Kelime hedef bandında ders bulunamadı: ${sense.id}`)
    }
    for (const { cardId, lessonId, objectiveId, band, assessmentRevision } of sense.links) {
      const lesson = catalogs.get(sense.language)?.get(lessonId)
      const card = lesson?.vocabulary.find(({ id }) => id === cardId)
      const learning = lesson?.pedagogy?.vocabulary.find((entry) => entry.cardId === cardId)
      if (cards.has(cardId) || lesson?.objective.id !== objectiveId || lesson.objective.level !== band || !card || !learning) {
        throw new Error(`Geçersiz veya çakışan kelime bağlantısı: ${sense.id} / ${cardId}`)
      }
      // Keep versions of scored cards available for history. A changed answer key needs a new card ID.
      if (assessmentRevision !== studyContentRevision([card.term, card.meaning, learning.recognize, learning.recall, learning.use])) {
        throw new Error(`Sürümlenmemiş kelime alıştırması değişikliği: ${sense.id} / ${cardId}`)
      }
      cards.add(cardId)
    }
  }
  return senses
}

type Entry = {
  lesson?: Course['unit']['lessons'][number]
  card: VocabularyItem
  learning?: Learning
  senseId: string
  sense?: VocabularySense
}
type CourseIndex = { authored: Map<string, VocabularySense>; pool: Map<string, ReturnType<typeof poolEntry>>; cards?: Map<string, Entry> }
const indexes = new WeakMap<Course, CourseIndex>()

export function registerVocabularySenses(courses: Record<Course['language'], Course>, input: unknown) {
  const senses = validateVocabularySenses(input, courses)
  for (const course of Object.values(courses)) {
    const authored = new Map(senses.filter(({ language }) => language === course.language)
      .flatMap((sense) => sense.links.map(({ cardId }) => [cardId, sense] as const)))
    const pool = new Map(senses.filter((sense): sense is PoolSense => sense.language === course.language && 'assessmentRevision' in sense)
      .map((sense) => { const entry = poolEntry(sense); return [entry.card.id, entry] }))
    indexes.set(course, { authored, pool })
  }
}

export function vocabularyIndex(course: Course): ReadonlyMap<string, Entry> {
  const index: CourseIndex = indexes.get(course) ?? { authored: new Map(), pool: new Map() }
  if (!index.cards) {
    const cards = new Map<string, Entry>()
    for (const lesson of course.unit.lessons) {
      const learning = new Map(lesson.pedagogy?.vocabulary.map((entry) => [entry.cardId, entry]))
      for (const card of lesson.vocabulary) {
        const sense = index.authored.get(card.id)
        // Preserve the existing card key in attempts, reviews and backups.
        cards.set(card.id, { lesson, card, learning: learning.get(card.id), senseId: sense?.id ?? `legacy:${card.id}`, sense })
      }
    }
    for (const [id, entry] of index.pool) cards.set(id, entry)
    index.cards = cards
    indexes.set(course, index)
  }
  return index.cards
}

export function vocabularyPool(course: Course): ReadonlyMap<string, ReturnType<typeof poolEntry>> {
  vocabularyIndex(course)
  return indexes.get(course)!.pool
}
