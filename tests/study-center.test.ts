import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { independentCorrect } from '../src/domain/assessment'
import { catalog } from '../src/content/catalog'
import { vocabularyEvidence } from '../src/content/curriculum/language-audit'
import { vocabularyPool } from '../src/content/vocabulary'
import type { Course, Lesson } from '../src/content/schema'
import { dailyProgram } from '../src/domain/daily-program'
import { phaseTasks } from '../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, lessonTasks, poolVocabularyPlan, poolVocabularyTasks } from '../src/domain/progress'
import { buildStudyCenter } from '../src/domain/study-center'
import { initialState } from '../src/domain/state'
import { studyContentRevision } from '../src/domain/study-session'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-11-30T10:00:00.000Z'
const tomorrow = '2026-12-01T10:00:00.000Z'
const zone = 'Europe/Istanbul'

function learner(course: Course, estimate: 'A1' | 'B1' = 'A1') {
  return finishPlacement(initialState({
    id: 'b6523ab2-63ab-4939-a6b4-c62dfad9c82c', language: course.language, estimate, target: estimate,
    minutes: 5, goals: ['general'], days: [1, 2, 3, 4, 5],
  }), course, course.language === 'es' ? null : sampleAnswers(course.placement), at)
}

function isolated(course: Course, id: string): { course: Course; lesson: Lesson } {
  const lesson = { ...course.unit.lessons.find((item) => item.id === id)!, prerequisites: [] }
  return { course: { ...course, unit: { ...course.unit, lessons: [lesson] } }, lesson }
}

test('recommends real skill activities without changing the daily goal and explains locked topics', () => {
  const course = catalog.es
  const state = learner(course)
  const center = buildStudyCenter(state, course, at, zone, 5)
  expect(center.options).toEqual(expect.arrayContaining([
    expect.objectContaining({ skills: ['grammar'], plan: expect.objectContaining({ kind: 'lesson', lessonId: 'es.saludos' }) }),
    expect.objectContaining({ skills: ['vocabulary'], plan: expect.objectContaining({ kind: 'vocabulary' }) }),
  ]))
  expect(center.options.some(({ skills }) => skills.includes('listening') || skills.includes('speaking'))).toBe(false)
  const blocked = center.topics.find(({ id }) => id === 'es.ser-estar')!
  expect(blocked).toMatchObject({ level: 'A1', group: 'Günlük iletişim', options: [] })
  expect(blocked.unavailable).toMatch(/Önce tamamla.*Selamlaş/)
  expect(center.topics.find(({ id }) => id === 'es.perfect')?.unavailable).toBe('Hedef seviyenin üzerinde.')
  expect(dailyProgram(state, course, at, zone)).toMatchObject({ targetReached: false, remaining: 5 })
})

test('a longer selection grows the available pool and overdue reviews precede new pool vocabulary', () => {
  const course = catalog.es
  const state = learner(course, 'B1')
  const plans = ([5, 10, 15, 30] as const).map((minutes) => {
    const center = buildStudyCenter(state, course, at, zone, minutes)
    expect(center.options.every(({ plan }) => plan.minutes <= minutes)).toBe(true)
    return center.options.find(({ plan }) => plan.kind === 'vocabulary')!.plan
  })
  expect(plans.map((plan) => plan.kind === 'vocabulary' && plan.cardIds.length)).toEqual([1, 2, 3, 7])
  const cardId = course.unit.lessons[0].vocabulary[0].id
  const due = { ...state, reviews: [{ cardId, step: 0, dueAt: at, introducedAt: '2026-11-29T10:00:00.000Z' }] }
  const center = buildStudyCenter(due, course, at, zone, 10)
  expect(center.options[0].plan).toMatchObject({ kind: 'review', cardIds: [cardId] })
  expect(center.options.some(({ plan }) => plan.kind === 'vocabulary')).toBe(false)
})

