import { z } from 'zod'
import { goalSchema, idSchema, languageSchema, levelSchema, skillSchema } from '../domain/model'
import { studyContentRevision } from '../domain/study-session'
import { assess } from '../domain/assessment'
import { exerciseSchema, type Course, type Exercise, type VocabularyItem } from './schema'
import { audioSchema, type Pedagogy } from './pedagogy-schema'
import { canonicalVocabularyAliases, poolRepairs } from './vocabulary-repairs'
import { contextualVocabularyReviews } from './contextual-vocabulary-reviews'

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
export const vocabularyExpansionMetadata = z.strictObject({
  communication: z.strictObject({
    domain: z.enum(['daily', 'social', 'education', 'work', 'travel', 'problem']),
    objectiveId: idSchema,
    outcome: text,
  }),
  delayed: z.strictObject({ context: text, prompt: text, alternatives: z.array(text).optional() }),
  media: z.strictObject({ pronunciation: text, audio: audioSchema.optional() }),
})

const poolSenseSchema = senseSchema.omit({ links: true }).extend({
  id: idSchema.regex(/^(en|ru|es)\.pool-[a-z0-9-]+\.[a-z0-9-]+$/),
  links: z.tuple([]),
  context: text,
  expansion: vocabularyExpansionMetadata.optional(),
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
  const delayedRecall = sense.expansion ? exerciseSchema.parse({
    kind: 'fill', id: `${cardId}.delayed`, skill, prompt: sense.expansion.delayed.prompt,
    accepted: [sense.lemma, ...(sense.expansion.delayed.alternatives ?? [])], explanation: sense.usage,
  }) : undefined
  return { card, learning, senseId: sense.id, sense, delayedRecall, audio: sense.expansion?.media.audio }
}

function poolAssessmentRevision({ card, learning, delayedRecall }: ReturnType<typeof poolEntry>) {
  const revision = [card.term, card.meaning, learning.recognize, learning.recall, learning.use]
  if (delayedRecall) revision.push(delayedRecall)
  return studyContentRevision(revision)
}

function repairPoolSense(sense: PoolSense): PoolSense {
  const repair = poolRepairs[sense.id]
  if (!repair || !sense.expansion) return sense
  const meaning = repair.meaning ?? sense.meaning
  const example = repair.example ?? sense.example
  const pronunciation = repair.pronunciation ?? sense.pronunciation
  const updateMeaning = (prompt: string) => prompt.replace(`“${sense.meaning}”`, `“${meaning}”`)
  const updated: PoolSense = {
    ...sense, meaning, example, pronunciation, revision: sense.revision + 1,
    change: 'Language OS 1.0 Paket 5A katalog onarımı', usage: repair.usage ?? sense.usage,
    collocations: sense.collocations.map((item) => item === sense.example ? example : item),
    recognition: { ...sense.recognition, prompt: sense.recognition.prompt.replace(sense.example, example) },
    recall: { ...sense.recall, prompt: updateMeaning(sense.recall.prompt), alternatives: repair.recallAlternatives ?? sense.recall.alternatives },
    use: { ...sense.use, sample: example },
    expansion: {
      ...sense.expansion,
      communication: { ...sense.expansion.communication, objectiveId: repair.objectiveId ?? sense.expansion.communication.objectiveId },
      delayed: { ...sense.expansion.delayed, prompt: repair.delayedPrompt ?? updateMeaning(sense.expansion.delayed.prompt),
        alternatives: repair.delayedAlternatives ?? sense.expansion.delayed.alternatives },
      media: { ...sense.expansion.media, pronunciation },
    },
  }
  return { ...updated, assessmentRevision: poolAssessmentRevision(poolEntry(updated)) }
}

export function validateVocabularySenses(input: unknown, courses: Record<Course['language'], Course>) {
  const senses = z.array(vocabularySenseSchema).parse(input)
  const ids = new Set<string>()
  const meanings = new Set<string>()
  const lexicalForms = new Map<string, Set<string>>()
  const cards = new Set<string>()
  const catalogs = new Map(Object.values(courses).map((course) =>
    [course.language, new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson]))]))
  const poolIds = new Set(Object.values(courses).flatMap((course) => course.unit.lessons
    .flatMap((lesson) => lesson.vocabulary.map(({ id }) => id))))
  for (const sense of senses) {
    const forms = lexicalForms.get(sense.language) ?? new Set<string>()
    for (const form of Object.values(sense.forms ?? {})) {
      if (vocabularyHeadword(form, sense.language) !== vocabularyHeadword(sense.lemma, sense.language)) forms.add(vocabularyHeadword(form, sense.language))
    }
    lexicalForms.set(sense.language, forms)
  }
  for (const sense of senses) {
    const normalize = (value: string) => vocabularyHeadword(value, sense.language)
    const meaningKey = JSON.stringify([sense.language, normalize(sense.lemma), normalize(sense.partOfSpeech), normalize(sense.meaning)])
    if (!sense.id.startsWith(sense.language + '.') || ids.has(sense.id) || meanings.has(meaningKey)) {
      throw new Error(`Tekrarlanan veya geçersiz kelime anlamı: ${sense.id}`)
    }
    ids.add(sense.id)
    meanings.add(meaningKey)
    if ('assessmentRevision' in sense) {
      const entry = poolEntry(sense)
      const { card } = entry
      if (sense.expansion) {
        const { communication, delayed, media } = sense.expansion
        const lessons = catalogs.get(sense.language)
        const objective = [...lessons?.values() ?? []].find(({ objective }) => objective.id === communication.objectiveId)?.objective
        const contexts = [sense.context, delayed.context].map(normalize)
        const prompts = [sense.recognition.prompt, sense.recall.prompt, sense.use.prompt, delayed.prompt].map(normalize)
        const alternatives = [sense.recall.alternatives, delayed.alternatives].map((options) => [sense.lemma, ...options ?? []].map(normalize))
        if (objective?.level !== sense.band || contexts[0] === contexts[1] || new Set(prompts).size !== prompts.length ||
          alternatives.some((list) => new Set(list).size !== list.length) ||
          lexicalForms.get(sense.language)?.has(normalize(sense.lemma)) ||
          normalize(media.pronunciation) !== normalize(sense.pronunciation) ||
          media.audio && media.audio.locale.split('-')[0] !== sense.language) {
          throw new Error(`Geçersiz kelime genişletme sözleşmesi: ${sense.id}`)
        }
      }
      // Published exercises remain resolvable when further packages are registered.
      if (poolIds.has(card.id) ||
          sense.assessmentRevision !== poolAssessmentRevision(entry)) {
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
  delayedRecall?: Learning['recall']
  contextualReview?: (typeof contextualVocabularyReviews)[string]
  senseId: string
  sense?: VocabularySense
}
type CourseIndex = {
  authored: Map<string, VocabularySense>
  pool: Map<string, ReturnType<typeof poolEntry>>
  previousPool?: Map<string, ReturnType<typeof poolEntry>>
  cards?: Map<string, Entry>
}
const indexes = new WeakMap<Course, CourseIndex>()

export function vocabularyHeadword(value: string, language: Course['language']) {
  return value.normalize('NFC').trim().toLocaleLowerCase(language).replace(/\s+/g, ' ')
}

export function validateVocabularyExpansionPack(input: unknown, courses: Record<Course['language'], Course>) {
  const senses = z.array(poolSenseSchema.required({ expansion: true })).min(1).parse(input)
  const existing = Object.values(courses).flatMap((course) => [...vocabularyIndex(course).values()])
  for (const sense of senses) {
    const normalized = (value: string) => vocabularyHeadword(value, sense.language)
    if ([...vocabularyIndex(courses[sense.language]).values()].some(({ card, sense: authored }) =>
      !authored && normalized(card.term) === normalized(sense.lemma) && normalized(card.meaning) === normalized(sense.meaning))) {
      throw new Error(`Var olan kelime kartıyla çakışıyor: ${sense.id}`)
    }
  }
  const verified = validateVocabularySenses([...new Map(existing.flatMap(({ sense }) => sense ? [[sense.id, sense] as const] : [])).values(), ...senses], courses)
  return verified.slice(-senses.length)
}

export function vocabularyReviewExercise(entry: Entry | undefined) {
  return entry?.delayedRecall ?? entry?.learning?.recall
}

export function vocabularyReviewStudy(entry: Entry, savedRevision?: string) {
  const before = [entry.card, entry.learning]
  const oldRevision = entry.contextualReview && savedRevision ? studyContentRevision(before) : undefined
  if (oldRevision && oldRevision === savedRevision) {
    return { revision: oldRevision, exercise: entry.learning?.recall, context: undefined }
  }
  return {
    revision: studyContentRevision(entry.delayedRecall ? [...before, entry.delayedRecall] : before),
    exercise: vocabularyReviewExercise(entry),
    context: entry.contextualReview?.situation ??
      (entry.sense && 'expansion' in entry.sense ? entry.sense.expansion?.delayed.context : undefined),
  }
}

export function registerVocabularySenses(courses: Record<Course['language'], Course>, input: unknown) {
  const previous = new Map<string, ReturnType<typeof poolEntry>>()
  const repaired = Array.isArray(input) ? input.map((item: VocabularySense) => {
    if (!item || !poolRepairs[item.id]) return item
    const old = poolSenseSchema.parse(item)
    const entry = poolEntry(old)
    if (old.assessmentRevision !== poolAssessmentRevision(entry)) throw new Error(`Geçersiz önceki kelime sürümü: ${old.id}`)
    previous.set(entry.card.id, entry)
    return repairPoolSense(old)
  }) : input
  const senses = validateVocabularySenses(repaired, courses)
  for (const course of Object.values(courses)) {
    const authored = new Map(senses.filter(({ language }) => language === course.language)
      .flatMap((sense) => sense.links.map(({ cardId }) => [cardId, sense] as const)))
    const pool = new Map(senses.filter((sense): sense is PoolSense => sense.language === course.language && 'assessmentRevision' in sense)
      .map((sense) => { const entry = poolEntry(sense); return [entry.card.id, entry] }))
    indexes.set(course, { authored, pool, previousPool: previous })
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
    for (const [id, entry] of cards) {
      const contextualReview = contextualVocabularyReviews[id]
      if (!contextualReview || !entry.learning || entry.delayedRecall) continue
      const delayedRecall = exerciseSchema.parse({
        id: entry.learning.recall.id, skill: 'vocabulary', kind: 'fill',
        prompt: contextualReview.sentence, accepted: contextualReview.accepted, explanation: contextualReview.guidance,
      })
      cards.set(id, { ...entry, contextualReview, delayedRecall })
    }
    index.cards = cards
    indexes.set(course, index)
  }
  return index.cards
}

export function vocabularyPool(course: Course): ReadonlyMap<string, ReturnType<typeof poolEntry>> {
  vocabularyIndex(course)
  return indexes.get(course)!.pool
}

export function previousPoolVocabulary(course: Course, cardId: string) {
  return indexes.get(course)?.previousPool?.get(cardId)
}

export function supersededVocabularySuccess(course: Course, cardId: string, answer?: string) {
  if (!answer) return false
  const previous = previousPoolVocabulary(course, cardId)?.delayedRecall
  const current = vocabularyIndex(course).get(cardId)?.delayedRecall
  if (!previous || !current) return false
  const correct = (exercise: Exercise) => assess(exercise, answer, course.language).outcome === 'correct' ||
    assess(exercise, answer, course.language, 'legacy').outcome === 'correct'
  return correct(previous) && !correct(current)
}

export function canonicalVocabularySense(course: Course, cardId: string) {
  const cards = vocabularyIndex(course)
  return cards.get(canonicalVocabularyAliases.get(cardId) ?? cardId)?.senseId ?? cards.get(cardId)?.senseId
}

export function vocabularyCanonicalCounts(course: Course) {
  const cards = vocabularyIndex(course)
  const senses = [...cards.values()].map((entry) => cards.get(canonicalVocabularyAliases.get(entry.card.id) ?? entry.card.id) ?? entry)
  return {
    cards: cards.size,
    lemmas: new Set(senses.map(({ card, sense }) => vocabularyHeadword(sense?.lemma ?? card.term, course.language))).size,
    senses: new Set(senses.map(({ senseId }) => senseId)).size,
  }
}
