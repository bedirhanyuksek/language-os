import { expect, it } from 'vitest'
import { englishB2GeneralIds } from '../src/content/curriculum/b2-general-en'
import { catalog } from '../src/content/catalog'
import type { AssessmentItem } from '../src/content/assessment/bank'
import { listeningSources } from '../src/content/assessment/listening-practice'
import { contextActivityOf } from '../src/content/exercise-schema'
import type { Course, Exercise } from '../src/content/schema'
import { vocabularyIndex } from '../src/content/vocabulary'
import { beginPlacementTrack, nextPlacementItem, recordPlacementSample } from '../src/domain/adaptive-placement'
import { assess, independentCorrect } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { finishListeningPractice, independentListening } from '../src/domain/listening-practice'
import type { Answer, Skill } from '../src/domain/model'
import { buildOpenReviewRequest, connectedOpenReview, finishOpenFollowup, openFollowupMaterial,
  openReviewFor, saveOpenReview } from '../src/domain/open-review'
import { phaseTasks } from '../src/domain/pedagogy'
import { beginSpeaking, finishLesson, finishPedagogy, finishPoolVocabulary, finishReview, finishTypedReview, lessonTasks,
  isUnlocked, markSpeakingSession, masteryFor, poolVocabularyTasks } from '../src/domain/progress'
import { initialState, type LearningState, type Profile } from '../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { workingPlacement } from '../src/domain/working-placement'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const zone = 'Europe/Istanbul'
const start = Date.parse('2026-12-01T09:00:00.000Z')
const placedAt = new Date(start - 86_400_000).toISOString()
const stamp = (day: number, step = 0) => new Date(start + day * 86_400_000 + step * 60_000).toISOString()
const uuid = (number: number) => `b744a6f4-91b2-495d-98db-${number.toString().padStart(12, '0')}`

type Persona = Pick<Profile, 'language' | 'estimate' | 'target' | 'prioritySkills'> & {
  name: string; gaps: Skill[]; limit: AssessmentItem['band']; quietDays?: number
}
const en = { language: 'en', estimate: 'B1', target: 'B2', limit: 'B1' } as const
const personas: Persona[] = [
  { name: 'RU A1 sıfır', language: 'ru', estimate: 'A1', target: 'A2', limit: 'A1', gaps: ['grammar', 'vocabulary', 'reading'], quietDays: 2 },
  { name: 'EN B1 gramer zayıf', ...en, gaps: ['grammar'] },
  { name: 'EN B1 kelime ve okuma zayıf', ...en, gaps: ['vocabulary', 'reading'] },
  { name: 'EN B1 konuşma öncelikli', ...en, gaps: [], prioritySkills: ['speaking'], quietDays: 2 },
  { name: 'EN B1 güçlü', ...en, gaps: [] },
  { name: 'EN B2 güçlü', ...en, estimate: 'B2', limit: 'B2', gaps: [] },
]

function incorrect(exercise: Exercise): Answer {
  if (exercise.kind === 'single') return exercise.options.find((option) => option !== exercise.accepted)!
  if (exercise.kind === 'fill' || exercise.kind === 'short') return '???'
  if (exercise.kind === 'open') return exercise.sample
  return ['???']
}

function place(persona: Persona, index: number, minutes: number, goals: Profile['goals'] = ['general']) {
  const { language, estimate, target, prioritySkills } = persona
  let state = beginPlacementTrack(initialState({ id: uuid(index), language, estimate, target, minutes,
    days: [0, 1, 2, 3, 4, 5, 6], goals, ...(prioritySkills && { prioritySkills }) }), placedAt)
  const bands = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
  for (let step = 0; !state.placementAt && step < 15; step++) {
    const item = nextPlacementItem(state, placedAt, zone)!
    const maximum = bands.indexOf(persona.limit)
    const low = bands.indexOf(item.band)
    const pass = low <= maximum && !(persona.gaps.includes(item.skill) && (language === 'ru' || low >= 2))
    const answer = item.exercise && (pass ? sampleAnswers([{ exercise: item.exercise }])[item.exercise.id] : incorrect(item.exercise))
    state = recordPlacementSample(state, item.id, answer === undefined ? { status: 'unknown' } : { status: 'answered', answer }, placedAt, zone)
  }
  expect(state.placementAt, persona.name).toBe(placedAt)
  return state
}

