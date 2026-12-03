import { describe, expect, it } from 'vitest'
import { catalog } from '../src/content/catalog'
import { contextActivityOf } from '../src/content/exercise-schema'
import { pedagogyExercises, type Course } from '../src/content/schema'
import type { AssessmentItem } from '../src/content/assessment/bank'
import { contextWave, contextWaveExerciseIds } from '../src/content/curriculum/context-wave'
import { previousCurriculumExercises } from '../src/content/curriculum/practice-history'
import { beginPlacementTrack, nextPlacementItem, recordPlacementSample } from '../src/domain/adaptive-placement'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, dailyStudyProgress, finishLesson, finishPedagogy, finishPoolVocabulary, finishTypedReview,
  lessonTasks, masteryFor, poolVocabularyTasks, studyRouteAccess } from '../src/domain/progress'
import { initialState, type LearningState, type Profile } from '../src/domain/state'
import { buildStudyCenter } from '../src/domain/study-center'
import { resolveExerciseStudy, studyContentRevision } from '../src/domain/study-session'
import { vocabularyIndex } from '../src/content/vocabulary'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-12-01T10:00:00.000Z'
const yesterday = '2026-11-30T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const id = '0d2f1367-689a-47e6-bbf9-0718f64b44ee'
const budgets = [5, 15, 30, 60] as const

function place(profile: Pick<Profile, 'language' | 'estimate' | 'target'> & Partial<Profile>,
  correct: (item: AssessmentItem) => boolean) {
  let state = beginPlacementTrack(initialState({ id, minutes: 30, days: [0, 1, 2, 3, 4, 5, 6], goals: ['general'], ...profile }), yesterday)
  for (let index = 0; !state.placementAt && index < 18; index++) {
    const item = nextPlacementItem(state, yesterday, zone)!
    state = recordPlacementSample(state, item.id, correct(item) && item.exercise
      ? { status: 'answered', answer: sampleAnswers([{ exercise: item.exercise }])[item.exercise.id] }
      : { status: 'unknown' }, yesterday, zone)
  }
  expect(state.placementAt).toBe(yesterday)
  return state
}

const b1 = (extra: Partial<Profile> = {}) => place({ language: 'en', estimate: 'B1', target: 'B2', ...extra },
  ({ band }) => band === 'A1' || band === 'A2' || band === 'B1')
const b2 = (extra: Partial<Profile> = {}) => place({ language: 'en', estimate: 'B2', target: 'B2', ...extra }, ({ band }) => band !== 'C1')
const ru = () => place({ language: 'ru', estimate: 'A1', target: 'A2' }, () => false)

