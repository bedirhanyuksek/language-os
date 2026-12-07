import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyIndex, vocabularyReviewStudy } from '../src/content/vocabulary'
import { package5cContextualVocabularyReviews } from '../src/content/contextual-vocabulary-reviews'
import { vocabularyEvidence } from '../src/content/curriculum/language-audit'
import { dailyProgram } from '../src/domain/daily-program'
import { dueCards, finishPlacement, finishTypedReview } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'
import { assess } from '../src/domain/assessment'
import { studyContentRevision } from '../src/domain/study-session'

test.each([
  ['en', 'en.opinion.word.1', 'suggest a change'],
  ['ru', 'ru.pool-foundations-a1.fridge.card', 'холодильник'],
  ['es', 'es.pool-foundations-a1.map.card', 'mapa'],
] as const)('%s opens a distinct review while retaining the published draft', (language, id, answer) => {
  const entry = vocabularyIndex(catalog[language]).get(id)!
  const old = studyContentRevision([entry.card, entry.learning])
  const current = vocabularyReviewStudy(entry)
  expect(current.revision).not.toBe(old)
  expect(current.exercise?.id).toBe(entry.learning?.recall.id)
  expect(current.exercise?.prompt).toContain('___')
  expect(current.exercise?.prompt).not.toBe(entry.learning?.recall.prompt)
  expect(assess(current.exercise!, answer, language).outcome).toBe('correct')
  expect(vocabularyReviewStudy(entry, old).exercise).toBe(entry.learning?.recall)
})

test.each([
  ['en', 1504, 506],
  ['ru', 1504, 498],
  ['es', 1500, 210],
] as const)('%s covers all %i cards with a different delayed task (%i migrated)', (language, total, migrated) => {
  const entries = [...vocabularyIndex(catalog[language]).values()]
  const authored = entries.filter(({ card }) => Object.hasOwn(package5cContextualVocabularyReviews, card.id))
  expect(entries).toHaveLength(total)
  expect(entries.filter(({ delayedRecall }) => delayedRecall)).toHaveLength(total)
  expect(authored).toHaveLength(migrated)
  expect(Object.keys(package5cContextualVocabularyReviews).filter((id) => id.startsWith(language + '.'))).toHaveLength(migrated)
  expect(new Set(authored.map(({ delayedRecall }) => delayedRecall?.prompt)).size).toBe(migrated)

  const words = (value: string) => value.normalize('NFC').toLocaleLowerCase(language)
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  for (const { card, learning, delayedRecall, contextualReview } of authored) {
    if (!learning || delayedRecall?.kind !== 'fill' || !contextualReview) throw new Error(card.id)
    expect(delayedRecall.id, card.id).toBe(learning.recall.id)
    expect(delayedRecall.prompt.match(/___/gu), card.id).toHaveLength(1)
    expect(words(delayedRecall.prompt), card.id).not.toBe(words(learning.recall.prompt))
    expect(words(delayedRecall.prompt.replace('___', delayedRecall.accepted[0])), card.id).not.toBe(words(card.example))
    expect(words(contextualReview.situation), card.id).not.toBe(words(card.context))
    expect(contextualReview.guidance.trim(), card.id).not.toBe('')
    for (const answer of delayedRecall.accepted) {
      expect(' ' + words(delayedRecall.prompt) + ' ', card.id).not.toContain(' ' + words(answer) + ' ')
      expect(assess(delayedRecall, answer, language).outcome, card.id).toBe('correct')
    }
    expect(assess(delayedRecall, '???', language).outcome, card.id).toBe('incorrect')
    expect(assess(learning.use, 'Example response', language).outcome, card.id).toBe('review_required')
  }
})

test.each([
  ['en', 'en.opinion.word.1', 'propose a change', 'change to the timetable'],
  ['ru', 'ru.pool-foundations-a1.cheese.card', 'сыра', 'сыр'],
  ['es', 'es.horario-servicio.word.3', 'estar abierta', 'estar abierto'],
] as const)('%s schedules the new contextual task after 24 hours and preserves records on restore', (language, cardId, correct, incorrect) => {
  const course = catalog[language]
  const day1 = '2026-12-07T08:00:00.000Z'
  const day2 = '2026-12-08T08:00:00.000Z'
  const justBeforeDue = '2026-12-08T07:59:59.999Z'
  const placed = finishPlacement(initialState({
    id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6', language, estimate: 'A1', target: 'B2',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, language === 'es' ? null : sampleAnswers(course.placement), day1)
  const scheduled = { ...placed, reviews: [{ cardId, step: 0, introducedAt: day1, dueAt: day2 }] }
  expect(dueCards(scheduled, justBeforeDue)).toEqual([])
  expect(dailyProgram(scheduled, course, day2, 'Europe/Istanbul').current).toMatchObject({ kind: 'review', cardIds: [cardId] })

  const entry = vocabularyIndex(course).get(cardId)!
  const oldRevision = studyContentRevision([entry.card, entry.learning])
  const current = vocabularyReviewStudy(entry)
  const missed = finishTypedReview(scheduled, course, cardId, incorrect, day2, current.revision)
  expect(missed.reviewHistory.at(-1)).toMatchObject({ answer: incorrect, result: 'again' })
  const remembered = finishTypedReview(scheduled, course, cardId, correct, day2, current.revision)
  expect(remembered.reviewHistory.at(-1)).toMatchObject({ answer: correct, result: 'remembered' })
  const historical = finishTypedReview(scheduled, course, cardId, entry.card.term, day2, oldRevision)
  expect(historical.reviewHistory.at(-1)).toMatchObject({ answer: entry.card.term, result: 'remembered' })
  expect(parseBackup(exportBackup(historical))).toEqual(historical)
  expect(parseBackup(exportBackup(remembered))).toEqual(remembered)
  expect(vocabularyEvidence(course, historical).find((item) => item.cardId === cardId))
    .toMatchObject({ delayedRecall: true, historicalDelayedRecall: false })
})