function logDay(initial: LearningState, course: Course, persona: Persona, day: number) {
  let state = day < (persona.quietDays ?? 0)
    ? { ...initial, dayChoices: { day: stamp(day).slice(0, 10), deferred: ['listening' as const, 'speaking' as const] } } : initial
  const trace: { action: string; lesson?: string; items: string[]; families: string[]; skills: Skill[] }[] = []
  const encountered = new Set(initial.attempts.map(({ exerciseId }) => exerciseId))
  const wrong = new Set<string>()
  for (let step = 0; step < 24; step++) {
    const at = stamp(day, step)
    const action = dailyProgram(state, course, at, zone).current
    if (!('minutes' in action)) break
    const lesson = 'lessonId' in action ? course.unit.lessons.find(({ id }) => id === action.lessonId)! : undefined
    const sessionId = uuid(1000 + day * 100 + step)
    const status = action.kind === 'pedagogy' ? action.phase : action.kind
    let tasks: { exercise: Exercise }[] = []
    const beforeActivity = state.activity.length
    const beforeAttempts = state.attempts.length
    let supportExercise: string | undefined
    function answer(selected: typeof tasks) {
      tasks = selected
      const answers = sampleAnswers(tasks)
      const challenge = tasks.find(({ exercise }) => persona.gaps.includes(exercise.skill) && exercise.kind !== 'open' &&
        !wrong.has(exercise.skill) && !encountered.has(exercise.id))
      if (challenge && day < 3) {
        wrong.add(challenge.exercise.skill)
        answers[challenge.exercise.id] = incorrect(challenge.exercise)
      } else if (status === 'transfer' && !state.attempts.some(({ study }) => study?.supports.includes('testHint'))) {
        supportExercise = tasks[0]?.exercise.id
      }
      return answers
    }
    if (action.kind === 'lesson' || action.kind === 'practice') {
      state = finishLesson(state, course, lesson!, answer(lessonTasks(state, lesson!)), at)
    } else if (action.kind === 'pedagogy') {
      tasks = phaseTasks(state, lesson!, action.phase, at, action.vocabularyCardIds, true, course)
      state = finishPedagogy(state, course, lesson!, action.phase, answer(tasks), at,
        action.phase === 'listening' ? 'played' : undefined, at, action.vocabularyCardIds,
        { focusedVocabulary: true, adaptiveVocabulary: true, deferListening: day < (persona.quietDays ?? 0) })
    } else if (action.kind === 'vocabulary') {
      tasks = poolVocabularyTasks(course, action.cardIds, true, { state, at })
      state = finishPoolVocabulary(state, course, action.cardIds, answer(tasks), at, zone, undefined, undefined,
        { focused: true, opened: true, adaptiveAt: at })
    } else if (action.kind === 'review') {
      for (const id of action.cardIds) {
        const recall = vocabularyIndex(course).get(id)?.learning?.recall
        const value = recall && sampleAnswers([{ exercise: recall }])[recall.id]
        if (typeof value === 'string') state = finishTypedReview(state, course, id, value, at)
        else state = finishReview(state, id, 'remembered', at)
        if (recall) tasks.push({ exercise: recall })
      }
    } else if (action.kind === 'listening-practice') {
      const source = listeningSources(course).find(({ id }) => id === action.sourceId)!
      tasks = source.decision ? [...source.items, { exercise: source.decision }] : source.items
      const transcript = state.listeningPractice === undefined && day < 2
      state = finishListeningPractice(state, source, {
        id: sessionId, task: { kind: action.kind, sourceId: source.id, lessonId: source.lessonId },
        minutes: action.minutes, budget: state.profile.minutes, reason: 'new_learning', contentVersion: course.version,
        contentRevision: studyContentRevision(source), itemIds: tasks.map(({ exercise }) => exercise.id),
        revision: 0, openedAt: at, updatedAt: at, step: 1, answers: {}, elapsedSeconds: 0,
        plays: transcript ? 0 : 1, supports: transcript ? { transcript: true } : {},
      }, sampleAnswers(tasks), at)
    } else if (action.kind === 'speaking') {
      if (!action.taskId) {
        state = { ...state, dayChoices: { day: at.slice(0, 10), deferred: [...new Set([...(state.dayChoices?.day === at.slice(0, 10)
          ? state.dayChoices.deferred ?? [] : []), 'speaking' as const])] } }
        trace.push({ action: 'speaking-deferred', lesson: lesson?.id, items: [], families: [], skills: [] })
        continue
      }
      state = beginSpeaking(state, lesson!, at, sessionId, undefined, undefined, action.taskId, action.listeningResultId)
      const session = state.speakingSessions.find(({ taskId, reportedAt }) => taskId === action.taskId && !reportedAt)!
      state = markSpeakingSession(state, session.id, 'reported', at)
    }
    expect(state.activity.length, `${persona.name} gün ${day + 1} · ${status} · ${lesson?.id}`).toBeGreaterThan(beforeActivity)
    state = { ...state,
      attempts: state.attempts.map((attempt, index) => index < beforeAttempts ? attempt : { ...attempt,
        study: { sessionId, plays: status === 'listening' ? 1 : 0, supports: supportExercise === attempt.exerciseId ? ['testHint'] : [] } }),
      activity: state.activity.map((entry, index) => index < beforeActivity ? entry : { ...entry, elapsedSeconds: entry.minutes * 37 }),
    }
    const items = tasks.map(({ exercise }) => exercise.id)
    for (const id of items) encountered.add(id)
    trace.push({ action: status, lesson: lesson?.id, items, families: [...new Set(tasks.map(({ exercise }) =>
      contextActivityOf(exercise)?.family ?? exercise.kind))], skills: [...new Set([
      ...tasks.map(({ exercise }) => exercise.skill), ...(status === 'speaking' ? ['speaking' as const] : []),
      ...(status === 'review' ? ['vocabulary' as const] : []),
    ])] })
  }
  const program = dailyProgram(state, course, stamp(day, 25), zone)
  return { state, trace, program }
}

