import { expect, test } from 'vitest'
import { catalog, publishCourse } from '../src/content/catalog'
import type { Course } from '../src/content/schema'
import { assess } from '../src/domain/assessment'
import type { PedagogyPhase } from '../src/domain/model'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishLesson, finishPedagogy, finishPlacement, isUnlocked, lessonTasks, masteryFor } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-11-13T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const course = catalog.en

function project(...ids: string[]): Course {
  return { ...course, unit: { ...course.unit, lessons: course.unit.lessons.filter(({ id }) => ids.includes(id)) } }
}

function start(target: 'A1' | 'A2', projected = project('en.identity')) {
  const state = initialState({
    id: 'acdc92e4-faae-4d28-8b32-d58e488ed68d', language: 'en', estimate: 'A1', target,
    minutes: 60, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  })
  return finishPlacement(state, projected, sampleAnswers(projected.placement.map(({ exercise }) => ({ exercise }))), at)
}

function phase(state: ReturnType<typeof start>, lessonId: string, name: PedagogyPhase, now: string, projected = project(lessonId)) {
  const lesson = projected.unit.lessons.find(({ id }) => id === lessonId)!
  const tasks = phaseTasks(state, lesson, name, now)
  return finishPedagogy(state, projected, lesson, name, sampleAnswers(tasks), now,
    name === 'listening' ? 'played' : undefined)
}

test('publishes the new English communication lessons with their required route links and learning stages', () => {
  const published = publishCourse(course)
  const bindings = [
    ['en.phone-message', 'A1', 'en.repair'],
    ['en.simple-form', 'A1', 'en.identity'],
    ['en.everyday-past', 'A2', 'en.rebook'],
  ] as const

  for (const [id, level, prerequisiteId] of bindings) {
    const lesson = published.unit.lessons.find((item) => item.id === id)!
    const prerequisite = published.unit.lessons.find((item) => item.id === prerequisiteId)!
    const isolated = project(id, prerequisiteId)
    expect(lesson.objective.level, id).toBe(level)
    expect(lesson.prerequisites, id).toContain(prerequisite.objective.id)
    expect(published.unit.lessons.indexOf(prerequisite), id).toBeLessThan(published.unit.lessons.indexOf(lesson))
    expect(isUnlocked(start(level, isolated), isolated, lesson), id).toBe(false)
    expect(lesson.pedagogy?.checks, id).toHaveLength(2)
    expect(lesson.pedagogy?.checks.every(({ transfer, delayed }) => transfer.length >= 2 && delayed.length >= 2), id).toBe(true)
    expect(lesson.pedagogy?.reading, id).toBeDefined()
    expect(lesson.pedagogy?.listening, id).toBeDefined()
    expect(lesson.pedagogy?.vocabulary.length, id).toBeGreaterThan(0)
    if (lesson.production.kind !== 'open') throw new Error(`Expected an open writing task for ${id}`)
    expect(lesson.production.sample.length, id).toBeGreaterThan(0)
    expect(assess(lesson.production, lesson.production.sample, 'en').outcome, id).toBe('review_required')
  }
})

