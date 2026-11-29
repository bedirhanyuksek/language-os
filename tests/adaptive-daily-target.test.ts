import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import type { Course, Lesson } from '../src/content/schema'
import { dailyProgram } from '../src/domain/daily-program'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, dailyStudyProgress, finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, finishTypedReview,
  lessonTasks, poolVocabularyPlan, poolVocabularyTasks } from '../src/domain/progress'
import { initialState, type LearningState } from '../src/domain/state'
import { studyContentRevision, type StudyDefinition } from '../src/domain/study-session'
import { vocabularyLoad } from '../src/domain/vocabulary-load'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-11-30T10:00:00.000Z'
const nextDay = '2026-12-01T10:00:00.000Z'
const yesterday = '2026-11-29T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const course = catalog.es
const starter = course.unit.lessons.find(({ id }) => id === 'es.saludos')!

function learner(minutes: number, forCourse = course) {
  return finishPlacement(initialState({
    id: 'b5dc7e63-051a-4b31-8693-ea3eb2d007db', language: 'es', estimate: 'A1', target: 'A2', minutes,
    goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), forCourse, null, yesterday)
}

function completedActivity(state: LearningState, minutes: number) {
  return { ...state, activity: [{ id: 'prior', itemId: starter.id, kind: 'lesson' as const, at, minutes, elapsedSeconds: 37 }] }
}

function focused(...lessons: Lesson[]): Course {
  return { ...course, unit: { ...course.unit, lessons } }
}

test('route vocabulary stays in short batches while the daily budget scales', () => {
  const template = starter.pedagogy!.vocabulary[0]
  const vocabulary = Array.from({ length: 16 }, (_, i) => ({ ...starter.vocabulary[0], id: `es.fixture.word.${i}` }))
  const lesson = { ...starter, vocabulary, pedagogy: { ...starter.pedagogy!,
    vocabulary: vocabulary.map(({ id }) => ({ ...template, cardId: id,
      recognize: { ...template.recognize, id: `${id}.recognize` },
      recall: { ...template.recall, id: `${id}.recall` },
      use: { ...template.use, id: `${id}.use` },
    })) } }
  const fixture = focused(lesson)
  const guided = learner(5, fixture)
  const state = finishLesson(guided, fixture, lesson, sampleAnswers(lessonTasks(guided, lesson)), yesterday)
  for (const [minutes, count, activityMinutes] of [[5, 1, 3], [10, 2, 4], [15, 3, 5], [30, 3, 5], [60, 3, 5]]) {
    const program = dailyProgram({ ...state, profile: { ...state.profile, minutes } }, fixture, at, zone)
    expect(program.current).toMatchObject({ kind: 'pedagogy', phase: 'vocabulary', minutes: activityMinutes })
    if (program.current.kind !== 'pedagogy' || program.current.phase !== 'vocabulary' || !program.current.vocabularyCardIds) {
      throw new Error('Expected a route vocabulary batch')
    }
    expect(program.current.vocabularyCardIds).toHaveLength(count)
    expect(program.current.minutes).toBe(2 + program.current.vocabularyCardIds.length)
    expect(program.current.minutes).toBeLessThanOrEqual(minutes)
    expect(program.scheduled).toBeLessThanOrEqual(minutes)
  }

  const baseline = { ...state, profile: { ...state.profile, minutes: 30 } }
  const reviews = vocabulary.map(({ id }) => ({ cardId: id, introducedAt: yesterday,
    dueAt: at, step: 0, lastResult: 'again' as const, lastAt: yesterday }))
  const loaded = { ...baseline, reviews }
  for (const minutes of [30, 60]) {
    const loadedAtTarget = { ...loaded, profile: { ...loaded.profile, minutes } }
    expect(vocabularyLoad(loadedAtTarget, fixture, at, zone, minutes).availableNew)
      .toBeLessThan(vocabularyLoad({ ...baseline, profile: { ...baseline.profile, minutes } }, fixture, at, zone, minutes).availableNew)
    expect(dailyPlan(loadedAtTarget, fixture, at, zone).kind).toBe('review')
  }
  expect(dailyPlan(loaded, fixture, at, zone).kind).toBe('review')
})

test('a short target selects a fitting unlocked lesson without crossing a prerequisite', () => {
  const long = { ...starter, minutes: 8 }
  const independent = { ...course.unit.lessons.find(({ id }) => id === 'es.numeros')!, prerequisites: [], minutes: 4 }
  const locked = { ...course.unit.lessons.find(({ id }) => id === 'es.cafe')!, prerequisites: [long.objective.id], minutes: 2 }
  const fixture = focused(long, independent, locked)
  expect(dailyProgram(learner(5, fixture), fixture, at, zone).current).toMatchObject({ kind: 'lesson', lessonId: independent.id })
  expect(dailyProgram(learner(10, fixture), fixture, at, zone).current).toMatchObject({ kind: 'lesson', lessonId: long.id })
})

test('the independent pool scales to the target while saving only the selected cards', () => {
  const placed = learner(30)
  const state = { ...placed, profile: { ...placed.profile, estimate: 'B1' as const, target: 'B1' as const } }
  const plan = poolVocabularyPlan(state, course, at, zone)!
  const longPlan = poolVocabularyPlan({ ...state, profile: { ...state.profile, minutes: 60 } }, course, at, zone)!
  expect(plan.cardIds).toHaveLength(7)
  expect(plan.minutes).toBe(9)
  expect(plan.minutes).toBeLessThanOrEqual(state.profile.minutes)
  expect(longPlan.cardIds).toHaveLength(14)
  expect(longPlan.minutes).toBe(16)
  expect(longPlan.minutes).toBeLessThanOrEqual(60)
  const saved = finishPoolVocabulary(state, course, plan.cardIds, sampleAnswers(poolVocabularyTasks(course, plan.cardIds)), at, zone)
  expect(saved.attempts.filter(({ context }) => context === 'vocabulary')).toHaveLength(21)
  expect(saved.reviews.every(({ dueAt }) => dueAt === nextDay)).toBe(true)
  expect(saved.reviews).toHaveLength(7)
  expect(parseBackup(exportBackup(saved))).toEqual(JSON.parse(JSON.stringify(saved)))
})

test('recorded active time can meet the target and yesterday’s extra work stays outside today’s target', () => {
  const state = completedActivity(learner(5), 3)
  state.activity[0].elapsedSeconds = 301
  expect(dailyProgram(state, course, at, zone)).toMatchObject({ used: 3, targetReached: true,
    remaining: 0, progress: { targetUsed: 5, elapsedSeconds: 301 } })
  const carried = { ...state, activity: [{ ...state.activity[0], at: nextDay, extraDay: '2026-11-30' }] }
  expect(dailyProgram(carried, course, nextDay, zone)).toMatchObject({ targetReached: false,
    planComplete: false, progress: { targetMinutes: 0, extraMinutes: 3, continued: false } })
})

test('a completed target stays complete through two extra tasks, reload and backup', async () => {
  const reviewWord = starter.pedagogy!.vocabulary[0]
  const recall = reviewWord.recall
  if (recall.kind !== 'fill' && recall.kind !== 'short') throw new Error('Expected typed recall')
  const repository = new IndexedLearningRepository('adaptive-daily-target-fixture')
  try {
    const state = completedActivity(learner(5), 4)
    await repository.create({ ...state, reviews: [{ cardId: reviewWord.cardId, step: 0, dueAt: at, introducedAt: yesterday }] })
    let saved = await repository.update(state.profile.id, (current) => finishTypedReview(current, course, reviewWord.cardId, recall.accepted[0], at))
    const done = dailyProgram(saved, course, at, zone)
    expect(done).toMatchObject({ targetReached: true, planComplete: true, progress: { targetMinutes: 5, elapsedSeconds: 37 } })
    expect(done.continuation).toMatchObject({ kind: 'lesson', lessonId: starter.id })

    for (let i = 0; i < 2; i++) {
      const plan = dailyProgram(saved, course, at, zone).continuation
      if (!plan || !('lessonId' in plan) || (plan.kind !== 'lesson' && plan.kind !== 'practice' && plan.kind !== 'pedagogy')) {
        throw new Error(`Expected lesson or pedagogy, got ${plan?.kind}`)
      }
      const lesson = course.unit.lessons.find(({ id }) => id === plan.lessonId)!
      const tasks = plan.kind === 'pedagogy' ? phaseTasks(saved, lesson, plan.phase, at, plan.vocabularyCardIds) : lessonTasks(saved, lesson)
      const definition: StudyDefinition = { task: plan.kind === 'pedagogy'
        ? { kind: 'pedagogy', lessonId: lesson.id, phase: plan.phase, vocabularyCardIds: plan.vocabularyCardIds }
        : { kind: 'lesson', lessonId: lesson.id },
      contentVersion: course.version, contentRevision: studyContentRevision(tasks), itemIds: tasks.map(({ exercise }) => exercise.id),
      budget: 5, minutes: plan.minutes, reason: 'new_learning', extraDay: '2026-11-30' }
      const draft = await repository.openStudy(state.profile.id, definition, studyCursor(saved), at)
      repository.close()
      saved = (await repository.read())!
      expect(saved.studyDrafts?.[0]).toEqual(draft)
      saved = await repository.completeStudy(state.profile.id, draft.id, draft.revision, 14,
        (current) => plan.kind === 'pedagogy'
          ? finishPedagogy(current, course, lesson, plan.phase, sampleAnswers(tasks), at, undefined, at, plan.vocabularyCardIds)
          : finishLesson(current, course, lesson, sampleAnswers(tasks), at))
      expect(saved.activity.at(-1)).toMatchObject({ extraDay: '2026-11-30', elapsedSeconds: 14 })
      expect(dailyProgram(saved, course, at, zone).targetReached).toBe(true)
    }
    expect(saved.attempts.length).toBeGreaterThan(2)
    expect(new Set(saved.attempts.map(({ id }) => id)).size).toBe(saved.attempts.length)
    expect(dailyStudyProgress(saved, at, zone)).toMatchObject({ targetMinutes: 5, elapsedSeconds: 65 })
    expect(dailyStudyProgress(saved, nextDay, zone)).toMatchObject({ targetMinutes: 0, continued: false })
    expect(parseBackup(exportBackup(saved))).toEqual(saved)
  } finally {
    await repository.delete()
  }
})

test('continuation does not bring a delayed check forward or open a locked lesson', () => {
  const locked = { ...course.unit.lessons.find(({ id }) => id === 'es.cafe')!, prerequisites: ['es.unmet.objective'] }
  const fixture = focused(starter, locked)
  let state = learner(5, fixture)
  state = finishLesson(state, fixture, starter, sampleAnswers(lessonTasks(state, starter)), at)
  state = teachWords(state, fixture, starter, at)
  state = finishLesson(state, fixture, starter, sampleAnswers(lessonTasks(state, starter)), at)
  for (const phase of ['transfer', 'reading', 'listening', 'revision'] as const) {
    state = finishPedagogy(state, fixture, starter, phase, sampleAnswers(phaseTasks(state, starter, phase, at)),
      at, phase === 'listening' ? 'played' : undefined)
  }
  state = { ...state, skippedSpeaking: [starter.id] }
  expect(phaseTasks(state, starter, 'delayed', at)).toHaveLength(0)
  const early = dailyPlan(state, fixture, '2026-12-01T09:59:59.999Z', zone, false, true)
  expect(early).not.toMatchObject({ kind: 'pedagogy', phase: 'delayed' })
  expect(early).not.toHaveProperty('minutes')
  expect(dailyPlan(state, fixture, nextDay, zone, false, true)).toMatchObject({ kind: 'pedagogy', phase: 'delayed', lessonId: starter.id })
})