it('audits seven bounded 30-minute days for six real placement profiles using published tasks', () => {
  const rows = personas.map((persona, index) => {
    const course = catalog[persona.language]
    let state = place(persona, index + 1, 30)
    const position = workingPlacement(state)
    const results = []
    for (let day = 0; day < 7; day++) {
      const result = logDay(state, course, persona, day)
      state = result.state
      expect(result.program.progress.targetMinutes, persona.name).toBeLessThanOrEqual(30)
      expect(result.program.progress.extraMinutes).toBe(0)
      expect(result.program.progress.targetElapsedSeconds ?? 0).toBe(result.program.progress.targetMinutes * 37)
      expect(result.program.targetReached).toBe(false)
      // An empty continuation list can still leave an ordinary task available.
      expect(result.program.planComplete, `${persona.name} · day ${day + 1}`).toBe(
        result.program.finishedTasks > 0 &&
          (result.program.targetReached || !('minutes' in result.program.current) && result.program.continuationChoices.length === 0))
      expect(result.trace.length).toBeLessThan(24)
      if (day < (persona.quietDays ?? 0)) expect(result.trace.some(({ skills }) => skills.includes('listening') || skills.includes('speaking'))).toBe(false)
      results.push(result)
    }
    const trace = results.flatMap(({ trace }) => trace)
    const exerciseOccurrences = trace.filter(({ action }) => action !== 'review').flatMap(({ items }) => items)
    const practiced = trace.flatMap(({ lesson }) => lesson ? [lesson] : [])
    const count = (actions: string[]) => Object.fromEntries([...new Set(actions)].map((action) => [action, actions.filter((item) => item === action).length]))
    const lessons = course.unit.lessons.filter((lesson) => practiced.includes(lesson.id))
    const summary = {
      profile: persona.name, band: position.level, gaps: position.gaps.map(({ focus }) => focus),
      starts: results.map(({ trace }) => `${trace[0]?.lesson ?? ''}/${trace[0]?.action ?? ''}`),
      budgets: results.map(({ program }) => program.progress.targetMinutes),
      remaining: results.map(({ program }) => program.current.kind),
      lessons: lessons.length, newGoals: new Set(trace.filter(({ action }) => action === 'lesson').map(({ lesson }) => lesson)).size,
      level: count(lessons.map(({ objective }) => objective.level)),
      context: count(lessons.map(({ speaking }) => speaking?.context ?? 'general')),
      atB2: lessons.filter(({ objective }) => objective.level === 'B2').map(({ id }) => id),
      skills: count(trace.flatMap(({ skills }) => skills)), actions: count(trace.map(({ action }) => action)),
      families: [...new Set(trace.flatMap(({ families }) => families))],
      repeated: exerciseOccurrences.length - new Set(exerciseOccurrences).size,
      incorrect: state.attempts.filter(({ evidence }) => evidence.outcome === 'incorrect').length,
      assisted: state.attempts.filter(({ study }) => study?.supports.length).length,
      independentTransfer: state.attempts.filter((attempt) => attempt.context === 'transfer' && independentCorrect(attempt)).length,
      pending: state.attempts.filter(({ evidence }) => evidence.outcome === 'review_required').length,
      independentAudio: state.listeningPractice?.filter(independentListening).length ?? 0,
      reportedSpeech: state.speakingSessions.filter(({ reportedAt }) => reportedAt).length,
      mastered: lessons.filter((lesson) => ['ready', 'retained'].includes(masteryFor(state, lesson).status)).length,
    }
    expect(trace.length).toBeGreaterThan(0)
    expect(summary.assisted).toBe(1)
    if (persona.language === 'ru') expect(trace[0]?.lesson).toBe('ru.cyrillic')
    if (persona.name === 'EN B1 konuşma öncelikli') expect(summary.reportedSpeech).toBeGreaterThan(0)
    if (!persona.gaps.length && persona.estimate === 'B1') expect(summary.atB2.length).toBeGreaterThan(0)
    expect(summary.level.C1 ?? 0).toBe(0)
    expect(state.speakingAssessments).toEqual([])
    expect(parseBackup(exportBackup(state))).toEqual(state)
    return summary
  })
  if (process.env.LANGUAGE_OS_AUDIT_TRACE === '1') console.info(JSON.stringify(rows, null, 2))
})

