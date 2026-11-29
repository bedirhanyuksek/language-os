import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyEvidence } from '../src/content/curriculum/language-audit'
import { packedLessons } from '../src/content/curriculum/packs'
import englishThirdWave from '../src/content/packs/en-mvp2b-third-wave.json'
import englishFourthWave from '../src/content/packs/en-mvp2b-fourth-wave.json'
import russianSecondWave from '../src/content/packs/ru-mvp2b-second-wave.json'
import russianThirdWave from '../src/content/packs/ru-mvp2b-third-wave.json'
import russianFourthWave from '../src/content/packs/ru-mvp2b-fourth-wave.json'
import spanishThirdWave from '../src/content/packs/es-mvp2b-third-wave.json'
import spanishFourthWave from '../src/content/packs/es-mvp2b-fourth-wave.json'
import { mapPlacement } from '../src/domain/assessment'
import { nextDiagnostic } from '../src/domain/diagnostic'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyMinutes, dailyPlan, finishDiagnostic, finishLesson, finishPedagogy, finishTypedReview,
  lessonTasks, masteryFor } from '../src/domain/progress'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { answer, answers, at, start, zone } from './personal-path-fixture'

const day = 86_400_000
const russianExpansionLessonCount = russianSecondWave.lessons.length + russianThirdWave.lessons.length +
  russianFourthWave.lessons.length
const russianFourthWaveIds = new Set(russianFourthWave.lessons.map(({ id }) => id))
const courseIndexes = new Map(Object.values(catalog).map((course) => [course, {
  lessonById: new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson])),
  recallById: new Map(course.unit.lessons.flatMap(({ pedagogy }) => pedagogy?.vocabulary ?? [])
    .map(({ cardId, recall }) => [cardId, recall])),
}]))