test('an unresolved mistake supports a recommendation and scripted dialogue has no listening tag', () => {
  const course = catalog.es
  const starter = course.unit.lessons[0]
  let state = learner(course)
  const initialTasks = lessonTasks(state, starter)
  const wrong = { ...sampleAnswers(initialTasks), [initialTasks[0].exercise.id]: '???' }
  state = finishLesson(state, course, starter, wrong, at)
  const recovery = buildStudyCenter(state, course, at, zone, 5).options.find(({ plan }) => plan.kind === 'practice')
  expect(recovery?.reason).toContain('son yanıtlardan')
  expect(recovery?.skills).toContain('grammar')

  const material = isolated(catalog.en, 'en.instruction-handoff')
  const { lesson } = material
  let ready = learner(material.course, 'B1')
  ready = finishLesson(ready, material.course, lesson, sampleAnswers(lessonTasks(ready, lesson)), at)
  ready = teachWords(ready, material.course, lesson, at)
  ready = finishLesson(ready, material.course, lesson, sampleAnswers(lessonTasks(ready, lesson)), at)
  ready = finishPedagogy(ready, material.course, lesson, 'transfer', sampleAnswers(phaseTasks(ready, lesson, 'transfer', at)), at)
  const center = buildStudyCenter(ready, material.course, at, zone, 5)
  expect(center.options.find(({ plan }) => plan.kind === 'pedagogy' && plan.phase === 'reading')?.skills).toEqual(['reading'])
  expect(center.options.find(({ plan }) => plan.kind === 'pedagogy' && plan.phase === 'listening')?.skills).toEqual([])
  expect(center.options.some(({ plan }) => plan.kind === 'pedagogy' && plan.phase === 'delayed')).toBe(false)
})

