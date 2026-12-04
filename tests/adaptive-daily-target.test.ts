import { buildOpenReviewRequest, openReviewFor, openReviewInput, saveOpenReview } from '../src/domain/open-review'
import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { listeningSources } from '../src/content/assessment/listening-practice'
import { finishListeningPractice } from '../src/domain/listening-practice'
import { catalog } from '../src/content/catalog'
import { registerVocabularySenses, vocabularyPool } from '../src/content/vocabulary'
import type { Course, Lesson } from '../src/content/schema'
import { dailyProgram } from '../src/domain/daily-program'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, dailyStudyProgress, finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, finishReview, finishTypedReview,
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
    remaining: 0, progress: { targetUsed: 3, targetElapsedSeconds: 301, elapsedSeconds: 301 } })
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
    state.activity[0].elapsedSeconds = 301
    await repository.create({ ...state, reviews: [{ cardId: reviewWord.cardId, step: 0, dueAt: at, introducedAt: yesterday }] })
    let saved = await repository.update(state.profile.id, (current) => finishTypedReview(current, course, reviewWord.cardId, recall.accepted[0], at))
    const done = dailyProgram(saved, course, at, zone)
    expect(done).toMatchObject({ targetReached: true, planComplete: true, progress: { targetMinutes: 5, targetElapsedSeconds: 301, elapsedSeconds: 301 } })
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
    expect(dailyStudyProgress(saved, at, zone)).toMatchObject({ targetMinutes: 5, targetElapsedSeconds: 301, extraElapsedSeconds: 28, elapsedSeconds: 329 })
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

test('28 estimated task minutes do not consume the duration target when only nine minutes were measured', () => {
  const state = completedActivity(learner(30), 28)
  state.activity[0].elapsedSeconds = 538
  const program = dailyProgram(state, course, at, zone)
  expect(program).toMatchObject({ planComplete: false, targetReached: false, finishedTasks: 1, remainingActiveSeconds: 1262,
    progress: { targetMinutes: 28, targetElapsedSeconds: 538 } })
  expect(program.current).toMatchObject({ kind: 'budget' })
  expect(program.continuation || program.continuationChoices.length).toBeTruthy()
  const extra = { ...state, dayChoices: { day: '2026-11-30', stopped: true as const },
    activity: [...state.activity, { ...state.activity[0], id: 'extra', minutes: 28, elapsedSeconds: 360, extraDay: '2026-11-30' }] }
  const restored = parseBackup(exportBackup(extra))
  expect(dailyProgram(restored, course, at, zone)).toMatchObject({ stopped: true, planComplete: false, targetReached: false,
    progress: { targetElapsedSeconds: 538, extraElapsedSeconds: 360 } })
  expect(dailyProgram(restored, course, nextDay, zone).stopped).toBe(false)
  expect(dailyProgram({ ...state, dayChoices: extra.dayChoices,
    activity: [{ ...state.activity[0], minutes: 5 }] }, course, at, zone)).toMatchObject({ stopped: true, planComplete: false, targetReached: false })
})

test('an audible lesson can be postponed for this day and the silent task records only its own evidence', () => {
  const fixture = focused(starter)
  let state = learner(30, fixture)
  state = finishLesson(state, fixture, starter, sampleAnswers(lessonTasks(state, starter)), at)
  const words = phaseTasks(state, starter, 'vocabulary', at, undefined, true)
  expect(words.some(({ exercise }) => exercise.kind === 'open')).toBe(false)
  state = finishPedagogy(state, fixture, starter, 'vocabulary', sampleAnswers(words), at, undefined, at, undefined, { focusedVocabulary: true })
  state = finishLesson(state, fixture, starter, sampleAnswers(lessonTasks(state, starter)), at)
  state = finishPedagogy(state, fixture, starter, 'transfer', sampleAnswers(phaseTasks(state, starter, 'transfer', at)), at)
  state = finishPedagogy(state, fixture, starter, 'reading', sampleAnswers(phaseTasks(state, starter, 'reading', at)), at)
  expect(dailyPlan(state, fixture, at, zone, false)).toMatchObject({ phase: 'listening' })
  const postponed: LearningState = { ...state, dayChoices: { day: '2026-11-30', deferred: ['listening', 'speaking'] } }
  expect(postponed.attempts).toEqual(state.attempts)
  expect(postponed.skippedListening).toEqual([])
  expect(dailyPlan(postponed, fixture, at, zone, false)).toMatchObject({ phase: 'revision' })
  const revised = finishPedagogy(postponed, fixture, starter, 'revision', sampleAnswers(phaseTasks(postponed, starter, 'revision', at)), at,
    undefined, at, undefined, { deferListening: true })
  expect(revised.attempts.at(-1)?.evidence).toMatchObject({ skill: 'writing', outcome: 'review_required' })
  expect(revised.attempts.some(({ context }) => context === 'listening')).toBe(false)
  expect(dailyPlan(revised, fixture, nextDay, zone, false)).toMatchObject({ phase: 'delayed' })
  const reviewed = finishPedagogy(revised, fixture, starter, 'delayed', sampleAnswers(phaseTasks(revised, starter, 'delayed', nextDay)), nextDay)
  expect(dailyPlan(reviewed, fixture, nextDay, zone, false)).toMatchObject({ phase: 'listening' })
})