test.each([5, 15, 30, 60])('%i minute plan advances while overdue cards compete for time', (minutes) => {
  for (const course of Object.values(catalog)) {
    let state = start(course, minutes)
    state = { ...state, profile: { ...state.profile, days: [0, 1, 2, 3, 4, 5, 6], target: 'C1' } }
    const { lessonById, recallById } = courseIndexes.get(course)!
    const overdue = '2026-11-12T10:00:00.000Z'
    const backlog = [...recallById.keys()].slice(-65).map((cardId) => ({
      cardId, step: 0, dueAt: overdue, introducedAt: overdue, lastAt: overdue, lastResult: 'again' as const,
    }))
    state = { ...state, reviews: backlog }
    let constrainedBatches = 0
    let previousNonReview = true
    let speakingOffers = 0
    const totals = { review: 0, instruction: 0, skills: 0, vocabulary: 0, delayed: 0 }
    const days = minutes === 5 ? 28 : 14
    for (let elapsed = 0; elapsed < days; elapsed++) {
      const now = new Date(Date.parse(at) + elapsed * day).toISOString()
      let nonReview = 0
      for (let block = 0; block < minutes; block++) {
        const plan = dailyPlan(state, course, now, zone)
        if (!('minutes' in plan)) break
        expect(dailyMinutes(state, now, zone) + plan.minutes).toBeLessThanOrEqual(minutes)
        if (plan.kind === 'review') {
          totals.review += plan.minutes
          for (const id of plan.cardIds) {
            const response = backlog.slice(0, 8).some(({ cardId }) => cardId === id)
              ? '___' : String(answer(recallById.get(id)!))
            state = finishTypedReview(state, course, id, response, now)
          }
          continue
        }
        const lesson = lessonById.get(plan.lessonId)!
        if (plan.kind === 'speaking') {
          speakingOffers++
          state = { ...state, skippedSpeaking: [...state.skippedSpeaking, lesson.id] }
          continue
        }
        nonReview += plan.minutes
        if (plan.kind === 'pedagogy') {
          const tasks = phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds)
          if (plan.phase === 'vocabulary') {
            totals.vocabulary += plan.minutes
            const batch = new Set(tasks.map(({ conceptId }) => conceptId))
            if (state.reviews.filter(({ lastResult }) => lastResult !== 'remembered').length >= minutes) {
              expect(batch.size).toBe(1)
              constrainedBatches++
            }
            expect(tasks).toHaveLength(batch.size * 3)
          } else if (plan.phase === 'delayed') totals.delayed += plan.minutes
          else totals.skills += plan.minutes
          state = finishPedagogy(state, course, lesson, plan.phase, answers(tasks), now, plan.phase === 'listening' ? 'played' : undefined, now, plan.vocabularyCardIds)
        } else {
          const tasks = lessonTasks(state, lesson)
          totals[tasks.some(({ exercise }) => exercise.kind === 'open') ? 'skills' : 'instruction'] += plan.minutes
          state = finishLesson(state, course, lesson, answers(tasks), now)
        }
      }
      const finishedStarter = course.language === 'es' && course.unit.lessons.every((lesson) =>
        ['ready', 'retained'].includes(masteryFor(state, lesson).status) &&
        state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && context === 'revision'))
      expect(nonReview > 0 || (minutes === 5 && previousNonReview) || finishedStarter, `${course.language}, gün ${elapsed + 1}`).toBe(true)
      previousNonReview = nonReview > 0
    }
    expect(totals.review).toBeGreaterThan(0)
    expect(totals.instruction).toBeGreaterThan(0)
    expect(totals.skills).toBeGreaterThan(0)
    expect(totals.vocabulary).toBeGreaterThan(0)
    if (minutes === 5) expect(constrainedBatches).toBeGreaterThan(0)
    const wrong = backlog[0].cardId
    expect(state.reviewHistory.some(({ cardId, result }) => cardId === wrong && result === 'again')).toBe(true)
    expect(vocabularyEvidence(course, state).find(({ term }) =>
      course.unit.lessons.flatMap(({ vocabulary }) => vocabulary).some((card) => card.id === wrong && card.term === term))?.delayedRecall).toBe(false)
    for (const original of backlog.filter(({ cardId }) => !state.reviewHistory.some((entry) => entry.cardId === cardId))) {
      expect(state.reviews.find(({ cardId }) => cardId === original.cardId)).toEqual(original)
    }
    for (const lesson of course.unit.lessons.filter(({ objective }) => objective.level === 'C2')) {
      expect(masteryFor(state, lesson).status).toBe('not_assessed')
    }
    expect(parseBackup(exportBackup(state))).toEqual(state)
    if (process.env.npm_lifecycle_event === 'curriculum:report') {
      console.log(JSON.stringify({ balance: course.language, minutes, days, constrainedBatches, speakingOffers, ...totals }))
    }
  }
})

