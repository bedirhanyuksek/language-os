import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { registerVocabularySenses, vocabularyIndex, vocabularyPool } from '../src/content/vocabulary'
import { assess, independentCorrect, usedAnswerSupport } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { dailyPlan, finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyPlan, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { studyContentRevision } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const now = '2026-11-30T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const tomorrow = '2026-12-01T10:00:00.000Z'

function learner(language: 'en' | 'ru' | 'es', estimate: 'A1' | 'A2' | 'B1' = 'A1') {
  const course = catalog[language]
  const state = initialState({ id: 'a8d66e50-f948-45b6-b4ca-4e3efc743cc5', language, estimate, target: 'B1', minutes: 15,
    goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  return finishPlacement(state, course, language === 'es' ? null : sampleAnswers(course.placement), now)
}

test('three language pools expose stable cards independently of lesson vocabulary', () => {
  for (const language of ['en', 'ru', 'es'] as const) {
    const course = catalog[language]
    const pool = vocabularyPool(course)
    expect([...pool.values()].filter(({ senseId }) => senseId.startsWith(`${language}.pool-everyday.`))).toHaveLength(4)
    expect(new Set([...pool.keys()]).size).toBe(pool.size)
    for (const [cardId, entry] of pool) {
      expect(cardId).toBe(`${entry.senseId}.card`)
      expect(entry.sense.language).toBe(language)
      expect(entry.sense.links).toEqual([])
      expect(course.unit.lessons.flatMap(({ vocabulary }) => vocabulary.map(({ id }) => id))).not.toContain(cardId)
    }
  }
})

test('a placed learner receives only new vocabulary within level, preference, and daily budget', () => {
  const course = catalog.en
  const state = learner('en')
  const plan = poolVocabularyPlan(state, course, now, zone)
  expect(plan?.kind).toBe('vocabulary')
  expect(plan!.cardIds).toContain('en.pool-everyday.1.card')
  expect(plan!.cardIds).not.toContain('en.pool-everyday.4.card')
  expect(plan!.minutes).toBeLessThanOrEqual(state.profile.minutes)

  expect(dailyProgram(state, course, now, zone).alternatives).toContainEqual(expect.objectContaining({
    kind: 'vocabulary', cardIds: expect.arrayContaining(['en.pool-everyday.1.card']),
  }))
  const preferred: typeof state = { ...state, profile: { ...state.profile, prioritySkills: ['writing'] } }
  const writingPlan = poolVocabularyPlan(preferred, course, now, zone)
  expect(writingPlan?.cardIds[0]).toBe('en.pool-everyday.1.card')
  expect(poolVocabularyPlan(state, course, now, zone, state.profile.minutes - 2)).toBeUndefined()

  const advanced = learner('en', 'A2')
  const defaultPlan = poolVocabularyPlan(advanced, course, now, zone)
  const speaking: typeof advanced = { ...advanced, profile: { ...advanced.profile, prioritySkills: ['speaking'] } }
  expect(defaultPlan?.cardIds[0]).toBe('en.pool-everyday.2.card')
  const preferredCard = poolVocabularyPlan(speaking, course, now, zone)?.cardIds[0]
  expect(vocabularyPool(course).get(preferredCard!)?.sense.useSkills).toContain('speaking')
})

test('standalone study separates recognition, typed recall, and unreviewed independent use evidence', () => {
  const course = catalog.en
  const state = learner('en')
  const cardId = 'en.pool-everyday.1.card'
  const tasks = poolVocabularyTasks(course, [cardId])
  expect(tasks.map(({ exercise }) => exercise.kind)).toEqual(['single', 'fill', 'open'])
  const [recognition, recall, use] = tasks.map(({ exercise }) => exercise)
  expect(assess(recognition, 'yeniden kullanılabilir şişe', 'en').observation).toBe('recognition')
  expect(assess(recall, 'reusable bottle', 'en').observation).toBe('controlled_production')
  expect(assess(use, use.kind === 'open' ? use.sample : '', 'en').outcome).toBe('review_required')

  const answers = sampleAnswers(tasks)
  const learned = finishPoolVocabulary(state, course, [cardId], answers, now, zone)
  const evidence = learned.attempts.filter(({ context }) => context === 'vocabulary')
  expect(evidence).toHaveLength(3)
  expect(evidence.map(({ evidence: item }) => item.observation)).toEqual(['recognition', 'controlled_production', 'free_production'])
  expect(evidence.map(({ lessonId }) => lessonId)).toEqual([undefined, undefined, undefined])
  expect(learned.reviews).toEqual([{ cardId, step: 0, dueAt: tomorrow, introducedAt: now }])
  const laterPlan = poolVocabularyPlan({ ...learned, profile: { ...learned.profile, estimate: 'B1', minutes: 30 } }, course,
    '2026-11-30T11:00:00.000Z', zone)
  expect(laterPlan).toBeDefined()
  expect(laterPlan!.cardIds).not.toContain(cardId)
})

test('unknown vocabulary is recorded as a learning need, a skip creates no evidence, and hints remove independence', () => {
  const course = catalog.en
  const state = learner('en')
  const cardId = 'en.pool-everyday.1.card'
  const tasks = poolVocabularyTasks(course, [cardId])
  const answers = sampleAnswers(tasks)
  answers[tasks[0].exercise.id] = 'Bilmiyorum'
  answers[tasks[1].exercise.id] = 'Şimdilik geç'
  const saved = finishPoolVocabulary(state, course, [cardId], answers, now, zone)
  const unknown = saved.attempts.find(({ exerciseId }) => exerciseId === tasks[0].exercise.id)!
  expect(unknown).toMatchObject({ response: 'unknown', answer: 'Bilmiyorum', evidence: { outcome: 'review_required' } })
  expect(independentCorrect(unknown)).toBe(false)
  expect(saved.attempts.some(({ exerciseId }) => exerciseId === tasks[1].exercise.id)).toBe(false)
  expect(saved.attempts.some(({ exerciseId }) => exerciseId === tasks[2].exercise.id)).toBe(true)
  expect(saved.reviews).toEqual([{ cardId, step: 0, dueAt: tomorrow, introducedAt: now }])

  const correct = finishPoolVocabulary(state, course, [cardId], sampleAnswers(tasks), now, zone)
  const supported = { ...correct.attempts[0], study: { sessionId: '2a5534e9-5cb2-44d1-9077-738880aad887', supports: ['wordHint:en.pool-everyday.1.card.recognize'], plays: 0 } }
  expect(usedAnswerSupport(supported)).toBe(true)
  expect(independentCorrect(supported)).toBe(false)
})

test('pool vocabulary opens its first typed review at 24 hours and records the recall separately', () => {
  const course = catalog.ru
  const state = learner('ru')
  const cardId = 'ru.pool-everyday.1.card'
  const learned = finishPoolVocabulary(state, course, [cardId], sampleAnswers(poolVocabularyTasks(course, [cardId])), now, zone)
  const beforeDue = '2026-12-01T09:59:59.999Z'
  expect(poolVocabularyPlan(learned, course, beforeDue, zone)?.cardIds).not.toContain(cardId)
  const recall = vocabularyPool(course).get(cardId)!.learning.recall
  expect(() => finishTypedReview(learned, course, cardId, recall.kind === 'fill' ? recall.accepted[0] : '', beforeDue)).toThrow(/tekrar zamanı/)
  expect(dailyPlan(learned, course, tomorrow, zone)).toMatchObject({ kind: 'review', cardIds: [cardId] })
  // Due review owns the day; it is presented by the established review planner.
  const reviewed = finishTypedReview(learned, course, cardId, recall.kind === 'fill' ? recall.accepted[0] : '', tomorrow)
  expect(reviewed.reviewHistory.at(-1)).toMatchObject({ cardId, mode: 'typed', result: 'remembered', at: tomorrow })
  expect(reviewed.attempts.filter(({ context }) => context === 'vocabulary')).toHaveLength(3)
})

test('legacy backups retain old learner data with standalone pool exposure and review records', () => {
  const course = catalog.es
  const old = learner('es')
  const oldCard = vocabularyIndex(course).get(course.unit.lessons[0].vocabulary[0].id)!
  const oldRecall = oldCard.learning!.recall
  const oldAnswer = oldRecall.kind === 'fill' ? oldRecall.accepted[0] : oldRecall.kind === 'short' ? oldRecall.accepted[0] : ''
  const oldReview = { cardId: oldCard.card.id, step: 0, introducedAt: '2026-10-01T10:00:00.000Z', dueAt: '2026-12-15T10:00:00.000Z' }
  const withOldData = { ...old, reviews: [oldReview], reviewHistory: [{ cardId: oldReview.cardId,
    result: 'remembered' as const, mode: 'typed' as const, answer: oldAnswer, at: '2026-10-02T10:00:00.000Z' }] }
  const cardId = 'es.pool-everyday.1.card'
  const learned = finishPoolVocabulary(withOldData, course, [cardId], sampleAnswers(poolVocabularyTasks(course, [cardId])), now, zone)
  const backup = JSON.parse(exportBackup(learned)) as { schemaVersion: number; state: unknown }
  backup.schemaVersion = 5
  const restored = parseBackup(JSON.stringify(backup))
  expect(restored.reviews).toEqual(learned.reviews)
  expect(restored.reviewHistory).toEqual(learned.reviewHistory)
  expect(restored.attempts).toEqual(learned.attempts)
})

test('appending a pool package preserves existing card tasks, first-use evidence and review schedules', () => {
  const courses = { en: { ...catalog.en }, ru: { ...catalog.ru }, es: { ...catalog.es } }
  const sample = vocabularyPool(catalog.en).get('en.pool-everyday.1.card')!
  const { sense } = sample
  const { recognize, recall, use } = sample.learning
  if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open') throw new Error('Unexpected pool exercise format')
  registerVocabularySenses(courses, [sense])
  const before = poolVocabularyTasks(courses.en, [sample.card.id])
  const learned = finishPoolVocabulary(learner('en'), courses.en, [sample.card.id], sampleAnswers(before), now, zone)
  const id = 'en.pool-travel.1'
  const lemma = 'rain cover'
  const meaning = 'yağmur kılıfı'
  const recognition = { ...sense.recognition, prompt: 'The rain cover keeps the bag dry. Çantayı ne koruyor?' }
  const recallCue = { prompt: 'Yağmur kılıfı ifadesini yaz.' }
  const useCue = { ...sense.use, prompt: 'Bir sırt çantası için yağmur kılıfı iste.', sample: 'Do you sell a rain cover for this bag?' }
  const options = [...recognition.distractors]
  options.splice(recognition.answerPosition, 0, meaning)
  const revision = studyContentRevision([lemma, meaning,
    { ...recognize, id: `${id}.card.recognize`, prompt: recognition.prompt, options, accepted: meaning },
    { ...recall, id: `${id}.card.recall`, prompt: recallCue.prompt, accepted: [lemma] },
    { ...use, id: `${id}.card.use`, prompt: useCue.prompt, sample: useCue.sample },
  ])
  registerVocabularySenses(courses, [sense, { ...sense, id, lemma, meaning, recognition, recall: recallCue, use: useCue, assessmentRevision: revision }])
  expect(poolVocabularyTasks(courses.en, [sample.card.id])).toEqual(before)
  expect(poolVocabularyPlan(learned, courses.en, now, zone)?.cardIds).toEqual([`${id}.card`])
  const reviewed = finishTypedReview(learned, courses.en, sample.card.id, sample.card.term, tomorrow)
  expect(reviewed.attempts).toEqual(learned.attempts)
  expect(reviewed.reviews[0].introducedAt).toBe(learned.reviews[0].introducedAt)
  expect(reviewed.reviewHistory.at(-1)).toMatchObject({ cardId: sample.card.id, at: tomorrow, result: 'remembered' })
})
