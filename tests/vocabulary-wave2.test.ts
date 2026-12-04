import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyIndex, vocabularyPool } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { dailyPlan, finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyPlan, poolVocabularyTasks } from '../src/domain/progress'
import { initialState, type LearningState } from '../src/domain/state'
import { buildStudyCenter } from '../src/domain/study-center'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const languages = ['en', 'ru'] as const
const bandCounts = [['A1', 50], ['A2', 50], ['B1', 25], ['B2', 25]] as const
const oldTotals = { en: 366, ru: 357, es: 222 }
const now = '2026-11-30T10:00:00.000Z'
const due = '2026-12-01T10:00:00.000Z'
const early = '2026-12-01T09:59:59.999Z'
const zone = 'Europe/Istanbul'
const isYearOne = (id: string) => id.includes('.pool-year-one-')
const isWave2 = (id: string) => id.includes('.pool-wave2-')
const countKey = (value: string, language: string) =>
  value.normalize('NFC').toLocaleLowerCase(language).replace(/[¿?¡!.,]/g, '').replace(/\s+/g, ' ').trim()
const lemmaKey = (value: string, language: string) =>
  value.toLocaleLowerCase(language).normalize('NFD').replace(/\u0301/g, '').normalize('NFC')
    .replace(/ё/g, 'е').replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').trim()

test.each(languages)('%s adds 150 lexical senses without duplicating a catalogue lemma', (language) => {
  const course = catalog[language]
  const entries = [...vocabularyIndex(course).values()].filter(({ senseId }) => !isYearOne(senseId))
  const pool = [...vocabularyPool(course).values()].filter(({ senseId }) => !isYearOne(senseId))
  const wave = pool.filter(({ senseId }) => isWave2(senseId))
  const old = entries.filter(({ senseId }) => !isWave2(senseId))
  const uniqueCount = (rows: typeof entries) => new Set(rows.map(({ card, sense }) =>
    JSON.stringify([countKey(sense?.lemma ?? card.term, language), countKey(card.meaning, 'tr')]))).size
  expect(uniqueCount(old)).toBe(oldTotals[language])
  expect(uniqueCount(entries)).toBe(oldTotals[language] + 150)
  expect(pool).toHaveLength(204)
  expect(wave).toHaveLength(150)
  expect(new Set(wave.map(({ senseId }) => senseId)).size).toBe(150)

  const previousLemmas = new Set(old.flatMap(({ card, sense }) =>
    [card.term, sense?.lemma ?? card.term].map((term) => lemmaKey(term, language))))
  const newLemmas = new Set(wave.map(({ sense }) => lemmaKey(sense.lemma, language)))
  expect(newLemmas.size).toBe(150)
  for (const lemma of newLemmas) expect(previousLemmas.has(lemma), lemma).toBe(false)
  expect(new Set(wave.map(({ sense }) => sense.use.prompt)).size).toBe(150)
  expect(new Set(wave.map(({ sense }) => sense.context)).size).toBeGreaterThanOrEqual(7)

  for (const [band, count] of bandCounts) {
    const entries = wave.filter(({ sense }) => sense.band === band)
    expect(entries).toHaveLength(count)
    expect(entries.filter(({ sense }) => !sense.lemma.includes(' ')).length).toBeGreaterThan(count / 2)
    expect(new Set(entries.map(({ sense }) => sense.partOfSpeech.split(' ')[0]))).toEqual(
      new Set(['isim', 'fiil', 'sıfat', 'zarf', 'iletişim']),
    )
    for (const position of [0, 1, 2]) {
      expect(entries.filter(({ sense }) => sense.recognition.answerPosition === position).length).toBeGreaterThanOrEqual(3)
    }
  }

  expect(wave.some(({ sense }) => sense.change.includes('editoryal inceleme'))).toBe(true)
  const allTaskIds = new Set<string>()
  for (const { sense, card, learning } of wave) {
    expect(card.id).toBe(`${sense.id}.card`)
    expect(sense.links).toEqual([])
    expect(sense.forms).toBeDefined()
    expect(sense.collocations).toHaveLength(2)
    if (language === 'ru') {
      expect(sense.pronunciation).toMatch(/[\u0301ё]/)
      if (sense.partOfSpeech === 'isim') expect(sense.forms?.gender).toBeTruthy()
      if (sense.partOfSpeech === 'fiil') {
        expect(sense.forms?.aspect).toBeTruthy()
        expect(sense.forms?.person).toBeTruthy()
        const counterpart = sense.forms?.pair?.split(' ')[0]
        if (counterpart) {
          expect(previousLemmas.has(lemmaKey(counterpart, language)), sense.id).toBe(false)
          expect(newLemmas.has(lemmaKey(counterpart, language)), sense.id).toBe(false)
        }
      }
    }
    const { recognize, recall, use } = learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open') throw new Error(sense.id)
    expect([recognize.id, recall.id, use.id]).toEqual(['recognize', 'recall', 'use'].map((stage) => `${card.id}.${stage}`))
    for (const task of [recognize, recall, use]) allTaskIds.add(task.id)
    expect(assess(recognize, recognize.accepted, language).outcome).toBe('correct')
    for (const distractor of sense.recognition.distractors) expect(assess(recognize, distractor, language).outcome).toBe('incorrect')
    for (const answer of recall.accepted) expect(assess(recall, answer, language).outcome).toBe('correct')
    expect(assess(recall, '?', language).outcome).toBe('incorrect')
    expect(assess(use, use.sample, language).outcome).toBe('review_required')
    expect(use.sample).not.toBe(sense.example)
  }
  expect(allTaskIds.size).toBe(450)
})