function practiceDay(initial: LearningState, course: Course, minutes: number) {
  let state: LearningState = { ...initial, profile: { ...initial.profile, minutes },
    dayChoices: { day: '2026-12-01', deferred: ['listening', 'speaking'] } }
  const trace: string[] = []
  let elapsedSeconds = 0
  for (let step = 0; step < 30; step++) {
    const tick = new Date(Date.parse(at) + elapsedSeconds * 1000).toISOString()
    const action = dailyProgram(state, course, tick, zone).current
    if (!('minutes' in action)) break
    const lesson = 'lessonId' in action ? course.unit.lessons.find(({ id }) => id === action.lessonId) : undefined
    if (action.kind === 'vocabulary') {
      const tasks = poolVocabularyTasks(course, action.cardIds, true, { state, at: tick })
      state = finishPoolVocabulary(state, course, action.cardIds, sampleAnswers(tasks), tick, zone, undefined, undefined,
        { focused: true, opened: true, adaptiveAt: tick })
    } else if (action.kind === 'review') {
      for (const id of action.cardIds) {
        const recall = vocabularyIndex(course).get(id)!.learning!.recall
        state = finishTypedReview(state, course, id, String(sampleAnswers([{ exercise: recall }])[recall.id]), tick)
      }
    } else if (action.kind === 'lesson' || action.kind === 'practice') {
      state = finishLesson(state, course, lesson!, sampleAnswers(lessonTasks(state, lesson!)), tick)
    } else if (action.kind === 'pedagogy') {
      const tasks = phaseTasks(state, lesson!, action.phase, tick, action.vocabularyCardIds, true, course)
      state = finishPedagogy(state, course, lesson!, action.phase, sampleAnswers(tasks), tick,
        action.phase === 'listening' ? 'played' : undefined, tick, action.vocabularyCardIds, { focusedVocabulary: true, adaptiveVocabulary: true, deferListening: true })
    } else {
      throw new Error('Speaking should be deferred by this synthetic profile')
    }
    const activity = state.activity.at(-1)
    if (activity && activity.at === tick) {
      activity.elapsedSeconds = action.minutes * 60
      elapsedSeconds += action.minutes * 60
    }
    trace.push([lesson?.id, action.kind === 'pedagogy' ? action.phase : action.kind].filter(Boolean).join('/'))
  }
  const progress = dailyStudyProgress(state, new Date(Date.parse(at) + Math.max(30, elapsedSeconds) * 1000).toISOString(), zone)
  expect(progress.targetMinutes).toBeLessThanOrEqual(minutes)
  expect(progress.extraMinutes).toBe(0)
  expect(trace.some((action) => action.endsWith('/delayed'))).toBe(false)
  expect(trace.length).toBeLessThan(30)
  return { trace, used: progress.targetMinutes }
}

