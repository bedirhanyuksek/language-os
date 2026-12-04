import { beforeYearOneRepairs } from '../content/curriculum/year-one-repair-practice'
import { beforeNaturalAlternatives } from '../content/curriculum/natural-alternatives'
import { strategyItems } from '../content/curriculum/strategy-wave'
import { qualityWaveIds } from '../content/curriculum/context-activities'
import { contextWaveExerciseIds } from '../content/curriculum/context-wave'
import { previousExperienceDraftExercises } from '../content/curriculum/experience-practice'
import { z } from 'zod'
import { previousCurriculumExercises } from '../content/curriculum/practice-history'
import type { Exercise, Lesson } from '../content/schema'
import { dateSchema, idSchema, openFollowupPhase } from './model'
import type { ExerciseTask } from './pedagogy'

export const vocabularyCardLimit = 178
const poolCardIds = z.array(idSchema).min(1).max(vocabularyCardLimit).refine((ids) => new Set(ids).size === ids.length)
export const studyDaySchema = z.iso.date()

export const phaseMinutes = { foundation: 3, transfer: 4, reading: 2, listening: 3, vocabulary: 5, delayed: 3, revision: 3 } as const

export const studyTaskSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('placement') }),
  z.strictObject({ kind: z.literal('diagnostic') }),
  z.strictObject({ kind: z.literal('assessment'), itemId: idSchema }),
  z.strictObject({ kind: z.literal('listening-practice'), sourceId: idSchema, lessonId: idSchema }),
  z.strictObject({ kind: z.literal('listening-pilot'), pilotId: idSchema }),
  z.strictObject({ kind: z.literal('writing-pilot'), pilotId: idSchema }),
  z.strictObject({ kind: z.literal('open-followup'), attemptId: idSchema, phase: openFollowupPhase }),
  z.strictObject({ kind: z.literal('writing-followup'), pilotId: idSchema, phase: z.enum(['revision', 'transfer']), anchor: idSchema }),
  z.strictObject({ kind: z.literal('lesson'), lessonId: idSchema }),
  z.strictObject({ kind: z.literal('pedagogy'), lessonId: idSchema, phase: z.enum(['foundation', 'transfer', 'reading', 'listening', 'vocabulary', 'delayed', 'revision']),
    vocabularyCardIds: z.array(idSchema).min(1).refine((ids) => new Set(ids).size === ids.length).optional(),
  }).refine((task) => !task.vocabularyCardIds || task.phase === 'vocabulary'),
  z.strictObject({ kind: z.literal('review'), cardId: idSchema }),
  z.strictObject({ kind: z.literal('vocabulary'), cardIds: poolCardIds }),
])

// Draft input can be empty or partially filled. The scored answer schema applies only on submit.
const draftAnswer = z.union([z.string().max(2000), z.array(z.string().max(300)).max(20)])
export const studyDraftSchema = z.strictObject({
  id: z.uuid(),
  reason: z.enum(['new_learning', 'guided_repair', 'new_assessment', 'due_review', 'prerequisite', 'writing_revision']),
  task: studyTaskSchema, contentVersion: z.union([z.literal(1), z.literal(2)]), contentRevision: idSchema,
  itemIds: z.array(idSchema).min(1), minutes: z.number().int().nonnegative(),
  budget: z.number().int().min(5).max(180), openedAt: dateSchema, updatedAt: dateSchema, revision: z.number().int().nonnegative(),
  extraDay: studyDaySchema.optional(),
  extraOrigin: z.literal('center').optional(),
  extraBudget: z.number().int().min(5).max(30).optional(),
  step: z.number().int().nonnegative(), plays: z.number().int().nonnegative(),
  answers: z.record(idSchema, draftAnswer), supports: z.record(idSchema, z.boolean()),
  elapsedSeconds: z.number().int().nonnegative(),
}).refine(({ itemIds, answers }) => new Set(itemIds).size === itemIds.length &&
  Object.keys(answers).every((id) => itemIds.includes(id)), { path: ['answers'], message: 'Taslak görevle eşleşmiyor.' })

export type StudyDraft = z.infer<typeof studyDraftSchema>
export type StudyTask = z.infer<typeof studyTaskSchema>
export type StudyDefinition = Pick<StudyDraft, 'task' | 'contentVersion' | 'itemIds' | 'minutes' | 'budget' | 'reason' |
  'contentRevision' | 'extraDay' | 'extraOrigin' | 'extraBudget'>
export type StudyPatch = Partial<Pick<StudyDraft, 'step' | 'plays' | 'answers' | 'supports' | 'elapsedSeconds'>>

