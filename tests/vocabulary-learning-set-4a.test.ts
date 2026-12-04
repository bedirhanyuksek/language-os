import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyHeadword, vocabularyIndex, vocabularyPool, vocabularyReviewExercise } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { dailyStudyProgress, finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const languages = ['en', 'ru', 'es'] as const
const at = '2026-12-04T08:00:00.000Z'
const due = '2026-12-05T08:00:00.000Z'
const zone = 'Europe/Istanbul'
const previousPackage = '.pool-year-one-next-'
const currentPackage = '.pool-year-one-z-'
const latestPackage = '.pool-year-one-zz-'
const packageOrder = [previousPackage, currentPackage, latestPackage]
const latestCounts = { en: [95, 91], ru: [100, 94], es: [120, 120, 120, 118] }
const slices = languages.flatMap((language) => [
  ...[1, 2].map((slice) => ({ language, slice, packageId: previousPackage, count: 125 })),
  ...[1, 2].map((slice) => ({ language, slice, packageId: currentPackage, count: slice === 1 ? 150 : 100 })),
  ...latestCounts[language].map((count, index) => ({ language, slice: index + 1, packageId: latestPackage, count })),
])
const countsBefore = {
  [previousPackage]: { en: 814, ru: 806, es: 522 },
  [currentPackage]: { en: 1064, ru: 1056, es: 772 },
  [latestPackage]: { en: 1314, ru: 1306, es: 1022 },
}

test.each(slices)('$packageId$language/$slice uses unique vocabulary and assessable contexts', ({ language, slice, packageId, count }) => {
  const course = catalog[language]
  const selected = `${packageId}${slice}.`
  const normalize = (word: string) => {
    const key = vocabularyHeadword(word, language)
    if (language === 'es') return key.replace(/^(el|la|los|las) /, '')
    if (language === 'ru') return key.normalize('NFD').replace(/\u0301/gu, '').normalize('NFC').replace(/ё/gu, 'е')
    return key
  }
  const index = [...vocabularyIndex(course).values()]
  const before = packageOrder.slice(packageOrder.indexOf(packageId))
  const previous = index.filter(({ senseId }) => !before.some((prefix) => senseId.includes(prefix)))
  expect(new Set(previous.map(({ card, sense }) => vocabularyHeadword(sense?.lemma ?? card.term, language))).size)
    .toBe(countsBefore[packageId as keyof typeof countsBefore][language])
  expect(new Set(index.map(({ card, sense }) => vocabularyHeadword(sense?.lemma ?? card.term, language))).size).toBe(1500)
  const outside = [...vocabularyIndex(course).values()].filter(({ senseId }) => !senseId.includes(selected))
  const known = new Set(outside.flatMap(({ card, sense }) =>
    [card.term, sense?.lemma ?? card.term, ...Object.values(sense?.forms ?? {})].map(normalize)))
  const prompt = new Set<string>()
  const entries = [...vocabularyPool(course).values()].filter(({ senseId }) => senseId.includes(selected))
  expect(entries).toHaveLength(count)
  const domains = [...vocabularyPool(course).values()].filter(({ senseId }) => senseId.includes(packageId))
    .map(({ sense }) => sense.expansion?.communication.domain)
  expect(new Set(domains).size).toBe(6)
  for (const { sense, learning, delayedRecall } of entries) {
    expect(known.has(normalize(sense.lemma)), sense.id).toBe(false)
    known.add(normalize(sense.lemma))
    const { recognize, recall, use } = learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open' || delayedRecall?.kind !== 'fill') throw new Error(sense.id)
    expect(sense.expansion?.media.audio).toBeUndefined()
    expect(delayedRecall.prompt).toContain('___')
    expect(sense.recognition.prompt).toContain(sense.example)
    expect(sense.use.sample).toBe(sense.example)
    expect(delayedRecall.prompt.replace('___', sense.lemma)).not.toContain(sense.example)
    for (const exercise of [recognize, recall, use, delayedRecall]) {
      expect(prompt.has(exercise.prompt), sense.id).toBe(false)
      prompt.add(exercise.prompt)
    }
    expect(assess(recognize, recognize.accepted, language).outcome).toBe('correct')
    for (const option of sense.recognition.distractors) expect(assess(recognize, option, language).outcome).toBe('incorrect')
    for (const exercise of [recall, delayedRecall]) {
      for (const answer of exercise.accepted) expect(assess(exercise, answer, language).outcome).toBe('correct')
      expect(assess(exercise, '???', language).outcome).toBe('incorrect')
    }
    expect(assess(use, use.sample, language).outcome).toBe('review_required')
  }
})

test.each(slices)('$packageId$language/$slice opens from the daily plan, closes once and keeps the 24h review', ({ language, slice, packageId }) => {
  const course = catalog[language]
  const selected = `${packageId}${slice}.`
  const level = language === 'en' ? 'B1' : 'A2'
  const initial = initialState({
    id: '42974422-dd41-40d7-8986-975169e1670a', language, estimate: level, target: level,
    goals: ['general'], minutes: 30, days: [0, 1, 2, 3, 4, 5, 6],
  })
  const placed = finishPlacement(initial, course, language === 'es' ? null : sampleAnswers(course.placement), at)
  const earlier = [...vocabularyPool(course).values()].filter(({ senseId }) => !senseId.includes(selected))
  const returning = { ...placed, reviews: earlier.map(({ card }) => ({
    cardId: card.id, step: 0, introducedAt: '2026-12-03T08:00:00.000Z', dueAt: '2026-12-06T08:00:00.000Z',
  })) }
  const plan = dailyProgram(returning, course, at, zone)
  const vocabulary = [plan.current, ...plan.alternatives].find(({ kind }) => kind === 'vocabulary')
  if (vocabulary?.kind !== 'vocabulary') throw new Error('A new lexical task should be selectable')
  expect(vocabulary.cardIds.every((id) => id.includes(selected))).toBe(true)
  const ids = vocabulary.cardIds
  const tasks = poolVocabularyTasks(course, ids, true)
  expect(tasks.slice(0, 3).map(({ exercise }) => exercise.kind)).toEqual(['single', 'fill', 'open'])
  const answers = sampleAnswers(tasks)
  const saved = finishPoolVocabulary(returning, course, ids, answers, at, zone, undefined, undefined, { focused: true })
  const recent = saved.attempts.slice(-tasks.length)
  expect(recent.filter(({ evidence }) => evidence.outcome === 'review_required')).toHaveLength(ids.length)
  expect(dailyStudyProgress(saved, at, zone).activity).toHaveLength(1)
  expect(() => finishPoolVocabulary(saved, course, ids, answers, at, zone, undefined, undefined,
    { opened: true, focused: true })).toThrow()
  for (const id of ids) {
    expect(saved.reviews.find(({ cardId }) => cardId === id)).toMatchObject({ dueAt: due })
    expect(vocabularyReviewExercise(vocabularyIndex(course).get(id)!)?.id).toBe(`${id}.delayed`)
  }
  const id = ids[0]
  const term = vocabularyPool(course).get(id)!.card.term
  expect(() => finishTypedReview(saved, course, id, term, '2026-12-05T07:59:59.999Z')).toThrow()
  const reviewed = finishTypedReview(saved, course, id, term, due)
  expect(parseBackup(exportBackup(reviewed))).toEqual(reviewed)
})