describe('MVP-6E routes and activities', () => {
  it('opens B1 routes without interview mastery and leaves the B2 graph gated', () => {
    const strong = b1()
    const { eligible, unlocked } = studyRouteAccess(strong, catalog.en)
    expect(unlocked.map(({ id }) => id)).toEqual(expect.arrayContaining(['en.experience', 'en.story', 'en.opinion', 'en.venue-rules']))
    expect(unlocked.some(({ objective }) => objective.level === 'B2')).toBe(false)
    expect(eligible.some(({ id }) => id === 'en.weekend-compromise')).toBe(false)
    const center = buildStudyCenter(strong, catalog.en, at, zone, 15)
    expect(center.topics.filter(({ id }) => ['en.story', 'en.opinion', 'en.venue-rules'].includes(id)).every(({ options }) => options.length)).toBe(true)
    expect(studyRouteAccess(place({ language: 'en', estimate: 'B2', target: 'B2' }, () => false), catalog.en)
      .unlocked.some(({ objective }) => objective.level === 'B2')).toBe(false)
    const ancestors = new Map<string, Set<string>>()
    for (const lesson of catalog.en.unit.lessons) {
      expect(lesson.prerequisites.every((id) => ancestors.has(id))).toBe(true)
      ancestors.set(lesson.objective.id, new Set(lesson.prerequisites.flatMap((id) => [id, ...ancestors.get(id)!])))
    }
    const b1Lessons = catalog.en.unit.lessons.filter(({ objective }) => objective.level === 'B1')
    const linked = b1Lessons.filter(({ objective }) => ancestors.get(objective.id)?.has('en.experience.objective')).length
    expect(linked).toBeLessThan(b1Lessons.length - 5)
    if (process.env.LANGUAGE_OS_WAVE_TRACE === '1') console.info(`EN B1 experience descendants: ${linked}/${b1Lessons.length}`)
  })

  it('keeps verified B2 placement in B2 work and checks prior readiness before opening report', () => {
    const course = catalog.en
    const state = b2({ goals: ['professional'] })
    const baseline = studyRouteAccess(state, course).unlocked
    expect(baseline.some(({ id }) => id === 'en.report')).toBe(false)
    expect(dailyPlan(state, course, at, zone)).toMatchObject({ lessonId: 'en.uncertainty' })
    const lesson = baseline.find(({ id }) => id === 'en.uncertainty')!
    const guided = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), yesterday)
    const prepared = teachWords(guided, course, lesson, yesterday)
    const written = finishLesson(prepared, course, lesson, sampleAnswers(lessonTasks(prepared, lesson)), yesterday)
    const transferred = finishPedagogy(written, course, lesson, 'transfer', sampleAnswers(phaseTasks(written, lesson, 'transfer', yesterday)), yesterday)
    expect(masteryFor(transferred, lesson).status).toBe('ready')
    expect(transferred.placementTrack?.samples.some(({ itemId, result }) => itemId === 'en.assess.adv.g3' && result === 'correct')).toBe(true)
    expect(studyRouteAccess(transferred, course).unlocked.some(({ id }) => id === 'en.report')).toBe(true)
    expect(masteryFor(transferred, course.unit.lessons.find(({ id }) => id === 'en.incident')!).status).toBe('not_assessed')
    expect(dailyPlan(transferred, course, at, zone, false)).toMatchObject({ kind: 'pedagogy', phase: 'delayed', lessonId: lesson.id })
  })

  it('keeps RU Cyrillic first for beginners and branches once introductions are ready', () => {
    const course = catalog.ru
    let state = ru()
    expect(dailyPlan(state, course, at, zone)).toMatchObject({ kind: 'lesson', lessonId: 'ru.cyrillic' })
    for (const id of ['ru.cyrillic', 'ru.intro']) {
      const lesson = course.unit.lessons.find((entry) => entry.id === id)!
      state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), yesterday)
      state = teachWords(state, course, lesson, yesterday)
      state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), yesterday)
      state = finishPedagogy(state, course, lesson, 'transfer', sampleAnswers(phaseTasks(state, lesson, 'transfer', yesterday)), yesterday)
    }
    const center = buildStudyCenter(state, course, at, zone, 15)
    expect(center.topics.filter((topic) => ['ru.roles', 'ru.repair', 'ru.numbers'].includes(topic.id)).map((topic) =>
      [topic.id, topic.options.length])).toEqual(expect.arrayContaining([['ru.roles', 1], ['ru.repair', 1], ['ru.numbers', 1]]))
  })

  it('publishes 18 reviewed exercise updates across 9 real lessons with archived definitions', () => {
    const changed = Object.values(catalog).flatMap(({ unit }) => unit.lessons).flatMap((lesson) => lesson.pedagogy
      ? pedagogyExercises(lesson.pedagogy).map(({ exercise }) => exercise) : [])
      .filter(({ id }) => contextWaveExerciseIds.has(id))
    expect(Object.keys(contextWave)).toHaveLength(9)
    expect(changed).toHaveLength(18)
    for (const exercise of changed) {
      const language = exercise.id.startsWith('ru.') ? 'ru' : 'en'
      const context = contextActivityOf(exercise)
      expect(context).toBeDefined()
      const key = sampleAnswers([{ exercise }])[exercise.id]
      expect(assess(exercise, key, language).outcome).toBe('correct')
      expect(assess(exercise, 'Книга на полке', language).outcome).toBe('incorrect')
      expect(previousCurriculumExercises.get(exercise.id)?.prompt).not.toBe(exercise.prompt)
    }
    const exact = changed.find(({ id }) => id === 'ru.short-message.form.2.transfer.1')!
    expect(assess(exact, 'У музея, в 8!', 'ru').outcome).toBe('correct')
    expect(assess(exact, 'у парка, в 8', 'ru').outcome).toBe('incorrect')
    expect(assess(exact, 'у музея, в 7', 'ru').outcome).toBe('incorrect')
    expect(exact.explanation).toContain('ilk mesaj')
    const rule = changed.find(({ id }) => id === 'en.venue-rules.form.2.transfer.1')!
    expect(assess(rule, 'Staff have to wear gloves.', 'en').outcome).toBe('correct')
    expect(assess(rule, "Staff don't have to wear gloves.", 'en').outcome).toBe('incorrect')
  })

  it('reopens a pre-wave multi-question draft and preserves old answer scoring', () => {
    const { en } = catalog
    const lesson = en.unit.lessons.find(({ id }) => id === 'en.venue-rules')!
    let state = b1()
    state = finishLesson(state, en, lesson, sampleAnswers(lessonTasks(state, lesson)), yesterday)
    state = teachWords(state, en, lesson, yesterday)
    state = finishLesson(state, en, lesson, sampleAnswers(lessonTasks(state, lesson)), yesterday)
    const current = phaseTasks(state, lesson, 'transfer', yesterday)
    const past = current.map((task) => contextWaveExerciseIds.has(task.exercise.id)
      ? { ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! } : task)
    const revision = studyContentRevision([past])
    const resumed = resolveExerciseStudy(lesson, current, [], revision)
    expect(resumed.contentRevision).toBe(revision)
    const saved = finishPedagogy(state, en, resumed.previousLesson!, 'transfer', sampleAnswers(past), yesterday)
    expect(masteryFor(saved, lesson).status).toBe('ready')
    expect(parseBackup(exportBackup(saved))).toEqual(saved)
  })
})

