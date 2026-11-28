import { expect, test } from 'vitest'
import { catalog, publishCourse } from '../src/content/catalog'
import type { Course } from '../src/content/schema'
import { assess } from '../src/domain/assessment'
import { phaseTasks } from '../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, isUnlocked, lessonTasks, masteryFor, routeLessons } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-11-13T10:00:00.000Z'
const course = catalog.ru

function profile(target: 'A1' | 'B1') {
  return { id: 'c1288d67-673e-436f-a554-c5fe6e8c81dc', language: 'ru' as const,
    estimate: target, target, minutes: 60, goals: ['general' as const], days: [0, 1, 2, 3, 4, 5, 6] }
}

function projectedCourse(lessonId: string, prerequisiteId: string): Course {
  const prerequisite = course.unit.lessons.find(({ id }) => id === prerequisiteId)!
  const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
  return { ...course, unit: { ...course.unit, lessons: [{ ...prerequisite, prerequisites: [] }, lesson] } }
}

function placed(projected: Course, target: 'A1' | 'B1') {
  return finishPlacement(initialState(profile(target)), projected,
    sampleAnswers(projected.placement.map(({ exercise }) => ({ exercise }))), at)
}

function completePrerequisite(projected: Course, target: 'A1' | 'B1') {
  const prerequisite = projected.unit.lessons[0]
  const lesson = projected.unit.lessons[1]
  let state = placed(projected, target)
  state = finishLesson(state, projected, prerequisite, sampleAnswers(lessonTasks(state, prerequisite)), at)
  state = teachWords(state, projected, prerequisite, at)
  state = finishLesson(state, projected, prerequisite, sampleAnswers(lessonTasks(state, prerequisite)), at)
  state = finishPedagogy(state, projected, prerequisite, 'transfer',
    sampleAnswers(phaseTasks(state, prerequisite, 'transfer', at)), at)
  expect(masteryFor(state, prerequisite).status).toBe('ready')
  expect(isUnlocked(state, projected, lesson)).toBe(true)
  return { state, lesson }
}

function readyForTransfer(projected: Course, target: 'A1' | 'B1') {
  const { state: prerequisiteReady, lesson } = completePrerequisite(projected, target)
  let state = finishLesson(prerequisiteReady, projected, lesson, sampleAnswers(lessonTasks(prerequisiteReady, lesson)), at)
  state = teachWords(state, projected, lesson, at)
  const production = lessonTasks(state, lesson)
  expect(production.map(({ exercise }) => exercise.id)).toEqual([lesson.production.id])
  state = finishLesson(state, projected, lesson, sampleAnswers(production), at)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === lesson.production.id)?.evidence.outcome).toBe('review_required')
  return { state, lesson }
}

test('publishes and routes Russian A1 sound contrast and B1 intent clarification behind their prerequisites', () => {
  const published = publishCourse(course)
  const sound = published.unit.lessons.find(({ id }) => id === 'ru.sound-contrast')!
  const clarify = published.unit.lessons.find(({ id }) => id === 'ru.clarify-intent')!
  const cyrillic = published.unit.lessons.find(({ id }) => id === 'ru.cyrillic')!
  const service = published.unit.lessons.find(({ id }) => id === 'ru.service')!

  expect(sound.objective.level).toBe('A1')
  expect(sound.prerequisites).toContain(cyrillic.objective.id)
  expect(clarify.objective.level).toBe('B1')
  expect(clarify.prerequisites).toContain(service.objective.id)
  expect(published.unit.lessons.indexOf(cyrillic)).toBeLessThan(published.unit.lessons.indexOf(sound))
  expect(published.unit.lessons.indexOf(service)).toBeLessThan(published.unit.lessons.indexOf(clarify))
  expect(sound.pedagogy?.quality).toBe('automated_checked')
  expect(clarify.pedagogy?.quality).toBe('automated_checked')
  expect(isUnlocked(placed(course, 'A1'), course, sound)).toBe(false)
  expect(isUnlocked(placed(course, 'B1'), course, clarify)).toBe(false)

  const beginner = placed(course, 'A1')
  const weak = { ...beginner, attempts: beginner.attempts.map((attempt) => ({
    ...attempt, evidence: { ...attempt.evidence, outcome: 'incorrect' as const },
  })) }
  const selectedRoute = routeLessons(weak, course).map(({ id }) => id)
  expect(selectedRoute).toContain('ru.cyrillic')
  expect(selectedRoute).toContain('ru.sound-contrast')

  const strong = placed(course, 'B1')
  const strongRoute = routeLessons(strong, course).map(({ id }) => id)
  expect(strongRoute).not.toContain('ru.cyrillic')
  expect(strongRoute).not.toContain('ru.sound-contrast')
})