test.each([[15, 'C1'], [30, 'C1'], [60, 'C1'], [15, 'C2']] as const)(
  'B1-like learner with %i minutes progresses toward a %s target', (minutes, target) => {
  const course = catalog.en
  const { lessonById, recallById } = courseIndexes.get(course)!
  let state = start(course, minutes,
    { 'en.diagnostic.2': 'have lead', 'en.placement.3': 'an interview' })
  state = { ...state, profile: { ...state.profile, target } }
  for (const expected of ['reading', 'listening', 'grammar', 'vocabulary']) {
    const sample = nextDiagnostic(course, state)!
    expect(sample.exercise.skill).toBe(expected)
    const response = expected === 'grammar' || expected === 'vocabulary' ? 'I don’t know' : answer(sample.exercise)
    state = finishDiagnostic(state, course, sample.exercise.id, response, at, Boolean(sample.audio))
  }
  expect(nextDiagnostic(course, state)).toBeUndefined()
  expect(parseBackup(exportBackup(state))).toEqual(state)
  expect(mapPlacement(state.attempts)).toEqual(expect.arrayContaining([
    expect.objectContaining({ skill: 'listening', correct: 1, confidence: 'low' }),
    expect.objectContaining({ skill: 'speaking', status: 'not_assessed' }),
  ]))
  expect(dailyPlan(state, course, at, zone)).toMatchObject({ kind: 'lesson', lessonId: 'en.experience' })
  const seen = new Set<string>()
  const newStudy = new Map<string, number>()
  let reviewMinutes = 0
  let missedRecall = false
  const missedPhases = new Set<string>()
  const cultureVocabularyBatches: number[] = []
  let cultureTransferMiss = false
  let cultureRepair = false
  let completedOn = 0
  const routePack = packedLessons.filter(({ language, entry }) => language === 'en' &&
    ['B1', 'B2', 'B2+', 'C1', ...(target === 'C2' ? ['C2'] : [])].includes(entry.level))
  const previousHorizon = target === 'C2' ? 200 : 170
  const finalLessonId = target === 'C2' ? 'en.mediation' : 'en.seminar'
  const previousAllowance = previousHorizon + routePack.filter(({ entry }) => entry.audioMode === 'script-practice').length * 10
  // The 15-minute profile needs more days to accommodate new reviews alongside instruction.
  const additionalReviewDays = (englishThirdWave.lessons.length + englishFourthWave.lessons.length) * 3
  const horizon = previousAllowance + (minutes === 15 ? additionalReviewDays : 0)
  for (let elapsed = 0; elapsed < horizon && !completedOn; elapsed++) {
    if (elapsed === previousHorizon) {
      const oldEndpoint = course.unit.lessons.find(({ id }) => id === finalLessonId)!
      expect(masteryFor(state, oldEndpoint).status).toBe('retained')
    }
    const now = new Date(Date.parse(at) + elapsed * day).toISOString()
    for (let count = 0; count < 60; count++) {
      const plan = dailyPlan(state, course, now, zone)
      if (plan.kind === 'complete') completedOn = elapsed + 1
      if (!('minutes' in plan)) break
      expect(dailyMinutes(state, now, zone) + plan.minutes).toBeLessThanOrEqual(minutes)
      if (plan.kind === 'review' || (plan.kind === 'pedagogy' && plan.phase === 'delayed')) reviewMinutes += plan.minutes
      else if (plan.kind !== 'speaking' && !(plan.kind === 'pedagogy' && plan.phase === 'foundation')) {
        const vocabularyBatch = plan.kind === 'pedagogy' && plan.phase === 'vocabulary'
          ? phaseTasks(state, lessonById.get(plan.lessonId)!, plan.phase, now, plan.vocabularyCardIds)[0]?.conceptId : undefined
        const key = plan.kind === 'pedagogy' ? [plan.lessonId, plan.phase, vocabularyBatch].filter(Boolean).join(':') :
          `${plan.lessonId}:${lessonTasks(state, lessonById.get(plan.lessonId)!)
            .some(({ exercise }) => exercise.kind === 'open') ? 'draft' : 'instruction'}`
        if (!newStudy.has(key)) newStudy.set(key, plan.minutes)
      }
      if (plan.kind === 'review') {
        for (const id of plan.cardIds) {
          const recall = recallById.get(id)!
          const isGap = !missedRecall && id === 'en.experience.word.1'
          state = finishTypedReview(state, course, id, isGap ? 'wrong expression' : String(answer(recall)), now)
          if (isGap) missedRecall = true
        }
        continue
      }
      const lesson = lessonById.get(plan.lessonId)!
      seen.add(lesson.id)
      if (plan.kind === 'speaking') {
        expect(plan.reason).toContain('Henüz konuşma raporun yok')
        seen.add('speaking')
        state = { ...state, skippedSpeaking: [...state.skippedSpeaking, lesson.id] }
      } else if (plan.kind === 'pedagogy') {
        const tasks = phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds)
        const response = answers(tasks)
        if (lesson.id === 'en.intercultural' && plan.phase === 'transfer' && !cultureTransferMiss) {
          response[tasks[0].exercise.id] = 'mistook'
          cultureTransferMiss = true
        }
        if (lesson.id === 'en.intercultural' && plan.phase === 'foundation') {
          expect(tasks[0].exercise.id).toBe('en.intercultural.form.1.foundation')
          cultureRepair = true
        }
        const cultureVocabulary = lesson.id === 'en.intercultural' && plan.phase === 'vocabulary'
        const cardIds = new Set(tasks.map(({ conceptId }) => conceptId))
        if (cultureVocabulary) {
          expect(state.reviews.some(({ cardId }) => cardIds.has(cardId))).toBe(false)
          expect(tasks).toHaveLength(cardIds.size * 3)
          cultureVocabularyBatches.push(cardIds.size)
        }
        if (lesson.id === 'en.uncertainty' && ['transfer', 'reading', 'delayed'].includes(plan.phase) && !missedPhases.has(plan.phase)) {
          response[tasks[0].exercise.id] = 'Uncertain'
          missedPhases.add(plan.phase)
        }
        state = finishPedagogy(state, course, lesson, plan.phase, response,
          now, plan.phase === 'listening' ? 'played' : undefined, now, plan.vocabularyCardIds)
        if (cultureVocabulary) {
          expect(state.reviews.filter(({ cardId }) => cardId.startsWith('en.intercultural.word.')))
            .toHaveLength(cultureVocabularyBatches.reduce((total, count) => total + count, 0))
        }
      } else state = finishLesson(state, course, lesson, answers(lessonTasks(state, lesson)), now)
    }
  }
  expect(completedOn, `Studied ${seen.size - 1} lessons in ${horizon} days`).toBeGreaterThan(0)
  expect(cultureRepair).toBe(true)
  expect(cultureVocabularyBatches.reduce((sum, size) => sum + size, 0)).toBe(6)
  expect(cultureVocabularyBatches.every((size) => size >= 1 && size <= 3)).toBe(true)
  const cultureUses = state.attempts.filter(({ exerciseId }) => /^en\.intercultural\.word(?:\.\d+)?\.use$/.test(exerciseId))
  expect(cultureUses).toHaveLength(6)
  expect(cultureUses.every(({ evidence }) => evidence.observation === 'free_production' && evidence.outcome === 'review_required')).toBe(true)
  expect(seen.has('en.routine')).toBe(false)
  expect(seen.has('en.identity')).toBe(false)
  expect(seen.has('en.rebuttal')).toBe(true)
  expect(seen.has('en.brief')).toBe(true)
  expect(seen.has('en.station')).toBe(false)
  expect(seen.has('en.evidence')).toBe(true)
  expect(seen.has('en.appointment')).toBe(false)
  expect(seen.size).toBe((target === 'C2' ? 20 : 18) + routePack.length)
  for (const { entry } of routePack) {
    expect(seen.has(entry.id), entry.id).toBe(true)
    if (entry.audioMode === 'script-practice') {
      expect(state.skippedListening, entry.id).toContain(entry.id)
      expect(state.attempts.some(({ lessonId, context }) => lessonId === entry.id && context === 'listening')).toBe(false)
    }
  }
  expect(seen.has('speaking')).toBe(true)
  expect(missedRecall).toBe(true)
  expect([...missedPhases].sort()).toEqual(['delayed', 'reading', 'transfer'])
  expect(state.attempts.some(({ lessonId, context, exerciseId }) =>
    lessonId === 'en.uncertainty' && context === 'reading' && exerciseId.endsWith('.retry.reading'))).toBe(true)
  const end = course.unit.lessons.find(({ id }) => id === finalLessonId)!
  expect(masteryFor(state, end).status).toBe('retained')
  expect(state.profile.estimate).toBe('B1')
  expect(state.speakingAssessments).toHaveLength(0)
  expect(vocabularyEvidence(course, state)).toEqual(expect.arrayContaining([
    expect.objectContaining({ term: 'strike up a conversation', encountered: true, recalled: true, productionSubmitted: true, delayedRecall: true }),
    expect.objectContaining({ term: 'single ticket', encountered: false, productionSubmitted: false, delayedRecall: false }),
  ]))
  const lexical = vocabularyEvidence(course, state)
  expect(lexical.reduce((sum, { failedTypedRecalls }) => sum + failedTypedRecalls, 0)).toBe(1)
  expect(seen.has('en.story') && seen.has('en.media')).toBe(true)
  expect(newStudy.size).toBeGreaterThan(90)
  if (process.env.npm_lifecycle_event === 'curriculum:report') {
    console.log(JSON.stringify({
      target, dailyMinutes: minutes, completedOn, newLessons: seen.size - 1, firstTimeBlocks: newStudy.size,
      firstTimePlannerMinutes: [...newStudy.values()].reduce((sum, value) => sum + value, 0),
      reviewAndDelayedPlannerMinutes: reviewMinutes,
      introducedCards: state.reviews.length,
      controlledRecall: lexical.filter(({ recalled }) => recalled).length,
      delayedRecall: lexical.filter(({ delayedRecall }) => delayedRecall).length,
      withRecallFailure: lexical.filter(({ failedTypedRecalls }) => failedTypedRecalls > 0).length,
      productionSubmitted: lexical.filter((card) => card.productionSubmitted).length,
      independentUseReported: lexical.filter((card) => card.independentUseReported).length,
      phases: [...new Set([...newStudy.keys()].map((key) => key.split(':')[1]))],
    }))
  }
})

