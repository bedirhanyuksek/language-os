import type { ExerciseAttempt } from './model'
import type { LearningState } from './state'

type AttemptIndex = {
  lessons: Map<string, ExerciseAttempt[]>
  concepts: Map<string, ExerciseAttempt[]>
}

// Learning-state transitions replace history arrays. Index each snapshot once,
// keeping the original attempt order and letting old snapshots be collected.
const attemptsByHistory = new WeakMap<LearningState['attempts'], AttemptIndex>()
const reviewsByHistory = new WeakMap<LearningState['reviewHistory'], Map<string, LearningState['reviewHistory'][number]>>()

function indexAttempts(history: LearningState['attempts']): AttemptIndex {
  const cached = attemptsByHistory.get(history)
  if (cached) return cached
  const index: AttemptIndex = { lessons: new Map(), concepts: new Map() }
  function append(map: AttemptIndex['lessons'], key: string, attempt: ExerciseAttempt) {
    const related = map.get(key)
    if (related) related.push(attempt)
    else map.set(key, [attempt])
  }
  for (const attempt of history) {
    if (attempt.lessonId) append(index.lessons, attempt.lessonId, attempt)
    append(index.concepts, attempt.conceptId, attempt)
  }
  attemptsByHistory.set(history, index)
  return index
}

export function lessonAttempts(state: LearningState, lessonId: string): readonly ExerciseAttempt[] {
  return indexAttempts(state.attempts).lessons.get(lessonId) ?? []
}

export function conceptAttempts(state: LearningState, conceptId: string): readonly ExerciseAttempt[] {
  return indexAttempts(state.attempts).concepts.get(conceptId) ?? []
}

export function latestWordReview(state: LearningState, cardId: string) {
  const history = state.reviewHistory
  let latest = reviewsByHistory.get(history)
  if (!latest) {
    latest = new Map(history.map((review) => [review.cardId, review]))
    reviewsByHistory.set(history, latest)
  }
  return latest.get(cardId)
}