test('the Spanish historical pool and inventory keep their earlier cards', () => {
  expect([...vocabularyPool(catalog.es).keys()].filter((id) => !isYearOne(id))).toHaveLength(54)
  expect([...vocabularyIndex(catalog.es).values()].filter(({ senseId }) => !isYearOne(senseId))).toHaveLength(oldTotals.es)
})

test('all 27 CEFR-band editorial review markers remain open', () => {
  const marked = (['en', 'ru'] as const).flatMap((language) => [...vocabularyPool(catalog[language]).values()]
    .map(({ sense }) => sense)
    .filter((sense) => /CEFR bandı editoryal inceleme adayı/i.test(sense.change)))
  expect(marked).toHaveLength(27)
  expect(marked.every(({ change }) => /inceleme adayı/i.test(change))).toBe(true)
})

function learner(language: 'en' | 'ru', band: typeof bandCounts[number][0]) {
  const course = catalog[language]
  const state = initialState({ id: 'a8d66e50-f948-45b4-bca4-4e3efc743cc5', language, estimate: band, target: band,
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  return finishPlacement(state, course, sampleAnswers(course.placement), now)
}

test.each(languages.flatMap((language) => bandCounts.map(([band]) => ({ language, band }))))(
  '$language $band offers wave-two items in the daily plan and study center at the appropriate level', ({ language, band }) => {
    const course = catalog[language]
    // Simulate a returning learner with the previous independent pool scheduled on a future day.
    const oldCardIds = [...vocabularyPool(course).keys()].filter((id) => !isWave2(id))
    const state: LearningState = { ...learner(language, band), reviews: oldCardIds.map((cardId) => ({
      cardId, step: 0, introducedAt: '2026-11-29T10:00:00.000Z', dueAt: due,
    })) }
    const program = dailyProgram(state, course, now, zone)
    const daily = [program.current, ...program.alternatives].find((plan) => plan.kind === 'vocabulary')!
    const center = buildStudyCenter(state, course, now, zone, 5).options.map(({ plan }) => plan)
      .find((plan) => plan.kind === 'vocabulary')!
    expect(daily.cardIds.length).toBeGreaterThan(center.cardIds.length)
    expect(center.minutes).toBeLessThanOrEqual(5)
    for (const plan of [daily, center]) {
      expect(plan.cardIds.every(isWave2)).toBe(true)
      expect(plan.cardIds.map((id) => vocabularyPool(course).get(id)?.sense.band)).toEqual(plan.cardIds.map(() => band))
    }
    const dueReview = { ...state, reviews: [{ ...state.reviews[0], dueAt: now }, ...state.reviews.slice(1)] }
    expect(buildStudyCenter(dueReview, course, now, zone, 5).options[0].plan.kind).toBe('review')
    expect(poolVocabularyPlan(dueReview, course, now, zone, 0, undefined, 5)).toBeUndefined()
  },
)

test.each(languages)('%s keeps its earlier backup evidence and reviews when a new sense is learned and recalled', (language) => {
  const course = catalog[language]
  const oldCard = `${language}.pool-everyday.1.card`
  const start = learner(language, 'B2')
  const previous = finishPoolVocabulary(start, course, [oldCard], sampleAnswers(poolVocabularyTasks(course, [oldCard])), now, zone)
  const snapshot = JSON.parse(exportBackup(previous)).state
  for (const schemaVersion of [1, 2, 3, 4, 5]) {
    const restored = parseBackup(JSON.stringify({ schemaVersion, state: snapshot }))
    expect(restored.attempts).toEqual(previous.attempts)
    expect(restored.reviews).toEqual(previous.reviews)
  }
  const restored = parseBackup(exportBackup(previous))
  const extra = buildStudyCenter(restored, course, now, zone, 5).options.find(({ plan }) => plan.kind === 'vocabulary')!.plan
  if (extra.kind !== 'vocabulary') throw new Error('Expected new vocabulary')
  const [newCard] = extra.cardIds
  expect(isWave2(newCard)).toBe(true)
  const learned = finishPoolVocabulary(restored, course, [newCard], sampleAnswers(poolVocabularyTasks(course, [newCard])),
    now, zone, '2026-11-30', 5)
  expect(learned.attempts.slice(0, restored.attempts.length)).toEqual(restored.attempts)
  expect(learned.reviews.find(({ cardId }) => cardId === oldCard)).toEqual(restored.reviews[0])
  expect(learned.attempts.slice(restored.attempts.length).map(({ evidence }) => [evidence.observation, evidence.outcome]))
    .toEqual([['recognition', 'correct'], ['controlled_production', 'correct'], ['free_production', 'review_required']])
  expect(learned.reviews.find(({ cardId }) => cardId === newCard)).toMatchObject({ dueAt: due, introducedAt: now })
  expect(poolVocabularyPlan(learned, course, now, zone)?.cardIds).not.toContain(newCard)
  const recall = vocabularyPool(course).get(newCard)!.learning.recall
  if (recall.kind !== 'fill') throw new Error('Expected typed recall')
  expect(() => finishTypedReview(learned, course, newCard, recall.accepted[0], early)).toThrow(/tekrar zamanı/)
  const oldRecall = vocabularyPool(course).get(oldCard)!.learning.recall
  if (oldRecall.kind !== 'fill') throw new Error('Expected older typed recall')
  expect(dailyPlan(learned, course, due, zone)).toMatchObject({ kind: 'review', cardIds: [oldCard] })
  const oldReviewed = finishTypedReview(learned, course, oldCard, oldRecall.accepted[0], due)
  expect(buildStudyCenter(oldReviewed, course, due, zone, 5).options[0].plan)
    .toMatchObject({ kind: 'review', cardIds: [newCard] })
  const reviewed = finishTypedReview(oldReviewed, course, newCard, recall.accepted[0], due)
  expect(reviewed.reviewHistory.at(-1)).toMatchObject({ cardId: newCard, at: due, mode: 'typed', result: 'remembered' })
  expect(parseBackup(exportBackup(reviewed)).reviews).toEqual(reviewed.reviews)
})