it.each([5, 10, 15, 30, 60])('keeps nominal and measured time separate for a %i-minute plan', (minutes) => {
  const persona = personas[4]
  const state = place(persona, 10, minutes)
  const result = logDay(state, catalog.en, persona, 0)
  expect(result.program.progress.targetMinutes).toBeLessThanOrEqual(minutes)
  expect(result.program.progress.targetElapsedSeconds).toBe(result.program.progress.targetMinutes * 37)
  expect(result.program.targetReached).toBe(false)
  expect(result.trace.length).toBeLessThan(24)
})

it('compares five budgeted general and professional B2 days using real placement evidence', () => {
  const persona = personas.find(({ name }) => name === 'EN B2 güçlü')!
  const fullCourse = catalog.en
  const priorCourse = { ...fullCourse, unit: { ...fullCourse.unit,
    lessons: fullCourse.unit.lessons.filter(({ id }) => !englishB2GeneralIds.has(id)) } }
  const summaries = (['general', 'professional', 'before'] as const).map((goal, index) => {
    const course = goal === 'before' ? priorCourse : fullCourse
    let state = place(persona, index + 30, 30, [goal === 'before' ? 'general' : goal])
    expect(workingPlacement(state).level).toBe('B2')
    const days = Array.from({ length: 5 }, (_, day) => {
      const result = logDay(state, course, persona, day)
      state = result.state
      expect(result.program.progress.targetMinutes).toBeLessThanOrEqual(30)
      // An empty continuation list can still leave an ordinary task available.
      expect(result.program.planComplete, `${persona.name} · day ${day + 1}`).toBe(
        result.program.finishedTasks > 0 &&
          (result.program.targetReached || !('minutes' in result.program.current) && result.program.continuationChoices.length === 0))
      return result
    })
    const trace = days.flatMap(({ trace }) => trace)
    const lessons = [...new Set(trace.flatMap(({ lesson, action }) =>
      lesson && !action.startsWith('speaking') && action !== 'listening-practice' ? [lesson] : []))]
    const contextTasks = trace.filter(({ families }) => families.some((family) => ['repair', 'compare', 'synthesis'].includes(family)))
    const newLessons = lessons.filter((id) => englishB2GeneralIds.has(id))
    if (goal !== 'before') expect(lessons.every((id) => course.unit.lessons.find((lesson) => lesson.id === id)?.objective.level === 'B2')).toBe(true)
    expect(parseBackup(exportBackup(state)).attempts).toEqual(state.attempts)
    return { goal, level: workingPlacement(state).level, dayOne: days[0].trace.find(({ lesson }) => lesson)?.lesson,
      minutes: days.map(({ program }) => program.progress.targetMinutes), lessons, newLessons, contextTasks: contextTasks.length,
      consecutiveSameContextFamily: trace.slice(1).filter(({ families }, i) =>
        families.length === 1 && ['repair', 'compare', 'synthesis'].includes(families[0]) &&
        trace[i].families.length === 1 && families[0] === trace[i].families[0]).length }
  })
  console.info('MVP-6L B2 rota karşılaştırması', JSON.stringify(summaries))
  expect(summaries[0].dayOne).toBe('en.weekend-compromise')
  expect(summaries[0].newLessons.length).toBeGreaterThanOrEqual(3)
  expect(summaries[0].consecutiveSameContextFamily).toBeLessThanOrEqual(1)
  expect(summaries[2].dayOne).toBe('en.uncertainty')
  expect(summaries[1].dayOne).toBe('en.uncertainty')
  expect(summaries[1].lessons).toContain('en.report')
  expect(summaries[1].newLessons.length).toBeLessThan(summaries[0].newLessons.length)
})