test.each([...Object.values(catalog).map((course) => ({ course, target: 'A2' as const })),
  { course: catalog.es, target: 'B1' as const }])('$course.language beginner reaches the end of the $target route locally', ({ course, target }) => {
  const { lessonById, recallById } = courseIndexes.get(course)!
  const misses = Object.fromEntries(course.placement.filter(({ exercise }) => exercise.kind !== 'open')
    .map(({ exercise }) => [exercise.id, 'Bilmiyorum']))
  let state = start(course, 30, misses)
  state = { ...state, profile: { ...state.profile, estimate: 'A1', target } }
  const first = dailyPlan(state, course, at, zone)
  expect(first).toMatchObject({ kind: 'lesson', lessonId: { en: 'en.identity', ru: 'ru.cyrillic', es: 'es.saludos' }[course.language] })
  const studies = new Map<string, number>()
  let reviewMinutes = 0
  let completedOn = 0
  const addedDays = {
    en: 0,
    ru: russianExpansionLessonCount * 3,
    // The eight fourth-wave lessons add study blocks and typed reviews at the same 30-minute daily budget.
    es: spanishThirdWave.lessons.length + spanishFourthWave.lessons.length * 3,
  }
  const dayLimit = 90 + addedDays[course.language]
  for (let elapsed = 0; elapsed < dayLimit && !completedOn; elapsed++) {
    const now = new Date(Date.parse(at) + elapsed * day).toISOString()
    for (let block = 0; block < 30; block++) {
      const plan = dailyPlan(state, course, now, zone)
      if (plan.kind === 'complete') completedOn = elapsed + 1
      if (!('minutes' in plan)) break
      expect(dailyMinutes(state, now, zone) + plan.minutes).toBeLessThanOrEqual(30)
      if (plan.kind === 'review') {
        reviewMinutes += plan.minutes
        for (const id of plan.cardIds) {
          const recall = recallById.get(id)!
          state = finishTypedReview(state, course, id, String(answer(recall)), now)
        }
        continue
      }
      const lesson = lessonById.get(plan.lessonId)!
      if (plan.kind === 'speaking') {
        state = { ...state, skippedSpeaking: [...state.skippedSpeaking, lesson.id] }
        continue
      }
      const tasks = plan.kind === 'pedagogy' ? phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds) : lessonTasks(state, lesson)
      if (plan.kind === 'pedagogy' && plan.phase === 'delayed') reviewMinutes += plan.minutes
      else {
        const phase = plan.kind === 'pedagogy' ? plan.phase : tasks.some(({ exercise }) => exercise.kind === 'open') ? 'draft' : 'instruction'
        const key = [lesson.id, phase, phase === 'vocabulary' ? tasks[0]?.conceptId : undefined].filter(Boolean).join(':')
        if (!studies.has(key)) studies.set(key, plan.minutes)
      }
      if (plan.kind === 'pedagogy') state = finishPedagogy(state, course, lesson, plan.phase, answers(tasks),
        now, plan.phase === 'listening' ? 'played' : undefined, now, plan.vocabularyCardIds)
      else state = finishLesson(state, course, lesson, answers(tasks), now)
    }
  }
  const reached = new Set(state.attempts.flatMap(({ lessonId }) => lessonId ? [lessonId] : []))
  const phases = [...new Set([...studies.keys()].map((key) => key.split(':')[1]))].sort()
  expect(completedOn, `Route did not finish within ${dayLimit} days`).toBeGreaterThan(0)
  const routePack = packedLessons.filter(({ language, entry }) => language === course.language &&
    ['A1', 'A2', ...(target === 'B1' ? ['B1'] : [])].includes(entry.level))
  expect(reached.size).toBe({ en: 11, ru: 13, es: 9 }[course.language] + routePack.length)
  for (const { entry, lesson } of routePack) {
    expect(reached.has(entry.id), entry.id).toBe(true)
    if (!entry.audioMode) continue
    const attempts = state.attempts.filter(({ lessonId }) => lessonId === lesson.id)
    if (entry.audioMode === 'script-practice') {
      expect(state.skippedListening, lesson.id).toContain(lesson.id)
      expect(attempts.some(({ context }) => context === 'listening'), lesson.id).toBe(false)
    }
    const transfer = attempts.find(({ context }) => context === 'transfer')!
    const delayed = attempts.find(({ context }) => context === 'delayed')!
    expect(Date.parse(delayed.at) - Date.parse(transfer.at), lesson.id).toBeGreaterThanOrEqual(day)
    expect(delayed.exerciseId, lesson.id).not.toBe(transfer.exerciseId)
    if (russianFourthWaveIds.has(lesson.id)) expect(masteryFor(state, lesson).status, lesson.id).toBe('retained')
    expect(attempts.find(({ exerciseId }) => exerciseId === lesson.production.id)?.evidence.outcome)
      .toBe('review_required')
    for (const { id } of lesson.vocabulary) {
      expect(state.reviews.some(({ cardId }) => cardId === id), id).toBe(true)
    }
  }
  expect(reached.has({ en: 'en.host', ru: 'ru.housing', es: 'es.perfect' }[course.language])).toBe(true)
  expect(phases).toEqual(['draft', 'instruction', 'listening', 'reading', 'revision', 'transfer', 'vocabulary'])
  expect(parseBackup(exportBackup(state))).toEqual(state)
  if (process.env.npm_lifecycle_event === 'curriculum:report') {
    console.log(JSON.stringify({ beginner: course.language, reached: reached.size, completedOn, blocks: studies.size,
      firstTimePlannerMinutes: [...studies.values()].reduce((sum, value) => sum + value, 0), reviewMinutes,
      introducedCards: state.reviews.length, speakingOffers: state.skippedSpeaking.length, phases }))
  }
})