it('compares bounded 5, 15, 30 and 60 minute days for five synthetic learning profiles', () => {
  const profiles = [
    ['EN B1 general/speaking', b1({ prioritySkills: ['speaking'] })],
    ['EN B1 professional', b1({ goals: ['professional'] })],
    ['EN B2 independent', b2()],
    ['RU A1 beginner', ru()],
    ['RU A2 progressing', place({ language: 'ru', estimate: 'A2', target: 'A2' }, ({ band }) => ['A1', 'A2'].includes(band))],
  ] as const
  for (const [label, state] of profiles) {
    const course = catalog[state.profile.language]
    const rows = budgets.map((minutes) => practiceDay(state, course, minutes))
    const first = label === 'EN B1 general/speaking' ? 'en.story' : label === 'EN B1 professional' ? 'en.experience' :
      label === 'EN B2 independent' ? 'en.weekend-compromise' : label === 'RU A2 progressing' ? 'ru.weekend' : 'ru.cyrillic'
    expect(rows.every(({ trace }) => trace[0]?.startsWith(`${first}/`))).toBe(true)
    expect(rows[3].trace.length).toBeGreaterThan(rows[0].trace.length)
    const lessons = rows[3].trace.filter((item) => item.includes('/')).map((item) => item.split('/')[0])
    expect(new Set(lessons).size).toBeGreaterThan(1)
    expect(rows[3].trace.some((value, index, trace) => value === trace[index + 1] && value === trace[index + 2])).toBe(false)
    if (label === 'EN B2 independent') {
      expect(lessons.every((id) => course.unit.lessons.find((lesson) => lesson.id === id)?.objective.level === 'B2')).toBe(true)
    }
    if (process.env.LANGUAGE_OS_WAVE_TRACE === '1') {
      for (const [index, { used, trace }] of rows.entries()) console.info(`${label} ${budgets[index]} dk (${used}) · ${trace.join(' → ')}`)
    }
  }
})

it('reserves explicit after-plan choices for eligible new lessons and extra practice', () => {
  const state = b1()
  const finished: LearningState = { ...state, profile: { ...state.profile, minutes: 5 }, activity: [
    { id: 'completed', at, itemId: 'en.story', kind: 'lesson', minutes: 5, elapsedSeconds: 300 },
  ] }
  const program = dailyProgram(finished, catalog.en, at, zone)
  expect(program.planComplete).toBe(true)
  expect(program.targetReached).toBe(true)
  expect(program.continuationChoices).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'Sonraki müfredat dersi', task: expect.objectContaining({ kind: 'lesson' }) }),
    expect.objectContaining({ label: 'Serbest kelime pratiği', task: expect.objectContaining({ kind: 'vocabulary' }) }),
  ]))
  expect(program.progress).toMatchObject({ targetMinutes: 5, targetElapsedSeconds: 300, extraMinutes: 0 })
})
