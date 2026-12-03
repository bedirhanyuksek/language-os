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
  const entries = [...vocabularyIndex(course).values()].filter(({ senseId }) => !senseId.startsWith(`${language}.pool-wave2-`))
  const pool = [...vocabularyPool(course).values()].filter(({ senseId }) => !senseId.startsWith(`${language}.pool-wave2-`))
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
