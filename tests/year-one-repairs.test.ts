import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { beforeYearOneRepairs } from '../src/content/curriculum/year-one-repair-practice'
import { assess } from '../src/domain/assessment'
import { phaseTasks } from '../src/domain/pedagogy'
import { finishPlacement } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { resolveExerciseStudy, studyContentRevision } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-12-04T08:00:00.000Z'
const tomorrow = '2026-12-05T08:00:00.000Z'
const languages = ['en', 'ru', 'es'] as const

test.each(languages)('%s reviews fifteen delayed language targets via full repairs and resolves old drafts', (language) => {
  const course = catalog[language]
  const profile = initialState({ id: '6bda1b25-cbd5-4d43-9865-dda583924192', language, target: 'B2',
    estimate: language === 'en' ? 'B1' : 'A1', minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const placed = finishPlacement(profile, course, language === 'es' ? null : sampleAnswers(course.placement), at)
  const covered = new Set<string>()
  for (const lesson of course.unit.lessons) for (const check of lesson.pedagogy?.checks ?? []) {
    const current = check.delayed.find(({ id }) => beforeYearOneRepairs.has(id))
    if (!current) continue
    if (current.kind !== 'short' || current.activity?.family !== 'repair') throw new Error(current.id)
    covered.add(lesson.id)
    const old = beforeYearOneRepairs.get(current.id)!
    if (old.kind !== 'fill') throw new Error(current.id)
    for (const answer of current.accepted) expect(assess(current, answer, language).outcome, current.id).toBe('correct')
    expect(assess(current, current.activity.sources[0].text, language).outcome, current.id).toBe('incorrect')

    const source = check.transfer[0]
    const [answer] = Object.values(sampleAnswers([{ exercise: source }]))
    const withTransfer = { ...placed, attempts: [...placed.attempts, {
      id: `${profile.profile.id}.attempt.${placed.attempts.length + 1}`, at,
      lessonId: lesson.id, conceptId: check.conceptId, exerciseId: source.id, answer,
      context: 'transfer' as const, contentVersion: course.version, evidence: assess(source, answer, language),
    }] }
    expect(phaseTasks(withTransfer, lesson, 'delayed', '2026-12-05T07:59:59.999Z')).toEqual([])
    const due = phaseTasks(withTransfer, lesson, 'delayed', tomorrow)
    expect(due.some(({ exercise }) => exercise.id === current.id)).toBe(true)
    const savedTasks = due.map((task) => ({ ...task, exercise: task.exercise.id === old.id ? old : task.exercise }))
    const revision = studyContentRevision([savedTasks, lesson.teaching])
    const resolved = resolveExerciseStudy(lesson, due, [lesson.teaching], revision)
    expect(resolved.contentRevision, current.id).toBe(revision)
    expect(phaseTasks(withTransfer, resolved.previousLesson!, 'delayed', tomorrow)).toEqual(savedTasks)

    const historicAnswer = old.accepted[0]
    const history = { ...withTransfer, attempts: [...withTransfer.attempts, {
      id: `${profile.profile.id}.attempt.${withTransfer.attempts.length + 1}`, at: tomorrow,
      lessonId: lesson.id, conceptId: check.conceptId, exerciseId: old.id, answer: historicAnswer,
      context: 'delayed' as const, contentVersion: course.version, evidence: assess(old, historicAnswer, language),
    }] }
    expect(parseBackup(exportBackup(history)).attempts.at(-1)).toEqual(history.attempts.at(-1))
  }
  expect(covered.size).toBe(15)
})
