import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyIndex, vocabularyPool } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { buildStudyCenter } from '../src/domain/study-center'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const languages = ['en', 'ru', 'es'] as const
const totals = { en: 366, ru: 357, es: 222 }
const now = '2026-11-30T10:00:00.000Z'
const due = '2026-12-01T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const isExpansion = (id: string) => id.includes('.pool-foundations-')
const normal = (value: string, language: string) =>
  value.normalize('NFC').toLocaleLowerCase(language).replace(/[¿?¡!.,]/g, '').replace(/\s+/g, ' ').trim()

test.each(languages)('%s expansion adds 50 distinct, assessable senses with fixed task IDs', (language) => {
  const course = catalog[language]
  const entries = [...vocabularyIndex(course).values()].filter(({ senseId }) => !senseId.includes('.pool-year-one-') && !senseId.startsWith(`${language}.pool-wave2-`))
  const pool = [...vocabularyPool(course).values()].filter(({ senseId }) => !senseId.includes('.pool-year-one-') && !senseId.startsWith(`${language}.pool-wave2-`))
  const expansion = pool.filter(({ senseId }) => isExpansion(senseId))
  const lemmaKey = (value: string) => {
    const key = normal(value, language)
    return language === 'es' ? key.replace(/^(?:el|la|los|las) /, '') : key
  }
  const knownLemmas = new Set(entries.filter(({ card }) => !isExpansion(card.id))
    .flatMap(({ card, sense }) => [lemmaKey(card.term), lemmaKey(sense?.lemma ?? card.term)]))
  const uniqueSenses = new Set(entries.map(({ card, sense }) =>
    JSON.stringify([normal(sense?.lemma ?? card.term, language), normal(card.meaning, 'tr')])))

  expect(uniqueSenses.size).toBe(totals[language])
  expect(pool).toHaveLength(54)
  expect(expansion).toHaveLength(50)
  expect(expansion.filter(({ sense }) => sense.band === 'A1')).toHaveLength(25)
  expect(expansion.filter(({ sense }) => sense.band === 'A2')).toHaveLength(25)
  const usePrompts = new Set<string>()
  const taskIds = new Set<string>()
  for (const { sense, card, learning } of expansion) {
    const key = lemmaKey(sense.lemma)
    expect(knownLemmas.has(key), sense.id).toBe(false)
    knownLemmas.add(key)
    expect(card.id).toBe(`${sense.id}.card`)
    expect(sense.context).toBeTruthy()
    expect(sense.usage).toBeTruthy()
    expect(sense.collocations).toHaveLength(2)

    const { recognize, recall, use } = learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open') throw new Error(sense.id)
    expect([recognize.id, recall.id, use.id]).toEqual(['recognize', 'recall', 'use'].map((suffix) => `${card.id}.${suffix}`))
    for (const exercise of [recognize, recall, use]) taskIds.add(exercise.id)
    expect(assess(recognize, recognize.accepted, language).outcome).toBe('correct')
    const distractors = recognize.options.filter((option) => option !== recognize.accepted)
    expect(new Set(distractors).size).toBe(2)
    for (const distractor of distractors) expect(assess(recognize, distractor, language).outcome).toBe('incorrect')
    for (const answer of recall.accepted) expect(assess(recall, answer, language).outcome).toBe('correct')
    expect(assess(recall, '?', language).outcome).toBe('incorrect')
    expect(assess(use, use.sample, language).outcome).toBe('review_required')
    expect(use.sample).not.toBe(sense.example)
    usePrompts.add(use.prompt)
  }
  expect(taskIds.size).toBe(150)
  expect(usePrompts.size).toBe(50)
  const phraseCount = expansion.filter(({ sense }) => sense.lemma.includes(' ')).length
  expect(phraseCount).toBeGreaterThanOrEqual(10)
  expect(phraseCount).toBeLessThanOrEqual(20)
  for (const band of ['A1', 'A2']) {
    const items = expansion.filter(({ sense }) => sense.band === band).map(({ sense }) => sense)
    expect(new Set(items.map(({ partOfSpeech }) => partOfSpeech.split(' ')[0]))).toEqual(
      new Set(['isim', 'fiil', 'sıfat', 'zarf', 'iletişim']),
    )
    expect(new Set(items.map(({ context }) => context)).size).toBeGreaterThanOrEqual(4)
  }
})

