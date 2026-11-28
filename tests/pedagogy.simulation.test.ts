import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import type { Course, Lesson } from '../src/content/schema'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishLesson, finishPedagogy, finishPlacement, finishTypedReview, lessonTasks, masteryFor } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-11-13T10:00:00.000Z'

function start(course: Course, placementErrors: Record<string, string>) {
  return finishPlacement(initialState({
    id: '70cc9225-b0a1-41ef-8172-195d23e455c6', language: course.language, estimate: course.level,
    target: 'B2+', minutes: 180, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, { ...sampleAnswers(course.placement), ...placementErrors }, at)
}

test.each(Object.values(catalog))('keeps a five minute $language learner progressing over several weeks with no account', (course) => {
  const placementErrors = Object.fromEntries(course.placement.filter(({ exercise }) => exercise.skill === 'reading')
    .map(({ exercise }) => [exercise.id, 'Bilmiyorum']))
  let state = start(course, placementErrors)
  state = { ...state, profile: { ...state.profile, days: [1, 2, 3, 4, 5], minutes: 5, target: 'C1' } }
  const beginnerOnlyEnglish = new Set(['en.rebook', 'en.detour', 'en.symptoms', 'en.appointment', 'en.invite', 'en.host',
    'en.instructions', 'en.make-it-up', 'en.course-choice', 'en.everyday-past'])
  const route = course.unit.lessons.filter(({ id, objective }) => objective.level !== 'C2' &&
    (course.language !== 'en' || (objective.level !== 'A1' && !beginnerOnlyEnglish.has(id))))
  const lessonById = new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson]))
  const recallByCardId = new Map(course.unit.lessons.flatMap(({ pedagogy }) =>
    (pedagogy?.vocabulary ?? []).map(({ cardId, recall }) => [cardId, recall] as const)))
  const learningDays = new Set<string>()
  let routeEnd = false
  let pendingRetention: Lesson | undefined = route[0]
  const allRetained = () => {
    // One known unfinished lesson is enough to disprove completion after a review.
    // Scan the entire route again when that lesson is retained.
    if (pendingRetention && masteryFor(state, pendingRetention).status !== 'retained') return false
    pendingRetention = route.find((lesson) => masteryFor(state, lesson).status !== 'retained')
    return pendingRetention === undefined
  }
  for (let day = 0; day < route.length * 36 && !routeEnd; day++) {
    const now = new Date(Date.parse(at) + day * 86_400_000).toISOString()
    const activityStart = state.activity.length
    for (let block = 0; block < 10; block++) {
      const plan = dailyPlan(state, course, now, 'Europe/Istanbul')
      // Reviews can remain after the learning route is complete. Only those plans can
      // differ from the no-review plan, so avoid rechecking the full route on every block.
      if (plan.kind === 'complete') {
        routeEnd = allRetained()
        break
      }
      if (plan.kind === 'review' && allRetained() &&
          dailyPlan(state, course, now, 'Europe/Istanbul', false).kind === 'complete') {
        routeEnd = true
        break
      }
      if (plan.kind === 'out_of_scope' || plan.kind === 'budget' || plan.kind === 'rest' || plan.kind === 'review_wait') break
      learningDays.add(now)
      if (plan.kind === 'review') {
        for (const id of plan.cardIds) {
          const recall = recallByCardId.get(id)!
          state = finishTypedReview(state, course, id, String(sampleAnswers([{ exercise: recall }])[recall.id]), now)
        }
        continue
      }
      if (!('lessonId' in plan)) throw new Error('Expected a lesson-backed study plan')
      const lesson = lessonById.get(plan.lessonId)!
      if (plan.kind === 'speaking') state = { ...state, skippedSpeaking: [...state.skippedSpeaking, lesson.id] }
      else if (plan.kind === 'pedagogy') {
        const tasks = phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds)
        state = finishPedagogy(state, course, lesson, plan.phase, sampleAnswers(tasks), now,
          plan.phase === 'listening' ? 'played' : undefined, now, plan.vocabularyCardIds)
      }
      else state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), now)
    }
    expect(state.activity.slice(activityStart).filter(({ at }) => at === now)
      .reduce((total, { minutes }) => total + minutes, 0)).toBeLessThanOrEqual(5)
  }
  expect(routeEnd, routeEnd ? undefined : JSON.stringify({ learningDays: learningDays.size, statuses: course.unit.lessons.map((lesson) => [lesson.id, masteryFor(state, lesson).status]), tail: state.activity.slice(-5), phases: state.attempts.slice(-8).map(({ context, exerciseId }) => [context, exerciseId]) })).toBe(true)
  expect(learningDays.size).toBeGreaterThanOrEqual(40)
  expect(state.reviewHistory.length).toBeGreaterThan(0)
  expect(state.attempts.some(({ context }) => context === 'delayed')).toBe(true)
  expect(state.speakingAssessments).toHaveLength(0)
  expect(state.attempts.filter(({ context }) => context === 'revision')).toHaveLength(route.length)
})