test('free vocabulary is offered explicitly and does not become an automatic continuation loop', () => {
  const empty = { ...course, unit: { ...course.unit, lessons: [] } }
  // This no-lesson fixture can register stand-alone cards only. Expansion cards require a course objective.
  const standAlone = [...vocabularyPool(course).values()].map(({ sense }) => sense).filter(({ expansion }) => !expansion)
  registerVocabularySenses({ en: { ...catalog.en }, ru: { ...catalog.ru }, es: empty }, standAlone)
  const state = completedActivity(learner(30), 30)
  const initial = dailyProgram(state, empty, at, zone)
  expect(initial.continuation).toBeUndefined()
  const free = initial.continuationChoices.find(({ task }) => task.kind === 'vocabulary')!.task
  if (free.kind !== 'vocabulary') throw new Error('Expected free vocabulary')
  const learned = finishPoolVocabulary(state, course, free.cardIds, sampleAnswers(poolVocabularyTasks(course, free.cardIds, true)),
    at, zone, undefined, initial.continuationBudget, { focused: true, opened: true })
  expect(learned.attempts.map(({ evidence }) => evidence.observation)).toEqual(
    ['recognition', 'controlled_production', 'recognition', 'controlled_production'],
  )
  expect(learned.attempts.every(({ lessonId }) => !lessonId)).toBe(true)
  const done = dailyProgram(learned, empty, at, zone)
  expect(done.continuation).toBeUndefined()
  expect(done.continuationChoices).toEqual([])
  expect(done.continuationReason).toContain('yeni uygun çalışma yok')
  expect(learned.reviews.every(({ dueAt }) => dueAt === nextDay)).toBe(true)
})

const dailyProfiles = (['en', 'ru', 'es'] as const).flatMap((language) =>
  (language === 'en' ? [5, 15, 30, 60] : [5, 15, 30]).map((minutes) => ({ language, minutes })))