test.each(languages)('%s new senses reach both planners and preserve earlier evidence and review dates', (language) => {
  const course = catalog[language]
  const profile = initialState({ id: 'a8d66e50-f948-45b6-b4ca-4e3efc743cc5', language, estimate: 'A2', target: 'A2',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const placed = finishPlacement(profile, course, language === 'es' ? null : sampleAnswers(course.placement), now)
  const oldCard = `${language}.pool-everyday.1.card`
  const prior = finishPoolVocabulary(placed, course, [oldCard], sampleAnswers(poolVocabularyTasks(course, [oldCard])), now, zone)
  const restored = parseBackup(exportBackup(prior))
  const program = dailyProgram(restored, course, now, zone)
  const daily = [program.current, ...program.alternatives].find((plan) => plan.kind === 'vocabulary')
  const extra = buildStudyCenter(restored, course, now, zone, 30).options.map(({ plan }) => plan)
    .find((plan) => plan.kind === 'vocabulary')
  expect(daily?.cardIds.some(isExpansion)).toBe(true)
  expect(extra?.cardIds.some(isExpansion)).toBe(true)
  expect(daily?.cardIds).not.toContain(oldCard)
  expect(extra?.cardIds).not.toContain(oldCard)

  const newCard = extra!.cardIds.find(isExpansion)!
  const learned = finishPoolVocabulary(restored, course, [newCard], sampleAnswers(poolVocabularyTasks(course, [newCard])),
    now, zone, '2026-11-30', 30)
  const reloaded = parseBackup(exportBackup(learned))
  expect(reloaded.reviews.filter(({ cardId }) => cardId === oldCard)).toEqual(restored.reviews)
  expect(reloaded.attempts.slice(0, restored.attempts.length)).toEqual(restored.attempts)
  expect(reloaded.attempts.slice(restored.attempts.length).map(({ evidence }) => evidence.observation))
    .toEqual(['recognition', 'controlled_production', 'free_production'])
  expect(reloaded.activity.at(-1)).toMatchObject({ kind: 'vocabulary', extraDay: '2026-11-30' })
  expect(reloaded.reviews.find(({ cardId }) => cardId === newCard)).toMatchObject({ dueAt: due, introducedAt: now })
  const recall = vocabularyPool(course).get(newCard)!.learning.recall
  if (recall.kind !== 'fill') throw new Error('Expected typed recall')
  expect(() => finishTypedReview(reloaded, course, newCard, recall.accepted[0], '2026-12-01T09:59:59.999Z')).toThrow(/tekrar zamanı/)
  expect(finishTypedReview(reloaded, course, newCard, recall.accepted[0], due).reviewHistory.at(-1))
    .toMatchObject({ cardId: newCard, at: due, mode: 'typed', result: 'remembered' })
})

test('the next-wave contract validates a lexical identity, two contexts, alternatives and media metadata', async () => {
  const { vocabularyExpansionMetadata } = await import('../src/content/vocabulary')
  const valid = {
    communication: { domain: 'daily', objectiveId: 'en.identity.form', outcome: 'Ask where a safety kit is kept' },
    delayed: { context: 'At a campsite, ask the host for a safety kit', prompt: 'Ask where to find the ___.', alternatives: ['first-aid kit'] },
    media: { pronunciation: 'first aid kit', audio: { kind: 'synthesis', locale: 'en-US', rate: .85 } },
  }
  expect(vocabularyExpansionMetadata.safeParse(valid).success).toBe(true)
  expect(vocabularyExpansionMetadata.safeParse({ ...valid, delayed: { ...valid.delayed, prompt: '' } }).success).toBe(false)
  expect(vocabularyExpansionMetadata.safeParse({ ...valid, communication: { ...valid.communication, domain: 'general' } }).success).toBe(false)
  expect(vocabularyExpansionMetadata.safeParse({ ...valid, media: { ...valid.media, audio: { ...valid.media.audio, rate: 5 } } }).success).toBe(false)
})

test('all 1242 existing normalized headwords remain addressable by their original cards', () => {
  const unique = languages.flatMap((language) => [...new Set([...vocabularyIndex(catalog[language]).values()]
    .filter(({ senseId }) => !senseId.includes('.pool-year-one-')).map(({ card, sense }) => language + ':' + (sense?.lemma ?? card.term).normalize('NFC').trim().toLocaleLowerCase(language)))])
  expect(unique).toHaveLength(1242)
})

test('a validated future card schedules its distinct recall and leaves old card identities intact', async () => {
  const { registerVocabularySenses, validateVocabularyExpansionPack, vocabularyReviewExercise } = await import('../src/content/vocabulary')
  const { studyContentRevision } = await import('../src/domain/study-session')
  const { exerciseSchema } = await import('../src/content/exercise-schema')
  const course = catalog.en
  const objective = course.unit.lessons.find(({ id }) => id === 'en.identity')!.objective
  const id = 'en.pool-package2-fixture.1'
  const meaning = 'durulamak'
  const lemma = 'rinse'
  const usage = 'Rinse, suyla durulamak anlamına gelir.'
  const recognition = { prompt: 'A sign says “Rinse the cups.” What must you do?', distractors: ['bardakları saymak', 'bardakları saklamak'], answerPosition: 0 }
  const recall = { prompt: 'You washed the mug. Now ___ it under clean water.' }
  const use = { prompt: 'Leave a brief cleanup note for a colleague.', sample: 'Please rinse the jug.', criterion: 'Notta durulama işlemi anlaşılmalı.' }
  const delayed = { context: 'At a campsite, after washing a cooking pan', prompt: 'Keep the pan under clean running water to ___ it.', alternatives: ['rinse off'] }
  const exercise = (suffix: string, fields: object) => exerciseSchema.parse({ id: `${id}.card.${suffix}`, skill: 'vocabulary', ...fields })
  const entry = { id, language: 'en', band: objective.level, lemma, partOfSpeech: 'verb', forms: { past: 'rinsed' }, meaning,
    example: 'Rinse the cups in cold water.', usage, revision: 1, change: 'Fixture', links: [],
    context: 'Cleaning reusable cups after a work meeting', goals: ['general'], useSkills: ['writing'], pronunciation: 'rinse',
    collocations: ['rinse the cups', 'rinse with water'], recognition, recall, use,
    expansion: { communication: { domain: 'daily', objectiveId: objective.id, outcome: 'Give a simple cleanup instruction.' },
      media: { pronunciation: 'rinse' }, delayed },
    assessmentRevision: studyContentRevision([lemma, meaning,
      exercise('recognize', { kind: 'single', prompt: recognition.prompt, options: [meaning, ...recognition.distractors], accepted: meaning, explanation: usage }),
      exercise('recall', { kind: 'fill', prompt: recall.prompt, accepted: [lemma], explanation: usage }),
      exercise('use', { kind: 'open', prompt: use.prompt, sample: use.sample, explanation: use.criterion }),
      exercise('delayed', { kind: 'fill', prompt: delayed.prompt, accepted: [lemma, ...delayed.alternatives], explanation: usage }),
    ]),
  }
  expect(validateVocabularyExpansionPack([entry], catalog)).toHaveLength(1)
  expect(() => validateVocabularyExpansionPack([entry, { ...entry, id: 'en.pool-package2-fixture.2', lemma: 'rinsed', forms: {} }], catalog)).toThrow(/sözleşmesi/)
  expect(() => validateVocabularyExpansionPack([{ ...entry, expansion: { ...entry.expansion,
    delayed: { ...delayed, context: entry.context } } }], catalog)).toThrow(/sözleşmesi/)
  const scratch = { ...catalog, en: { ...course } }
  registerVocabularySenses(scratch, [entry, ...languages.filter((language) => language !== 'en')
    .flatMap((language) => [...vocabularyPool(catalog[language]).values()].map(({ sense }) => sense))])
  const cardId = `${id}.card`
  expect(vocabularyReviewExercise(vocabularyIndex(scratch.en).get(cardId))?.prompt).toBe(delayed.prompt)
  const learner = finishPlacement(initialState({
    id: 'a6e19883-5e9f-44be-bf6e-fcfaa3ead21d', language: 'en', estimate: 'A1', target: 'A1',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), scratch.en, sampleAnswers(scratch.en.placement), now)
  const taught = finishPoolVocabulary(learner, scratch.en, [cardId], sampleAnswers(poolVocabularyTasks(scratch.en, [cardId])),
    now, zone, undefined, undefined, { opened: true })
  expect(() => finishTypedReview(taught, scratch.en, cardId, 'rinse off', now)).toThrow()
  expect(finishTypedReview(taught, scratch.en, cardId, 'rinse off', due).reviewHistory.at(-1)?.result).toBe('remembered')
})