test.each(['B2', 'C2'] as const)('Russian A1 start links movement and aspect to the %s route', (target) => {
  const course = catalog.ru
  const { lessonById, recallById } = courseIndexes.get(course)!
  const targets = ['ru.directions', 'ru.routes', 'ru.aspect', 'ru.register', 'ru.implication']
    .filter((id) => target === 'C2' || !['ru.register', 'ru.implication'].includes(id))
  let state = start(course, 30)
  state = { ...state, profile: { ...state.profile, estimate: 'A1', target } }
  const order: string[] = []
  const studied = new Set<string>()
  let firstStudyMinutes = 0
  let reviewMinutes = 0
  const firstBlocks = new Set<string>()
  let completedOn = 0
  // Allow study and reviews for each lesson added after the first wave.
  const dayLimit = 180 + russianExpansionLessonCount * 4
  for (let elapsed = 0; elapsed < dayLimit && !completedOn; elapsed++) {
    const now = new Date(Date.parse(at) + elapsed * day).toISOString()
    for (let block = 0; block < 30; block++) {
      const plan = dailyPlan(state, course, now, zone)
      if (plan.kind === 'complete') completedOn = elapsed + 1
      if (!('minutes' in plan)) break
      expect(dailyMinutes(state, now, zone) + plan.minutes).toBeLessThanOrEqual(30)
      if (plan.kind === 'review') {
        reviewMinutes += plan.minutes
        for (const id of plan.cardIds) {
          const recall = recallById.get(id)!
          state = finishTypedReview(state, course, id, String(answer(recall)), now)
        }
        continue
      }
      const lesson = lessonById.get(plan.lessonId)!
      if (plan.kind === 'lesson') studied.add(lesson.id)
      if (plan.kind === 'pedagogy' && plan.phase === 'delayed') reviewMinutes += plan.minutes
      else if (plan.kind !== 'speaking') {
        const phase = plan.kind === 'pedagogy' ? plan.phase : plan.kind
        const batch = phase === 'vocabulary' && plan.kind === 'pedagogy' && plan.vocabularyCardIds?.[0]
        const key = [lesson.id, phase, batch].filter(Boolean).join(':')
        if (!firstBlocks.has(key)) firstStudyMinutes += plan.minutes
        firstBlocks.add(key)
      }
      if (targets.includes(lesson.id) && !order.includes(lesson.id)) order.push(lesson.id)
      if (plan.kind === 'speaking') state = { ...state, skippedSpeaking: [...state.skippedSpeaking, lesson.id] }
      else if (plan.kind === 'pedagogy') state = finishPedagogy(state, course, lesson, plan.phase,
        answers(phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds)), now, plan.phase === 'listening' ? 'played' : undefined, now, plan.vocabularyCardIds)
      else state = finishLesson(state, course, lesson, answers(lessonTasks(state, lesson)), now)
    }
  }
  expect(order).toEqual(targets)
  expect(completedOn, `Studied ${studied.size} lessons in ${dayLimit} calendar days`).toBeGreaterThan(0)
  const available = course.unit.lessons.filter(({ objective }) =>
    target === 'C2' || ['A1', 'A2', 'B1', 'B2', 'B2+'].includes(objective.level))
  expect(studied).toEqual(new Set(available.map(({ id }) => id).filter((id) => !['ru.cyrillic', 'ru.intro', 'ru.sound-contrast'].includes(id))))
  for (const { id } of [...russianThirdWave.lessons, ...russianFourthWave.lessons]) {
    const lesson = lessonById.get(id)!
    expect(masteryFor(state, lesson).status, id).toBe('retained')
    const transfer = state.attempts.find((attempt) => attempt.lessonId === id && attempt.context === 'transfer')!
    const delayed = state.attempts.find((attempt) => attempt.lessonId === id && attempt.context === 'delayed')!
    expect(Date.parse(delayed.at) - Date.parse(transfer.at), id).toBeGreaterThanOrEqual(day)
    expect(delayed.exerciseId, id).not.toBe(transfer.exerciseId)
  }
  const preparationOrder = ['ru.cyrillic', 'ru.intro', ...studied]
  for (const { entry } of packedLessons.filter(({ language, entry }) =>
    language === 'ru' && available.some(({ id }) => id === entry.id))) {
    for (const previous of entry.prerequisite) {
      expect(preparationOrder.indexOf(previous), entry.id).toBeLessThan(preparationOrder.indexOf(entry.id))
    }
  }
  expect(masteryFor(state, course.unit.lessons.find(({ id }) => id === (target === 'C2' ? 'ru.recast' : 'ru.handover'))!).status).toBe('retained')
  expect(state.attempts.some(({ exerciseId }) => exerciseId === 'ru.weekend.writing')).toBe(true)
  expect(masteryFor(state, course.unit.lessons.find(({ id }) => id === 'ru.debate')!).status).toBe('retained')
  const firstAt = (id: string) => state.attempts.findIndex(({ lessonId, context }) => lessonId === id && context === 'lesson')
  expect(firstAt('ru.quantity')).toBeLessThan(firstAt('ru.opinion'))
  expect(firstAt('ru.opinion')).toBeLessThan(firstAt('ru.debate'))
  expect(parseBackup(exportBackup(state))).toEqual(state)
  expect(state.profile.estimate).toBe('A1')
  if (process.env.npm_lifecycle_event === 'curriculum:report') {
    console.log(JSON.stringify({ russianFromA1: target, completedOn, newLessons: studied.size, introducedCards: state.reviews.length, firstStudyMinutes, reviewMinutes }))
  }
})