test('English A1 identity adds fresh transfer and delayed examples without reusing failed evidence', () => {
  const projected = project('en.identity')
  const lesson = projected.unit.lessons[0]
  let state = start('A1', projected)
  state = finishLesson(state, projected, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = finishPedagogy(state, projected, lesson, 'vocabulary', sampleAnswers(phaseTasks(state, lesson, 'vocabulary', at)), at)
  state = finishLesson(state, projected, lesson, sampleAnswers([{ exercise: lesson.production }]), at)

  const [check] = lesson.pedagogy!.checks
  expect(check.transfer.map(({ id }) => id)).toEqual([
    'en.identity.form.1.transfer.1', 'en.identity.form.1.transfer.2', 'en.identity.form.1.transfer.3',
  ])
  expect(check.delayed.map(({ id }) => id)).toEqual([
    'en.identity.form.1.delayed.1', 'en.identity.form.1.delayed.2', 'en.identity.form.1.delayed.3',
  ])

  let transfer = phaseTasks(state, lesson, 'transfer', at)
  expect(transfer.map(({ exercise }) => exercise.id)).toContain(check.transfer[0].id)
  state = finishPedagogy(state, projected, lesson, 'transfer', {
    ...sampleAnswers(transfer), [check.transfer[0].id]: 'is',
  }, at)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === check.transfer[0].id)?.evidence.outcome).toBe('incorrect')
  transfer = phaseTasks(state, lesson, 'transfer', at)
  expect(transfer.map(({ exercise }) => exercise.id)).toEqual([check.transfer[1].id])
  state = finishPedagogy(state, projected, lesson, 'transfer', { [check.transfer[1].id]: 'is' }, at)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === check.transfer[1].id)?.evidence.outcome).toBe('incorrect')
  expect(masteryFor(state, lesson).status).toBe('developing')
  expect(dailyPlan(state, projected, at, zone, false)).toMatchObject({ kind: 'pedagogy', phase: 'transfer', lessonId: lesson.id })
  transfer = phaseTasks(state, lesson, 'transfer', at)
  expect(transfer.map(({ exercise }) => exercise.id)).toEqual([check.transfer[2].id])
  state = finishPedagogy(state, projected, lesson, 'transfer', sampleAnswers(transfer), at)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === check.transfer[2].id)?.evidence.outcome).toBe('correct')
  expect(masteryFor(state, lesson).status).toBe('ready')

  for (const name of ['reading', 'listening', 'revision'] as const) state = phase(state, lesson.id, name, at, projected)
  state = { ...state, skippedSpeaking: [lesson.id] }
  const reviewAfterHours = lesson.pedagogy!.reviewAfterHours
  const firstDue = new Date(Date.parse(at) + reviewAfterHours * 3_600_000).toISOString()
  const delayed = phaseTasks(state, lesson, 'delayed', firstDue)
  expect(delayed.map(({ exercise }) => exercise.id)).toContain(check.delayed[0].id)
  state = finishPedagogy(state, projected, lesson, 'delayed', {
    ...sampleAnswers(delayed), [check.delayed[0].id]: 'is',
  }, firstDue)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === check.delayed[0].id)?.evidence.outcome).toBe('incorrect')
  expect(phaseTasks(state, lesson, 'delayed', firstDue)).toEqual([])
  expect(dailyPlan(state, projected, firstDue, zone, false)).toMatchObject({ kind: 'review_wait', lessonId: lesson.id })

  const secondDue = new Date(Date.parse(firstDue) + reviewAfterHours * 3_600_000).toISOString()
  let nextDelayed = phaseTasks(state, lesson, 'delayed', secondDue)
  expect(nextDelayed.map(({ exercise }) => exercise.id)).toEqual([check.delayed[1].id])
  state = finishPedagogy(state, projected, lesson, 'delayed', { [check.delayed[1].id]: 'is' }, secondDue)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === check.delayed[1].id)?.evidence.outcome).toBe('incorrect')
  expect(phaseTasks(state, lesson, 'delayed', secondDue)).toEqual([])
  expect(dailyPlan(state, projected, secondDue, zone, false)).toMatchObject({ kind: 'review_wait', lessonId: lesson.id })

  const thirdDue = new Date(Date.parse(secondDue) + reviewAfterHours * 3_600_000).toISOString()
  nextDelayed = phaseTasks(state, lesson, 'delayed', thirdDue)
  expect(nextDelayed.map(({ exercise }) => exercise.id)).toEqual([check.delayed[2].id])
  state = finishPedagogy(state, projected, lesson, 'delayed', sampleAnswers(nextDelayed), thirdDue)
  expect(masteryFor(state, lesson).status).toBe('retained')
  expect(state.attempts.filter(({ context, conceptId }) => context === 'delayed' && conceptId === check.conceptId)
    .map(({ evidence }) => evidence.outcome)).toEqual(['incorrect', 'incorrect', 'correct'])
})