it.each([
  ['en.weekend-compromise', 'How about the café terrace?', 'Could we use the picnic field?'],
  ['en.friend-repair', 'I meant the ending confused me', 'I meant the whole film was terrible'],
  ['en.travel-recovery', 'the East Gate, every twenty minutes', 'West Gate, every 20 minutes'],
  ['en.story-turning-point', 'I was about to delete the recording when Lina found a backup', 'I deleted the recording before Lina found the backup'],
  ['en.club-debate', 'Sunday opening costs more, but more people could come', 'Sunday opening will definitely double visitor numbers'],
])('publishes %s with scoped assessment and a versioned review cycle', (id, alternative, wrong) => {
  const course = catalog.en
  const lesson = course.unit.lessons.find((item) => item.id === id)!
  const persona = personas.find(({ name }) => name === 'EN B2 güçlü')!
  const at = stamp(0)
  const nextDay = stamp(1)
  const early = new Date(Date.parse(nextDay) - 1).toISOString()
  const start = place(persona, 60, 30)
  expect(isUnlocked(start, course, lesson)).toBe(true)
  expect(isUnlocked(place(personas[4], 61, 30), course, lesson)).toBe(false)
  const guided = finishLesson(start, course, lesson, sampleAnswers(lessonTasks(start, lesson)), at)
  const prepared = teachWords(guided, course, lesson, at)
  const writing = lessonTasks(prepared, lesson)
  expect(writing.map(({ exercise }) => exercise.id)).toEqual([lesson.production.id])
  const sent = finishLesson(prepared, course, lesson, sampleAnswers(writing), at)
  const original = sent.attempts.at(-1)!
  const review = openReviewFor(course, original)!
  const request = buildOpenReviewRequest(course, original, review)
  const input = connectedOpenReview(course, request)
  expect(input.exercise).toBe(lesson.production.prompt)
  expect(input.taskCriteria).toEqual(lesson.pedagogy!.rubric)
  expect(original.evidence.outcome).toBe('review_required')
  const feedback = { ...input.output, corrections: [{ quote: String(original.answer).split('.')[0],
    correction: 'Daha açık bir giriş yaz.', explanation: 'Mesajın amacını en başta belirginleştir.' }],
    revision: 'İlk cümleyi muhatabına uygun bir girişle yeniden yaz.' }
  const reviewed = saveOpenReview(sent, course, request, original.id, feedback, 'user_imported')
  const material = openFollowupMaterial(course, reviewed.attempts.at(-1)!, 'revision', at)!
  const draft: StudyDraft = { id: uuid(80), task: { kind: 'open-followup', attemptId: original.id, phase: 'revision' },
    reason: 'writing_revision', minutes: 0, budget: 30, contentVersion: course.version, contentRevision: material.draftRevision,
    itemIds: [material.itemId], answers: { [material.itemId]: `Here is what I propose. ${original.answer}` },
    openedAt: at, updatedAt: at, revision: 0, step: 0, elapsedSeconds: 0, plays: 0, supports: {} }
  expect(parseBackup(exportBackup({ ...reviewed, studyDrafts: [draft] })).studyDrafts).toEqual([draft])
  const revised = finishOpenFollowup(reviewed, course, draft, at)
  const row = revised.attempts.at(-1)!
  expect(row.answer).toBe(original.answer)
  expect(row.evidence.outcome).toBe('review_required')
  expect(row.openReview?.followups?.[0].assistance).toBe('assisted')
  const fresh = openFollowupMaterial(course, row, 'transfer', at)!
  expect(fresh.prompt).not.toBe(review.prompt)
  expect(masteryFor(revised, lesson)).toEqual(masteryFor(sent, lesson))
  const tried = finishOpenFollowup(revised, course, { ...draft, id: uuid(81),
    task: { kind: 'open-followup', attemptId: original.id, phase: 'transfer' }, contentRevision: fresh.draftRevision,
    itemIds: [fresh.itemId], answers: { [fresh.itemId]: 'I would explain the new situation in my own words.' },
    supports: { writingIndependent: true } }, at)
  expect(openFollowupMaterial(course, tried.attempts.at(-1)!, 'delayed', early)).toBeUndefined()
  const later = openFollowupMaterial(course, tried.attempts.at(-1)!, 'delayed', nextDay)!
  expect(later.prompt).not.toBe(fresh.prompt)

  const tasks = phaseTasks(revised, lesson, 'transfer', at)
  const exercise = tasks[0].exercise
  expect(assess(exercise, alternative, 'en').outcome).toBe('correct')
  expect(assess(exercise, wrong, 'en').outcome).toBe('incorrect')
  const transferred = finishPedagogy(revised, course, lesson, 'transfer', { ...sampleAnswers(tasks), [exercise.id]: alternative }, at)
  expect(phaseTasks(transferred, lesson, 'delayed', early)).toEqual([])
  expect(phaseTasks(transferred, lesson, 'delayed', nextDay).map(({ exercise }) => exercise.id)).toEqual(
    lesson.pedagogy!.checks.map(({ delayed }) => delayed[0].id))
  const delayedSources = phaseTasks(transferred, lesson, 'delayed', nextDay)
    .flatMap(({ exercise }) => contextActivityOf(exercise)?.sources.map(({ text }) => text) ?? [])
  const transferSources = tasks.flatMap(({ exercise }) => contextActivityOf(exercise)?.sources.map(({ text }) => text) ?? [])
  expect(delayedSources.some((source) => transferSources.includes(source))).toBe(false)
  expect(parseBackup(exportBackup(transferred))).toEqual(transferred)
})
