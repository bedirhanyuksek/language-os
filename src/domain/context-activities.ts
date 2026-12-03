import { activityLabels, contextActivityOf } from '../content/exercise-schema'
import type { Exercise } from '../content/schema'
import type { ExerciseAttempt } from './model'

export function freshExercise(variants: Exercise[], attempts: ExerciseAttempt[]) {
  const tried = new Set(attempts.map(({ exerciseId }) => exerciseId))
  const fresh = variants.filter(({ id }) => !tried.has(id))
  const previous = variants.find(({ id }) => id === attempts.at(-1)?.exerciseId)
  const family = previous && contextActivityOf(previous)?.family
  // Alternatives in this list measure the same concept in the same phase.
  return (family && fresh.find((item) => {
    const activity = contextActivityOf(item)
    return activity && activity.family !== family
  })) || fresh[0]
}

export function activityReason(exercises: Exercise[]) {
  const labels = [...new Set(exercises.flatMap((exercise) => {
    const activity = contextActivityOf(exercise)
    return activity ? [activityLabels[activity.family]] : []
  }))]
  return labels.length ? labels.join(' · ') : undefined
}
