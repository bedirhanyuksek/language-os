import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyHeadword, vocabularyIndex, vocabularyPool, vocabularyReviewExercise } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const languages = ['en', 'ru', 'es'] as const
const yearOne = (id: string) => /\.pool-year-one-[123]\./u.test(id)
const at = '2026-12-03T08:00:00.000Z'
const due = '2026-12-04T08:00:00.000Z'
const zone = 'Europe/Istanbul'

test.each(languages)('%s new slices add unencountered normalized lemmas and four distinct learning operations', (language) => {
  const course = catalog[language]
  const key = (word: string) => {
    const normalized = vocabularyHeadword(word, language)
    return language === 'es' ? normalized.replace(/^(el|la|los|las) /, '') :
      language === 'ru' ? normalized.normalize('NFD').replace(/\u0301/gu, '').normalize('NFC').replace(/ё/gu, 'е') : normalized
  }
  const older = [...vocabularyIndex(course).values()].filter(({ senseId }) => !yearOne(senseId))
  const oldForms = new Set(older.flatMap(({ card, sense }) =>
    [card.term, sense?.lemma ?? card.term, ...Object.values(sense?.forms ?? {})].map(key)))
  const seen = new Set<string>()
  const prompts = new Set<string>()
  const domains = new Set<string>()
  const added = [...vocabularyPool(course).values()].filter(({ senseId }) => yearOne(senseId))
  expect(added).toHaveLength(300)
  for (const slice of [1, 2, 3]) {
    const block = added.filter(({ sense }) => sense.id.includes(`.pool-year-one-${slice}.`))
    expect(block).toHaveLength(100)
    expect(new Set(block.map(({ sense }) => sense.expansion?.communication.domain)).size).toBe(6)
  }
  for (const { card, sense, learning, delayedRecall } of added) {
    expect(oldForms.has(key(sense.lemma)), sense.id).toBe(false)
    expect(seen.has(key(sense.lemma)), sense.id).toBe(false)
    seen.add(key(sense.lemma))
    const { recognize, recall, use } = learning
    if (!sense.expansion || recognize.kind !== 'single' || use.kind !== 'open' ||
        recall.kind !== 'fill' || delayedRecall?.kind !== 'fill') throw new Error(sense.id)
    domains.add(sense.expansion.communication.domain)
    expect(card.id).toBe(`${sense.id}.card`)
    expect(card.example).toBeTruthy()
    expect(sense.expansion.media.audio).toBeUndefined()
    expect(delayedRecall.prompt).toContain('___')
    for (const exercise of [recognize, recall, use, delayedRecall]) {
      expect(prompts.has(exercise.prompt), sense.id).toBe(false)
      prompts.add(exercise.prompt)
    }
    for (const exercise of [recall, delayedRecall]) {
      for (const answer of exercise.accepted) expect(assess(exercise, answer, language).outcome, sense.id).toBe('correct')
      expect(assess(exercise, '???', language).outcome, sense.id).toBe('incorrect')
    }
    expect(assess(recognize, recognize.accepted, language).outcome).toBe('correct')
    for (const distractor of sense.recognition.distractors) expect(assess(recognize, distractor, language).outcome).toBe('incorrect')
    expect(assess(use, use.sample, language).outcome).toBe('review_required')
  }
  expect(domains.size).toBeGreaterThanOrEqual(5)
})

test.each(languages.flatMap((language) => [1, 2, 3].map((slice) => ({ language, slice }))))(
  '$language slice $slice has a selectable card, delayed review and safe backup', ({ language, slice }) => {
  const course = catalog[language]
  const profile = initialState({ id: 'a8d66e50-f948-45b4-bca4-4e3efc743cc5', language, estimate: 'A1', target: 'A1',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const placed = finishPlacement(profile, course, language === 'es' ? null : sampleAnswers(course.placement), at)
  const belongsToSlice = (id: string) => id.includes(`.pool-year-one-${slice}.`)
  const previous = [...vocabularyPool(course).values()].filter(({ sense }) => !belongsToSlice(sense.id) && sense.band === 'A1')
  const returning = { ...placed, reviews: previous.map(({ card }) => ({
    cardId: card.id, step: 0, introducedAt: '2026-12-02T08:00:00.000Z', dueAt: '2026-12-05T08:00:00.000Z',
  })) }
  const program = dailyProgram(returning, course, at, zone)
  const option = [program.current, ...program.alternatives].find(({ kind }) => kind === 'vocabulary')
  if (option?.kind !== 'vocabulary') throw new Error('Expected an openable lexical plan')
  expect(option.cardIds.every(belongsToSlice)).toBe(true)
  const cardId = option.cardIds[0]
  const tasks = poolVocabularyTasks(course, [cardId], true)
  expect(tasks.map(({ exercise }) => exercise.kind)).toEqual(['single', 'fill', 'open'])
  const saved = finishPoolVocabulary(returning, course, [cardId], sampleAnswers(tasks), at, zone, undefined, undefined, { focused: true })
  expect(saved.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  expect(saved.reviews.at(-1)).toMatchObject({ cardId, dueAt: due })
  const entry = vocabularyIndex(course).get(cardId)!
  expect(vocabularyReviewExercise(entry)?.id).toBe(`${cardId}.delayed`)
  expect(() => finishTypedReview(saved, course, cardId, entry.card.term, '2026-12-04T07:59:59.999Z')).toThrow()
  const reviewed = finishTypedReview(saved, course, cardId, entry.card.term, due)
  expect(parseBackup(exportBackup(reviewed))).toEqual(reviewed)
})