test('writing, audible listening and speaking use the existing lesson stages', () => {
  const { course, lesson } = isolated(catalog.es, 'es.saludos')
  let state = learner(course)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = teachWords(state, course, lesson, at)
  const writing = buildStudyCenter(state, course, at, zone, 5).options.find(({ skills }) => skills.includes('writing'))
  expect(writing?.plan.kind).toBe('practice')

  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  expect(state.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  state = finishPedagogy(state, course, lesson, 'transfer', sampleAnswers(phaseTasks(state, lesson, 'transfer', at)), at)
  const reception = buildStudyCenter(state, course, at, zone, 5)
  expect(reception.options.find(({ skills }) => skills.includes('reading'))?.plan).toMatchObject({ kind: 'pedagogy', phase: 'reading' })
  expect(reception.options.find(({ skills }) => skills.includes('listening'))?.plan).toMatchObject({ kind: 'pedagogy', phase: 'listening' })
  for (const phase of ['reading', 'listening', 'revision'] as const) {
    state = finishPedagogy(state, course, lesson, phase, sampleAnswers(phaseTasks(state, lesson, phase, at)),
      at, phase === 'listening' ? 'played' : undefined)
  }
  expect(buildStudyCenter(state, course, at, zone, 5).options.find(({ skills }) => skills.includes('speaking'))?.plan.kind)
    .toBe('speaking')
  expect(state.speakingAssessments).toEqual([])
})

test('a center draft and its activity survive reload and backup without closing the daily plan', async () => {
  const course = catalog.es
  const state = learner(course, 'B1')
  const plan = buildStudyCenter(state, course, at, zone, 30).options.find(({ id }) => id === 'vocabulary')!.plan
  if (plan.kind !== 'vocabulary') throw new Error('Expected vocabulary')
  const tasks = poolVocabularyTasks(course, plan.cardIds)
  const repository = new IndexedLearningRepository('study-center-fixture')
  try {
    const saved = await repository.create(state)
    const draft = await repository.openStudy(state.profile.id, { task: { kind: 'vocabulary', cardIds: plan.cardIds },
      contentVersion: course.version, contentRevision: studyContentRevision(tasks), itemIds: tasks.map(({ exercise }) => exercise.id),
      minutes: plan.minutes, reason: 'new_learning', budget: 5, extraDay: '2026-11-30', extraOrigin: 'center', extraBudget: 30,
    }, studyCursor(saved), at)
    repository.close()
    const resumed = (await repository.read())!
    expect(resumed.studyDrafts).toEqual([draft])
    expect(dailyProgram(resumed, course, at, zone)).toMatchObject({ targetReached: false, planComplete: false })
    const complete = await repository.completeStudy(state.profile.id, draft.id, draft.revision, 14,
      (current, stored) => finishPoolVocabulary(current, course, plan.cardIds, sampleAnswers(tasks), at, zone, stored.extraDay, stored.extraBudget))
    expect(complete.profile.minutes).toBe(5)
    expect(complete.reviews.map(({ dueAt }) => dueAt)).toEqual(plan.cardIds.map(() => tomorrow))
    expect(complete.attempts.filter(({ evidence }) => evidence.observation === 'free_production')
      .every(({ evidence }) => evidence.outcome === 'review_required')).toBe(true)
    expect(dailyProgram(complete, course, at, zone)).toMatchObject({ targetReached: false, planComplete: false, remaining: 5 })
    expect(buildStudyCenter(complete, course, at, zone, 30).history).toMatchObject([
      { kind: 'vocabulary', extraOrigin: 'center', minutes: plan.minutes, elapsedSeconds: 14 },
    ])
    expect(parseBackup(exportBackup(complete))).toEqual(complete)
    const reached = { ...complete, activity: [...complete.activity, { id: 'daily.work', kind: 'lesson' as const,
      itemId: 'es.saludos', at, minutes: 5 }] }
    expect(dailyProgram(reached, course, at, zone)).toMatchObject({ planComplete: false, targetReached: false })
    expect(buildStudyCenter(reached, course, at, zone, 5).options.some(({ plan }) => plan.kind === 'lesson')).toBe(true)
  } finally {
    await repository.delete()
  }
})

test.each(['en', 'ru', 'es'] as const)('%s restores unknown vocabulary without changing historic answers', (language) => {
  const course = catalog[language]
  const state = learner(course)
  const [cardId] = poolVocabularyPlan(state, course, at, zone)!.cardIds
  const tasks = poolVocabularyTasks(course, [cardId])
  const saved = finishPoolVocabulary(state, course, [cardId], {
    ...sampleAnswers(tasks), [tasks[0].exercise.id]: 'Bilmiyorum',
  }, at, zone)
  const unknown = saved.attempts[state.attempts.length]
  expect(unknown).toMatchObject({ response: 'unknown', evidence: { outcome: 'review_required', confidence: 'low' } })
  expect(independentCorrect(unknown)).toBe(false)
  expect(parseBackup(exportBackup(saved))).toEqual(saved)
  expect(parseBackup(JSON.stringify({ schemaVersion: 5, state: saved }))).toEqual(saved)
  const tampered = (patch: Partial<typeof unknown>) => ({
    ...saved, attempts: saved.attempts.map((attempt) => attempt === unknown ? { ...attempt, ...patch } : attempt),
  })
  for (const patch of [
    { answer: 'A different answer' },
    { response: undefined },
    { evidence: { ...unknown.evidence, outcome: 'correct' as const } },
  ]) expect(() => parseBackup(exportBackup(tampered(patch)))).toThrow(/eşleşmiyor/)
  const forgedPlacement = { ...state, attempts: state.attempts.map((attempt, index) =>
    index === 0 ? { ...attempt, response: 'unknown' as const } : attempt) }
  if (state.attempts.length) expect(() => parseBackup(exportBackup(forgedPlacement))).toThrow(/eşleşmiyor/)
})

test('skipping every card saves active seconds without scheduling or completing learning', async () => {
  const course = catalog.es
  const state = learner(course)
  const cardIds = poolVocabularyPlan(state, course, at, zone)!.cardIds
  const tasks = poolVocabularyTasks(course, cardIds, true)
  const repository = new IndexedLearningRepository('skip-only-vocabulary')
  try {
    await repository.create(state)
    const draft = await repository.openStudy(state.profile.id, {
      task: { kind: 'vocabulary', cardIds: [...cardIds] }, itemIds: tasks.map(({ exercise }) => exercise.id),
      contentVersion: 2, contentRevision: studyContentRevision(tasks), reason: 'new_learning', minutes: 5, budget: 5,
    }, studyCursor(state), at)
    const saved = await repository.completeStudy(state.profile.id, draft.id, draft.revision, 42, (current) =>
      finishPoolVocabulary(current, course, cardIds, Object.fromEntries(tasks.map(({ exercise }) => [exercise.id, 'Şimdilik geç'])),
        at, zone, undefined, undefined, { focused: true, opened: true }))
    expect(saved.attempts).toEqual(state.attempts)
    expect(saved.reviews).toEqual(state.reviews)
    expect(saved.studyDrafts).toEqual([])
    expect(dailyProgram(saved, course, at, zone)).toMatchObject({ finishedTasks: 0, targetReached: false })
    expect(saved.activity.at(-1)).toMatchObject({ minutes: 0, elapsedSeconds: 42 })
    expect(poolVocabularyPlan(saved, course, at, zone, 0, cardIds)?.cardIds).toEqual(cardIds)
    expect(parseBackup(exportBackup(saved))).toEqual(saved)
  } finally { await repository.delete() }
})

test.each(['en', 'ru', 'es'] as const)('%s separates hinted, independent, unknown and skipped vocabulary', async (language) => {
  const course = catalog[language]
  const initial = learner(course)
  const state = { ...initial, profile: { ...initial.profile, minutes: 20 } }
  const cardIds = [...vocabularyPool(course).values()].filter(({ sense }) => sense.expansion && sense.band === 'A1')
    .slice(0, 4).map(({ card }) => card.id)
  expect(cardIds).toHaveLength(4)
  const tasks = poolVocabularyTasks(course, cardIds, true)
  const hinted = tasks[1].exercise.id
  const independent = tasks[4].exercise.id
  const unknown = tasks[7].exercise.id
  const answers = Object.fromEntries(Object.entries(sampleAnswers(tasks)).map(([id, answer]) =>
    [id, tasks.find(({ exercise }) => exercise.id === id)?.conceptId === cardIds[3] ? 'Şimdilik geç' : id === unknown ? 'Bilmiyorum' : answer]))
  const repository = new IndexedLearningRepository(`mixed-vocabulary-help-${language}`)
  try {
    await repository.create(state)
    const draft = await repository.openStudy(state.profile.id, {
      task: { kind: 'vocabulary', cardIds: [...cardIds] }, itemIds: tasks.map(({ exercise }) => exercise.id),
      contentVersion: 2, contentRevision: studyContentRevision(tasks), reason: 'new_learning', minutes: 6, budget: 20,
    }, studyCursor(state), at)
    const opened = await repository.saveStudy(state.profile.id, draft.id, draft.revision, {
      supports: { ['opened:wordHint:' + hinted]: true },
    }, at)
    const saved = await repository.completeStudy(state.profile.id, draft.id, opened.studyDrafts![0].revision, 75, (current) =>
      finishPoolVocabulary(current, course, cardIds, answers, at, zone, undefined, undefined, { focused: true, opened: true }))
    expect(saved.attempts.find(({ exerciseId }) => exerciseId === hinted)?.study?.supports).toEqual(['wordHint:' + hinted])
    expect(independentCorrect(saved.attempts.find(({ exerciseId }) => exerciseId === independent))).toBe(true)
    expect(saved.attempts.find(({ exerciseId }) => exerciseId === unknown)).toMatchObject({ response: 'unknown', evidence: { outcome: 'review_required' } })
    expect(saved.reviews.map(({ cardId }) => cardId)).toEqual(cardIds.slice(0, 3))
    expect(saved.attempts.some(({ conceptId }) => conceptId === cardIds[3])).toBe(false)
    const evidence = new Map(vocabularyEvidence(course, saved).map((row) => [row.cardId, row]))
    expect(evidence.get(cardIds[0])).toMatchObject({ recalled: false, supportedRecall: true, independentRecall: false, productionSubmitted: true })
    expect(evidence.get(cardIds[1])).toMatchObject({ recalled: true, supportedRecall: false, independentRecall: true, productionSubmitted: true })
    expect(evidence.get(cardIds[2])).toMatchObject({ recalled: false, supportedRecall: false })
    expect(evidence.get(cardIds[3])).toMatchObject({ encountered: false, recalled: false })
    expect(parseBackup(exportBackup(saved))).toEqual(saved)
  } finally { await repository.delete() }
})
