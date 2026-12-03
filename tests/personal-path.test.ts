import { expect, test } from 'vitest'
import { catalog, publishCourse } from '../src/content/catalog'
import { assess } from '../src/domain/assessment'
import { nextDiagnostic } from '../src/domain/diagnostic'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishDiagnostic, finishLesson, finishPedagogy, lessonTasks, masteryFor } from '../src/domain/progress'
import type { LearningState } from '../src/domain/state'
import { answer, answers, at, start, zone } from './personal-path-fixture'
import { teachWords } from './teaching-fixture'

test('weak listening triggers listening practice without sending a successful reader to the foundation bridge', () => {
  const course = catalog.en
  const placed = start(course, 60)
  const read = nextDiagnostic(course, placed)!
  let state = finishDiagnostic(placed, course, read.exercise.id, answer(read.exercise), at, false)
  const listening = nextDiagnostic(course, state)!
  state = finishDiagnostic(state, course, listening.exercise.id, 'Uncertain', at, true)
  expect(nextDiagnostic(course, state)).toBeUndefined()
  const lesson = course.unit.lessons[0]
  state = teachWords(state, course, lesson, at)
  state = finishPedagogy(state, course, lesson, 'transfer', answers(phaseTasks(state, lesson, 'transfer', at)), at)
  state = finishLesson(state, course, lesson, answers(lessonTasks(state, lesson)), at)
  expect(dailyPlan(state, course, at, zone, false)).toMatchObject({ phase: 'listening', lessonId: lesson.id, evidenceId: expect.any(String) })
})

test('exhausted guided variants request support after same-day misses and can be retried next day', () => {
  const course = catalog.en
  const lesson = course.unit.lessons[0]
  const extra = course.unit.lessons.find(({ id }) => id === 'en.opinion')!
  const independent = publishCourse({ ...course, unit: { ...course.unit, lessons: course.unit.lessons.map((item) =>
    item === extra ? { ...item, prerequisites: [] } : item) } })
  let state = start(course, 60, { 'en.diagnostic.2': 'have lead' })
  const tried = new Set<string>()
  let reused = false
  for (let attempt = 0; attempt < 3; attempt++) {
    const tasks = lessonTasks(state, lesson)
    if (!tasks.length) break
    if (tried.has(tasks[0].exercise.id)) reused = true
    tried.add(tasks[0].exercise.id)
    state = finishLesson(state, course, lesson, { ...answers(tasks), [tasks[0].exercise.id]: 'wrong' }, at)
  }
  expect(tried.size).toBeGreaterThan(1)
  expect(reused).toBe(true)
  expect(dailyPlan(state, independent, at, zone)).toMatchObject({ kind: 'lesson', lessonId: extra.id })
  const sameDayAlternative = dailyPlan(state, course, at, zone)
  expect(sameDayAlternative.kind).toBe('lesson')
  expect('lessonId' in sameDayAlternative && sameDayAlternative.lessonId).not.toBe(lesson.id)
  const monday = '2026-11-16T10:00:00.000Z'
  expect(dailyPlan(state, course, monday, zone)).toMatchObject({
    kind: 'practice', lessonId: lesson.id, reason: expect.stringContaining('öğrenme desteği gerekiyor'),
  })
  expect(lessonTasks(state, lesson).some(({ exercise }) => tried.has(exercise.id))).toBe(true)
  expect(masteryFor(state, lesson).status).toBe('developing')
})

test('checks new reception keys against independently identified source details', () => {
  const keys = {
    'en.conditional': ['Cuma', 'Hizmeti denemek', 'En az 20', 'Kayıt olmak', 'Akşam turu', '12'],
    'en.synthesis': ['Denemeyi tek şubede sürdürecek', 'Genişletmeden önce bir bulguyu araştırmak', 'İadelerin',
      'Şifre kurtarma', 'Gerçek aramalarda hatalar sürüyor', '5'],
    'ru.service': ['Adresi kontrol etmesi', 'Teslimat saatinin doğrulanmasını', 'Beşe kadar',
      'Siparişi mağazadan alacak', 'Sipariş numarasını', 'İkiye kadar'],
  }
  for (const course of Object.values(catalog)) {
    for (const lesson of course.unit.lessons.filter(({ id }) => id in keys)) {
      const p = lesson.pedagogy!
      const retry = p.receptionRetry!
      const exercises = [p.reading.question, p.listening.main, p.listening.detail,
        retry.reading.question, retry.listening.main, retry.listening.detail]
      for (const [index, exercise] of exercises.entries()) {
        expect(assess(exercise, keys[lesson.id as keyof typeof keys][index], course.language).outcome, exercise.id).toBe('correct')
      }
    }
  }
})

test.each(['A1', 'A2'] as const)('%s target starts with a real English lesson and unlocks the linked café task', (target) => {
  const course = catalog.en
  const identity = course.unit.lessons.find(({ id }) => id === 'en.identity')!
  const cafe = course.unit.lessons.find(({ id }) => id === 'en.cafe')!
  const placed = start(course, 60)
  let state: LearningState = { ...placed, profile: { ...placed.profile, target } }
  expect(dailyPlan(state, course, at, zone)).toMatchObject({ kind: 'lesson', lessonId: identity.id })
  expect(() => finishLesson(state, course, cafe, answers(lessonTasks(state, cafe)), at)).toThrow(/ön koşul/)
  state = finishLesson(state, course, identity, answers(lessonTasks(state, identity)), at)
  state = teachWords(state, course, identity, at)
  state = finishLesson(state, course, identity, answers(lessonTasks(state, identity)), at)
  state = finishPedagogy(state, course, identity, 'transfer', answers(phaseTasks(state, identity, 'transfer', at)), at)
  expect(lessonTasks(state, cafe).length).toBeGreaterThan(0)
  expect(() => finishLesson(state, course, cafe, answers(lessonTasks(state, cafe)), at)).not.toThrow()
})