test('Russian A1 sound contrast treats text practice as reading and never records script as listening', () => {
  const projected = projectedCourse('ru.sound-contrast', 'ru.cyrillic')
  const { state: prepared, lesson } = readyForTransfer(projected, 'A1')
  expect(lesson.teaching?.audioMode).toBe('script-practice')
  expect(lesson.concepts.every(({ variants }) => variants.every(({ skill }) => skill === 'reading'))).toBe(true)

  const transferTasks = phaseTasks(prepared, lesson, 'transfer', at)
  expect(transferTasks.length).toBe(2)
  expect(transferTasks.every(({ exercise }) => exercise.skill === 'reading')).toBe(true)
  let state = finishPedagogy(prepared, projected, lesson, 'transfer', sampleAnswers(transferTasks), at)
  expect(state.attempts.filter(({ lessonId, context }) => lessonId === lesson.id && context === 'transfer')
    .every(({ evidence }) => evidence.skill === 'reading')).toBe(true)
  const conceptIds = new Set(lesson.concepts.map(({ id }) => id))
  expect(state.attempts.filter(({ lessonId, conceptId }) => lessonId === lesson.id && conceptIds.has(conceptId))
    .every(({ evidence }) => evidence.skill === 'reading')).toBe(true)

  const reading = phaseTasks(state, lesson, 'reading', at)
  state = finishPedagogy(state, projected, lesson, 'reading', sampleAnswers(reading), at)
  const listening = phaseTasks(state, lesson, 'listening', at)
  expect(listening.length).toBeGreaterThan(0)
  const withPlayedFlag = finishPedagogy(state, projected, lesson, 'listening', sampleAnswers(listening), at, 'played')
  const withUnavailableFlag = finishPedagogy(state, projected, lesson, 'listening', sampleAnswers(listening), at, 'unavailable')
  for (const skipped of [withPlayedFlag, withUnavailableFlag]) {
    expect(skipped.attempts.filter(({ lessonId, context }) => lessonId === lesson.id && context === 'listening')).toEqual([])
    expect(skipped.skippedListening).toContain(lesson.id)
  }
  expect(parseBackup(exportBackup(withPlayedFlag))).toEqual(withPlayedFlag)

  state = withPlayedFlag
  const revision = phaseTasks(state, lesson, 'revision', at)
  state = finishPedagogy(state, projected, lesson, 'revision', sampleAnswers(revision), at)
  const due = new Date(Date.parse(at) + lesson.pedagogy!.reviewAfterHours * 3_600_000).toISOString()
  expect(phaseTasks(state, lesson, 'delayed', at)).toEqual([])
  const delayed = phaseTasks(state, lesson, 'delayed', due)
  expect(delayed).toHaveLength(2)
  expect(delayed.every(({ exercise }) => exercise.skill === 'reading')).toBe(true)
  expect(delayed.every(({ exercise }) => !transferTasks.some((task) => task.exercise.id === exercise.id))).toBe(true)
  state = finishPedagogy(state, projected, lesson, 'delayed', sampleAnswers(delayed), due)
  expect(state.attempts.filter(({ lessonId, conceptId, context }) => lessonId === lesson.id && conceptIds.has(conceptId) &&
    ['lesson', 'transfer', 'delayed'].includes(context)).every(({ evidence }) => evidence.skill === 'reading')).toBe(true)
  expect(state.attempts.some(({ lessonId, context, evidence }) => lessonId === lesson.id &&
    context === 'listening' && evidence.skill === 'listening')).toBe(false)
})

test('Russian B1 clarification uses typed meaning checks and a distinct delayed context', () => {
  const projected = projectedCourse('ru.clarify-intent', 'ru.service')
  const { state: prepared, lesson } = readyForTransfer(projected, 'B1')
  let state = prepared
  expect(lesson.teaching?.audioMode).toBe('script-practice')

  const transfer = phaseTasks(state, lesson, 'transfer', at)
  expect(transfer).toHaveLength(2)
  expect(transfer.every(({ exercise }) => exercise.kind === 'fill' || exercise.kind === 'short')).toBe(true)
  expect(transfer.every(({ exercise }) => !('options' in exercise))).toBe(true)
  const firstExercise = transfer[0].exercise
  const secondExercise = transfer[1].exercise
  if ((firstExercise.kind !== 'fill' && firstExercise.kind !== 'short') ||
      (secondExercise.kind !== 'fill' && secondExercise.kind !== 'short')) throw new Error('Expected typed transfer exercises')
  expect(firstExercise.accepted.some((value) => value.length > 25)).toBe(true)
  expect(assess(firstExercise, 'Я правильно понимаю, что приём в три часа ночи?', 'ru').outcome).toBe('incorrect')
  expect(assess(secondExercise, 'Встреча во вторник, а не в четверг.', 'ru').outcome).toBe('incorrect')

  state = finishPedagogy(state, projected, lesson, 'transfer', sampleAnswers(transfer), at)
  expect(state.attempts.filter(({ lessonId, context }) => lessonId === lesson.id && context === 'transfer')
    .map(({ evidence }) => evidence.outcome)).toEqual(['correct', 'correct'])
  const listening = phaseTasks(state, lesson, 'listening', at)
  state = finishPedagogy(state, projected, lesson, 'reading', sampleAnswers(phaseTasks(state, lesson, 'reading', at)), at)
  const skipped = finishPedagogy(state, projected, lesson, 'listening', sampleAnswers(listening), at, 'played')
  expect(skipped.attempts.filter(({ lessonId, context }) => lessonId === lesson.id && context === 'listening')).toEqual([])
  state = skipped
  state = finishPedagogy(state, projected, lesson, 'revision', sampleAnswers(phaseTasks(state, lesson, 'revision', at)), at)

  const due = new Date(Date.parse(at) + lesson.pedagogy!.reviewAfterHours * 3_600_000).toISOString()
  expect(phaseTasks(state, lesson, 'delayed', at)).toEqual([])
  const delayed = phaseTasks(state, lesson, 'delayed', due)
  expect(delayed).toHaveLength(2)
  expect(delayed.every(({ exercise }) => exercise.kind !== 'single')).toBe(true)
  expect(delayed.every(({ exercise }) => !transfer.some((task) => task.exercise.id === exercise.id))).toBe(true)
  state = finishPedagogy(state, projected, lesson, 'delayed', sampleAnswers(delayed), due)
  expect(state.attempts.filter(({ lessonId, context }) => lessonId === lesson.id && context === 'delayed')
    .map(({ evidence }) => evidence.outcome)).toEqual(['correct', 'correct'])
  expect(masteryFor(state, lesson).status).toBe('retained')
})