export function studyContentRevision(content: unknown) {
  const serialized = JSON.stringify(content)
  let hash = 2166136261
  for (let index = 0; index < serialized.length; index++) {
    hash = Math.imul(hash ^ serialized.charCodeAt(index), 16777619)
  }
  return (hash >>> 0).toString(16)
}

export function resolveExerciseStudy(lesson: Lesson, tasks: ExerciseTask[], context: unknown[], savedRevision?: string) {
  const contentRevision = studyContentRevision([tasks, ...context])
  if (!savedRevision || savedRevision === contentRevision ||
    !tasks.some(({ exercise }) => (previousCurriculumExercises.has(exercise.id) || beforeYearOneRepairs.has(exercise.id)))) return { contentRevision }

  const beforeRepairs = tasks.map((task) => ({ ...task, exercise: beforeYearOneRepairs.get(task.exercise.id) ?? task.exercise }))
  const original = tasks.map((task) => ({ ...task, exercise: previousCurriculumExercises.get(task.exercise.id) ?? task.exercise }))
  const recent = tasks.map((task) => ({ ...task, exercise: previousExperienceDraftExercises.get(task.exercise.id) ?? task.exercise }))
  const beforeAlternativeExpansion = tasks.map((task) => ({
    ...task, exercise: beforeNaturalAlternatives(task.exercise) ?? task.exercise,
  }))
  const beforeStrategyWave = tasks.map((task, index) => strategyItems.has(task.exercise.id) ? original[index] : task)
  const beforeQualityWave = beforeStrategyWave.map((task, index) => qualityWaveIds.has(task.exercise.id) ? original[index] : task)
  const beforeWave = beforeQualityWave.map((task, index) => contextWaveExerciseIds.has(task.exercise.id) ? original[index] : task)
  const singleUpdates = tasks.flatMap((task, index) => original[index].exercise !== task.exercise
    ? [tasks.map((current, slot) => slot === index ? original[slot] : current)] : [])
  const previous = [beforeRepairs, original, recent, beforeAlternativeExpansion, beforeStrategyWave, beforeQualityWave, beforeWave, ...singleUpdates]
    .find((version) => studyContentRevision([version, ...context]) === savedRevision)
  if (!previous) return { contentRevision }

  // An unchanged question with a withdrawn answer key can validate completed attempts but must not be graded again.
  if (previous.some(({ exercise }, index) => {
    const current = tasks[index].exercise
    return exercise.kind === 'fill' && current.kind === 'fill' && exercise.prompt === current.prompt &&
      exercise.accepted.some((answer) => !current.accepted.includes(answer))
  })) return { contentRevision }

  // Restore the same exercises for display, submission and feedback. Keep other lesson content current.
  const exercises = new Map(previous.map(({ exercise }, index) => {
    const current = tasks[index].exercise
    const sameQuestionAndScoring = JSON.stringify({ ...exercise, explanation: current.explanation }) === JSON.stringify(current)
    const onlyExpandedAnswers = previousExperienceDraftExercises.has(exercise.id) && exercise.kind === 'fill' && current.kind === 'fill' &&
      exercise.prompt === current.prompt && exercise.accepted.every((answer) => current.accepted.includes(answer))
    const refreshedAlternatives = JSON.stringify(exercise) === JSON.stringify(beforeNaturalAlternatives(current))
    return [exercise.id, sameQuestionAndScoring || onlyExpandedAnswers || refreshedAlternatives ? current : exercise] as const
  }))
  const restore = (exercise: Exercise) => exercises.get(exercise.id) ?? exercise
  const pedagogy = lesson.pedagogy
  const previousLesson: Lesson = {
    ...lesson,
    concepts: lesson.concepts.map((concept) => ({ ...concept, variants: concept.variants.map(restore) })),
    pedagogy: pedagogy && { ...pedagogy, checks: pedagogy.checks.map((check) => ({
      ...check, transfer: check.transfer.map(restore), delayed: check.delayed.map(restore),
    })) },
  }
  return { contentRevision: savedRevision, previousLesson }
}

export function studyKey({ task, contentVersion, contentRevision, itemIds }: StudyDefinition) {
  const target = task.kind === 'lesson' ? task.lessonId :
    task.kind === 'pedagogy' ? `${task.lessonId}:${task.phase}` : task.kind === 'review' ? task.cardId :
      task.kind === 'assessment' ? task.itemId : task.kind === 'writing-followup' ? [task.pilotId, task.phase, task.anchor] :
        'pilotId' in task ? task.pilotId : task.kind === 'vocabulary' ? task.cardIds : ''
  return JSON.stringify([task.kind, target, contentVersion, contentRevision, itemIds])
}
