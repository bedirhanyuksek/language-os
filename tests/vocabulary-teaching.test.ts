import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyIndex, vocabularyReviewExercise, vocabularyReviewStudy } from '../src/content/vocabulary'
import { contextualVocabularyReviews, package5bContextualVocabularyReviews } from '../src/content/contextual-vocabulary-reviews'
import { assess } from '../src/domain/assessment'
import { vocabularyFeedback, vocabularyTeachingNote } from '../src/domain/vocabulary-feedback'
import { studyContentRevision } from '../src/domain/study-session'
import { finishPlacement, finishTypedReview } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const examples = [
  ['en', 'en.pool-wave2-b1.deadline.card', 'due date', 'appointment'],
  ['ru', 'ru.pool-foundations-a1.kettle.card', 'чайник', 'чашка'],
  ['es', 'es.pool-foundations-a1.bring.card', 'traer', 'llevar'],
] as const

test.each(examples)('%s has a new contextual review with a controlled answer key', (language, cardId, correct, incorrect) => {
  const entry = vocabularyIndex(catalog[language]).get(cardId)!
  const review = vocabularyReviewExercise(entry)!
  expect(review.id).toBe(entry.learning!.recall.id)
  expect(review.prompt).toContain('___')
  expect(review.prompt).not.toBe(entry.learning!.recall.prompt)
  expect(assess(review, correct, language).outcome).toBe('correct')
  expect(assess(review, incorrect, language).outcome).toBe('incorrect')
  expect(assess(entry.learning!.use, 'Bir öğrenci cümlesi', language).outcome).toBe('review_required')
  const feedback = vocabularyFeedback({ stage: 'delayed', card: entry.card, exercise: review, answer: incorrect, language, correct: false })
  expect(feedback.text).toBe(contextualVocabularyReviews[cardId].contrast?.[incorrect])
})

test('36 authored reviews stay on published legacy cards and keep the old correct answers', () => {
  for (const course of Object.values(catalog)) {
    const migrated = [...vocabularyIndex(course).values()].filter(({ card }) => Object.hasOwn(package5bContextualVocabularyReviews, card.id))
    expect(migrated).toHaveLength(12)
    const prompts = new Set(migrated.map(({ delayedRecall }) => delayedRecall?.prompt))
    expect(prompts.size).toBe(12)
    for (const { learning, delayedRecall, card, contextualReview } of migrated) {
      if (learning?.recall.kind !== 'fill' || delayedRecall?.kind !== 'fill') throw new Error(card.id)
      expect(delayedRecall.prompt.match(/___/gu)).toHaveLength(1)
      expect(delayedRecall.prompt.replace('___', delayedRecall.accepted[0])).not.toBe(card.example)
      expect(contextualReview?.guidance).not.toBe(learning.recall.explanation)
      for (const answer of learning.recall.accepted) expect(assess(delayedRecall, answer, course.language).outcome).toBe('correct')
    }
  }
})

test.each(examples)('%s restores a review draft on the exact former exercise and preserves backup history', (language, cardId) => {
  const course = catalog[language]
  const entry = vocabularyIndex(course).get(cardId)!
  const old = studyContentRevision([entry.card, entry.learning])
  expect(vocabularyReviewStudy(entry, old).exercise).toBe(entry.learning?.recall)
  expect(vocabularyReviewStudy(entry).revision).not.toBe(old)
  const day1 = '2026-12-07T07:00:00.000Z'
  const day2 = '2026-12-08T07:00:00.000Z'
  const placed = finishPlacement(initialState({
    id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6', language, estimate: 'A1', target: 'B2',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, language === 'es' ? null : sampleAnswers(course.placement), day1)
  const state = { ...placed, reviews: [{ cardId, step: 0, introducedAt: day1, dueAt: day2 }] }
  expect(() => finishTypedReview(state, course, cardId, entry.card.term, day2, 'unknown-revision')).toThrow(/soru sürümü/)
  const recorded = finishTypedReview(state, course, cardId, entry.card.term, day2, old)
  expect(recorded.reviewHistory.at(-1)?.result).toBe('remembered')
  expect(parseBackup(exportBackup(recorded))).toEqual(recorded)
})

test('feedback distinguishes observable spelling, word order, help and unknown results without guessing an error', () => {
  const entry = vocabularyIndex(catalog.es).get('es.pool-foundations-a1.bus.card')!
  const exercise = vocabularyReviewExercise(entry)!
  const base = { card: entry.card, exercise, language: 'es' as const, stage: 'delayed' as const }
  expect(vocabularyFeedback({ ...base, answer: 'autobus', correct: false }).text).toContain('vurgu')
  expect(vocabularyFeedback({ ...base, answer: '??', correct: false }).text).toContain('eşleşmedi')
  expect(vocabularyFeedback({ ...base, answer: 'autobús', correct: true, supported: true }).text).toContain('İpucuyla')
  expect(vocabularyFeedback({ ...base, answer: 'autobús', correct: true, supported: false }).text).toBe('Doğru hatırladın.')
  expect(vocabularyFeedback({ ...base, answer: 'Bilmiyorum', correct: false, unknown: true }).text).toContain('öğrenme ihtiyacı')
  const order = vocabularyIndex(catalog.en).get('en.pool-wave2-b2.set-out.card')!
  expect(vocabularyFeedback({ ...base, card: order.card, language: 'en', exercise: vocabularyReviewExercise(order)!,
    answer: 'out set', correct: false }).text).toContain('diziliş')
  expect(vocabularyTeachingNote(entry.card, `Bu örnekte “${entry.card.term}”, “${entry.card.meaning}” anlamında. ${entry.card.context}`))
    .toBeUndefined()
  expect(vocabularyTeachingNote(entry.card, 'En autobús, ulaşım aracını belirtir.')).toContain('En autobús')
})