test.each(dailyProfiles)('$language has a bounded, teachable route for a $minutes-minute goal', ({ language, minutes }) => {
  const course = catalog[language]
  const estimate = language === 'en' ? 'B1' : 'A1'
  const target = language === 'en' ? 'B2' : 'A2'
  let state = finishPlacement(initialState({
    id: '68abb815-0856-4dc5-95be-862517eba186', language, estimate, target, minutes,
    goals: ['general', 'professional', 'exam'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, language === 'es' ? null : sampleAnswers(course.placement), yesterday)
  const seen: string[] = []
  const categories = new Set<string>()
  for (let index = 0; index < 32; index++) {
    const program = dailyProgram(state, course, at, zone)
    if (program.targetReached) break
    const plan = 'minutes' in program.current ? program.current : program.continuation
    if (!plan || !('minutes' in plan)) break
    const before = state.activity.length
    if (plan.kind === 'review') {
      const word = vocabularyPool(course).get(plan.cardIds[0])?.learning.recall
      if (!word || word.kind !== 'fill') {
        state = finishReview(state, plan.cardIds[0], 'remembered', at)
      } else state = finishTypedReview(state, course, plan.cardIds[0], word.accepted[0], at)
      categories.add('review')
    } else if (plan.kind === 'vocabulary') {
      const tasks = poolVocabularyTasks(course, plan.cardIds, true)
      state = finishPoolVocabulary(state, course, plan.cardIds, sampleAnswers(tasks), at, zone, undefined, undefined, { focused: true, opened: true })
      categories.add('pool')
      seen.push(plan.cardIds.join(','))
    } else if (plan.kind === 'listening-practice') {
      const source = listeningSources(course).find(({ id }) => id === plan.sourceId)!
      state = finishListeningPractice(state, source, {
        id: 'e0255bae-d821-4c18-8cf6-77966ac128a4',
        task: { kind: plan.kind, lessonId: source.lessonId, sourceId: source.id }, reason: 'new_learning',
        itemIds: source.items.map(({ exercise }) => exercise.id), contentVersion: course.version, contentRevision: studyContentRevision(source),
        minutes: plan.minutes, budget: minutes, openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 1,
        answers: {}, supports: {}, elapsedSeconds: 0,
      }, sampleAnswers(source.items), at)
      categories.add('listening')
      seen.push(source.id)
    } else {
      const lesson = course.unit.lessons.find(({ id }) => id === plan.lessonId)!
      if (plan.kind === 'speaking') {
        state = { ...state, dayChoices: { day: '2026-11-30', deferred: ['speaking'] } }
        categories.add('speaking-deferred')
        continue
      }
      if (plan.kind === 'pedagogy') {
        const tasks = phaseTasks(state, lesson, plan.phase, at, plan.vocabularyCardIds, true)
        state = finishPedagogy(state, course, lesson, plan.phase, sampleAnswers(tasks), at, plan.phase === 'listening' ? 'played' : undefined,
          at, plan.vocabularyCardIds, { focusedVocabulary: true })
        categories.add(plan.phase)
        seen.push(tasks.map(({ exercise }) => exercise.id).join(','))
      } else {
        const tasks = lessonTasks(state, lesson)
        categories.add(tasks.every(({ exercise }) => exercise.kind === 'open') ? 'writing' : 'instruction')
        state = finishLesson(state, course, lesson, sampleAnswers(tasks), at)
        seen.push(tasks.map(({ exercise }) => exercise.id).join(','))
      }
    }
    expect(state.activity).toHaveLength(before + 1)
    state = { ...state, activity: state.activity.map((item, index) => index === before
      ? { ...item, elapsedSeconds: item.minutes * 45 } : item) }
  }
  expect(seen.length).toBeGreaterThan(0)
  expect(new Set(seen).size).toBe(seen.length)
  expect([...categories].some((category) => ['instruction', 'vocabulary', 'transfer'].includes(category))).toBe(true)
  if (language === 'en' && minutes >= 30) expect([...categories]).toEqual(expect.arrayContaining(['vocabulary', 'writing', 'transfer', 'reading']))
  if (minutes <= 30) expect(dailyProgram(state, course, at, zone).targetReached).toBe(true)
  expect(state.attempts.filter(({ evidence }) => evidence.observation === 'free_production')
    .every(({ evidence }) => evidence.outcome === 'review_required')).toBe(true)
  expect(parseBackup(exportBackup(state))).toEqual(state)
  console.info(`${language} ${estimate} ${minutes} min · ${[...categories].join(', ')} · ${dailyStudyProgress(state, at, zone).targetElapsedSeconds} s`)
})

test('listening can use measured time remaining after large planning estimates', () => {
  const course = catalog.en
  const state = finishPlacement(initialState({
    id: '3320d688-4265-4aba-b198-0ff90807cd31', language: 'en', estimate: 'B1', target: 'B2', minutes: 30,
    goals: ['general', 'professional', 'exam'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, sampleAnswers(course.placement), yesterday)
  const item = { id: 'prior', kind: 'lesson' as const, itemId: 'en.experience', at, minutes: 28 }
  const legacy = dailyProgram({ ...state, activity: [item] }, course, at, zone)
  expect(legacy.current.kind).not.toBe('listening-practice')
  expect(legacy.alternatives.some(({ kind }) => kind === 'listening-practice')).toBe(false)
  const measured = dailyProgram({ ...state, activity: [{ ...item, elapsedSeconds: 538 }] }, course, at, zone)
  expect(measured.current.kind).toBe('budget')
  expect(measured.continuation?.kind).toBe('listening-practice')
  expect(measured.planComplete).toBe(false)
  expect(measured.remainingActiveSeconds).toBe(1262)
  expect(measured.used).toBe(28)
  const completed = dailyProgram({ ...state, activity: [{ ...item, elapsedSeconds: 1800 }] }, course, at, zone)
  expect(completed.current.kind).toBe('budget')
  expect(completed.alternatives.some(({ kind }) => kind === 'listening-practice')).toBe(false)
})

test('a legacy same-day first review waits 24 hours without rewriting old review debt', () => {
  const firstCard = starter.vocabulary[0].id
  const overdueCard = starter.vocabulary[1].id
  const start = learner(15)
  const state = { ...start, reviews: [
    { cardId: firstCard, introducedAt: at, dueAt: at, step: 0 },
    { cardId: overdueCard, introducedAt: yesterday, dueAt: at, step: 0 },
  ] }
  const restored = parseBackup(exportBackup(state))
  expect(restored.reviews).toEqual(state.reviews)
  const due = dailyPlan(restored, course, at, zone, true, { minutes: 15, reviewOnly: true })
  expect(due).toMatchObject({ kind: 'review', cardIds: [overdueCard] })
  expect(() => finishReview(restored, firstCard, 'remembered', '2026-12-01T09:59:59.999Z')).toThrow(/tekrar zamanı/)
  expect(finishReview(restored, firstCard, 'remembered', nextDay).reviewHistory.at(-1)?.cardId).toBe(firstCard)
})

test('an open pool sentence can be reviewed later without scoring or spending progress a second time', async () => {
  const legacy = learner(15)
  const cardId = vocabularyPool(course).values().next().value!.card.id
  const tasks = poolVocabularyTasks(course, [cardId])
  const next = finishPoolVocabulary(legacy, course, [cardId], sampleAnswers(tasks), at, zone, undefined, undefined, { opened: true })
  const original = next.attempts.find(({ evidence }) => evidence.outcome === 'review_required')!
  expect(original.openReview?.prompt).toBe(tasks[2].exercise.prompt)
  expect(dailyProgram(next, course, at, zone).current.kind).not.toBe('review')
  const request = buildOpenReviewRequest(course, original, original.openReview!)
  const { output } = openReviewInput(request, original.openReview!)
  const report = { ...output, revision: 'Cümledeki yeri daha açık belirt.', corrections: [] }
  const repository = new IndexedLearningRepository('open-pool-review')
  try {
    await repository.create(next)
    const save = (current: LearningState) => saveOpenReview(current, course, request, original.id, report, 'user_imported')
    const reviewed = await repository.update(legacy.profile.id, save)
    const attempt = reviewed.attempts.find(({ id }) => id === original.id)!
    expect(attempt.answer).toBe(original.answer)
    expect(attempt.evidence).toEqual(original.evidence)
    expect(attempt.openReview?.feedback?.report).toEqual(report)
    expect(reviewed.activity).toEqual(next.activity)
    expect(await repository.update(legacy.profile.id, save)).toEqual(reviewed)
    const backup = parseBackup(exportBackup(reviewed))
    expect(backup).toEqual(reviewed)
    expect(() => saveOpenReview(next, course, request, original.id, { ...report, reference: 'bada' }, 'user_imported')).toThrow(/eşleşmiyor/)
    expect(() => saveOpenReview(next, course, request, original.id, { ...report,
      corrections: [{ quote: 'A sentence the learner never entered', correction: 'X', explanation: 'Y' }],
    }, 'user_imported')).toThrow(/alıntı/)
    const historical = { ...next, attempts: next.attempts.map((item) => {
      const copy = { ...item }
      delete copy.openReview
      return copy
    }) }
    expect(parseBackup(exportBackup(historical))).toEqual(historical)
    expect(openReviewFor(course, historical.attempts.at(-1)!)).toEqual(original.openReview)
  } finally { await repository.delete() }
})
