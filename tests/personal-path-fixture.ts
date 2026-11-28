import type { Course, Exercise } from '../src/content/schema'
import type { Answer } from '../src/domain/model'
import { finishPlacement } from '../src/domain/progress'
import { initialState } from '../src/domain/state'

export const at = '2026-11-13T10:00:00.000Z'
export const zone = 'Europe/Istanbul'
export const answer = (exercise: Exercise): Answer => exercise.kind === 'open' ? exercise.sample :
  exercise.kind === 'fill' || exercise.kind === 'short' ? exercise.accepted[0] : exercise.accepted
export const answers = (tasks: { exercise: Exercise }[]) => Object.fromEntries(tasks.map(({ exercise }) => [exercise.id, answer(exercise)]))

export function start(course: Course, minutes: number, overrides: Record<string, Answer> = {}) {
  return finishPlacement(initialState({
    id: 'acdc92e4-faae-4d28-8b32-d58e488ed68d', language: course.language,
    estimate: 'B1', target: 'C1', minutes, goals: ['professional'], days: [1, 2, 3, 4, 5],
  }), course, { ...answers(course.placement), ...overrides }, at)
}
