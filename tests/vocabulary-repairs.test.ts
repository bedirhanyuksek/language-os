import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyEvidence } from '../src/content/curriculum/language-audit'
import { canonicalVocabularySense, previousPoolVocabulary, vocabularyCanonicalCounts, vocabularyHeadword, vocabularyIndex, vocabularyReviewExercise } from '../src/content/vocabulary'
import { canonicalVocabularyAliases } from '../src/content/vocabulary-repairs'
import { assess } from '../src/domain/assessment'
import { buildOpenReviewRequest, connectedOpenReview, openReviewSnapshot } from '../src/domain/open-review'
import { finishPlacement, finishPoolVocabulary, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-12-04T08:00:00.000Z'
const zone = 'Europe/Istanbul'
const path = {
  senda: 'es.pool-year-one-zz-4.084.card',
  estacada: 'ru.pool-year-one-zz-1.079.card',
  basket: 'en.pool-year-one-2.005.card',
  horno: 'es.pool-year-one-2.004.card',
  panaderia: 'es.pool-year-one-z-1.005.card',
} as const

function learner(language: keyof typeof catalog) {
  const course = catalog[language]
  return finishPlacement(initialState({
    id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6', language, estimate: 'A1', target: 'A2',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, language === 'es' ? null : sampleAnswers(course.placement), at)
}

test('the Spanish delayed path accepts alternatives in a grammatical sentence', () => {
  const task = vocabularyReviewExercise(vocabularyIndex(catalog.es).get(path.senda))!
  expect(task.prompt).toContain('nuestra ___')
  for (const answer of ['senda', 'vereda']) expect(assess(task, answer, 'es').outcome).toBe('correct')
  expect(assess(task, 'sendero', 'es').outcome).toBe('incorrect')
  expect(assess(vocabularyIndex(catalog.es).get(path.senda)!.learning!.recall, 'sendero', 'es').outcome).toBe('correct')
  expect(assess(task, 'carretera', 'es').outcome).toBe('incorrect')
})

test('the Russian case in the teaching model agrees with the adjective and verb', () => {
  const entry = vocabularyIndex(catalog.ru).get(path.estacada)!
  const model = 'У вокзала построили новую эстакаду.'
  expect(entry.card.example).toBe(model)
  expect(entry.card.pronunciation).toBe('эстака́да')
  expect(entry.learning?.recognize.prompt).toContain(model)
  expect(entry.learning?.use).toMatchObject({ sample: model })
  expect(assess(entry.delayedRecall!, 'эстакада', 'ru').outcome).toBe('correct')
})

test('laundry basket and laundry hamper are valid with the same meaning at recall and review', () => {
  const entry = vocabularyIndex(catalog.en).get(path.basket)!
  for (const task of [entry.learning!.recall, vocabularyReviewExercise(entry)!]) {
    expect(assess(task, 'laundry basket', 'en').outcome).toBe('correct')
    expect(assess(task, 'laundry hamper', 'en').outcome).toBe('correct')
    expect(assess(task, 'shopping basket', 'en').outcome).toBe('incorrect')
  }
})

test('the oven and the bakery have different Turkish cues in teaching and recall', () => {
  const cards = vocabularyIndex(catalog.es)
  const oven = cards.get(path.horno)!
  const bakery = cards.get(path.panaderia)!
  expect(oven.card.meaning).toContain('pişirme')
  expect(bakery.card.meaning).toContain('ekmek')
  expect(oven.learning?.recall.prompt).not.toBe(bakery.learning?.recall.prompt)
  expect(oven.learning?.recall.prompt).toContain(oven.card.meaning)
  expect(bakery.learning?.recall.prompt).toContain(bakery.card.meaning)
})

test.each([
  ['es', path.senda, 'sendero', 'remembered'],
  ['en', path.basket, 'laundry hamper', 'again'],
] as const)('preserves the historical %s review verdict and rejects forged answers', (language, cardId, answer, result) => {
  const course = catalog[language]
  const taught = finishPoolVocabulary(learner(language), course, [cardId], sampleAnswers(poolVocabularyTasks(course, [cardId])),
    at, zone, undefined, undefined, { opened: true })
  const history = { cardId, result, mode: 'typed' as const, answer, at: '2026-12-05T08:00:00.000Z' }
  const saved = { ...taught, reviewHistory: [history] }
  expect(parseBackup(exportBackup(saved)).reviewHistory).toEqual([history])
  if (language === 'es') expect(vocabularyEvidence(course, saved).find(({ cardId: id }) => id === cardId))
    .toMatchObject({ delayedRecall: false, historicalDelayedRecall: true })
  expect(() => parseBackup(exportBackup({ ...saved, reviewHistory: [{ ...history, answer: '???', result: 'remembered' }] })))
    .toThrow()
})

test('historical recognition and open snapshots restore with the original card ID', () => {
  const course = catalog.es
  const before = previousPoolVocabulary(course, path.horno)!
  const tasks = poolVocabularyTasks(course, [path.horno])
  const started = learner('es')
  const submitted = finishPoolVocabulary(started, course, [path.horno], sampleAnswers(tasks), at, zone, undefined, undefined, { opened: true })
  const oldRecognition = before.learning.recognize
  const oldUse = before.learning.use
  const saved = { ...submitted, attempts: submitted.attempts.map((attempt) => {
    if (attempt.exerciseId === oldRecognition.id) return { ...attempt, answer: 'fırın', evidence: assess(oldRecognition, 'fırın', 'es') }
    if (attempt.exerciseId === oldUse.id && oldUse.kind === 'open') return {
      ...attempt, openReview: { ...attempt.openReview!, prompt: oldUse.prompt, sample: oldUse.sample },
    }
    return attempt
  }) }
  for (const schemaVersion of [2, 3, 4, 5]) {
    expect(parseBackup(JSON.stringify({ schemaVersion, state: saved })).attempts).toEqual(saved.attempts)
  }
  expect(vocabularyIndex(course).get(path.horno)?.card.meaning).not.toBe(before.card.meaning)
})

test('an already submitted Russian open response keeps its original review revision', () => {
  const course = catalog.ru
  const oldUse = previousPoolVocabulary(course, path.estacada)!.learning.use
  if (oldUse.kind !== 'open') throw new Error('Expected an open vocabulary exercise')
  const tasks = poolVocabularyTasks(course, [path.estacada])
  const saved = finishPoolVocabulary(learner('ru'), course, [path.estacada], sampleAnswers(tasks),
    at, zone, undefined, undefined, { opened: true })
  const attempt = saved.attempts.at(-1)!
  const historical = openReviewSnapshot(oldUse)
  const request = buildOpenReviewRequest(course, attempt, historical)
  expect(request.revision).not.toBe(attempt.openReview?.revision)
  expect(connectedOpenReview(course, request)).toMatchObject({ exercise: historical.prompt, sentence: attempt.answer })
  expect(parseBackup(exportBackup({ ...saved, attempts: saved.attempts.map((item) =>
    item === attempt ? { ...attempt, openReview: historical } : item) })).attempts.at(-1)?.openReview).toEqual(historical)
})

test('counts audited equivalents once without removing cards or merging homographs', () => {
  const expected = {
    en: { cards: 1504, lemmas: 1492, senses: 1493 },
    ru: { cards: 1504, lemmas: 1498, senses: 1498 },
    es: { cards: 1500, lemmas: 1494, senses: 1494 },
  }
  for (const course of Object.values(catalog)) {
    expect(vocabularyCanonicalCounts(course)).toEqual(expected[course.language])
    expect(new Set([...vocabularyIndex(course).values()].map(({ card, sense }) =>
      vocabularyHeadword(sense?.lemma ?? card.term, course.language))).size).toBe(1500)
  }
  for (const [alias, primary] of canonicalVocabularyAliases) {
    const course = catalog[alias.slice(0, 2) as keyof typeof catalog]
    expect(vocabularyIndex(course).has(alias)).toBe(true)
    expect(vocabularyIndex(course).has(primary)).toBe(true)
    expect(canonicalVocabularySense(course, alias)).toBe(canonicalVocabularySense(course, primary))
  }
  expect(canonicalVocabularySense(catalog.en, 'en.cafe.word.2')).not.toBe(canonicalVocabularySense(catalog.en, 'en.rebook.word.1'))
  expect(canonicalVocabularySense(catalog.ru, 'ru.pool-year-one-1.081.card'))
    .not.toBe(canonicalVocabularySense(catalog.ru, 'ru.pool-year-one-z-1.060.card'))
})
