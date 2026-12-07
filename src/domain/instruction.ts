import type { Lesson } from '../content/schema'
import { conceptAttempts, latestWordReview, lessonAttempts } from './learning-history'
import { assess, independentCorrect } from './assessment'
import type { LearningState } from './state'

// Instruction and practice are prerequisites for attempting a task, never claims of mastery.
export function wordPreparation(state: LearningState, lesson: Lesson) {
  return lesson.vocabulary.map((card) => {
    const learning = lesson.pedagogy?.vocabulary.find(({ cardId }) => cardId === card.id)
    const attempts = conceptAttempts(state, card.id).filter(({ context }) => context === 'vocabulary')
    const recalls = attempts.filter(({ exerciseId }) => exerciseId === learning?.recall.id)
    const use = attempts.find(({ exerciseId }) => exerciseId === learning?.use.id)
    const lastReview = latestWordReview(state, card.id)
    const known = lastReview?.mode === 'typed' && lastReview.result === 'remembered' && learning &&
      typeof lastReview.answer === 'string' && assess(learning.recall, lastReview.answer, state.profile.language).outcome === 'correct'
    return { card, introduced: attempts.length > 0, practiced: Boolean(use),
      recalled: recalls.some(independentCorrect) || known,
      prepared: !learning || Boolean(use || recalls.length) || known }
  })
}

export function wordsPrepared(state: LearningState, lesson: Lesson) {
  const vocabulary = lesson.pedagogy?.vocabulary
  if (!vocabulary) return true
  const used = new Set(lessonAttempts(state, lesson.id).filter(({ context }) => context === 'vocabulary')
    .map(({ exerciseId }) => exerciseId))
  const supplemental = new Set(lesson.vocabulary.filter((card) => card.supplemental).map(({ id }) => id))
  return vocabulary.every((entry) => {
    if (supplemental.has(entry.cardId) || used.has(entry.use.id) || used.has(entry.recall.id)) return true
    const review = latestWordReview(state, entry.cardId)
    return review?.mode === 'typed' && review.result === 'remembered' && typeof review.answer === 'string' &&
      assess(entry.recall, review.answer, state.profile.language).outcome === 'correct'
  })
}

export function productionRequirements(state: LearningState, lesson: Lesson) {
  const grammar = lesson.concepts.map((concept) => {
    const samples = state.attempts.filter(({ lessonId, conceptId, context }) => lessonId === lesson.id && conceptId === concept.id &&
      ['lesson', 'transfer', 'delayed'].includes(context))
    const latest = samples.at(-1)
    return { id: concept.id, label: concept.label, practiced: samples.length > 0,
      ready: latest?.evidence.outcome === 'correct',
      transferred: samples.some(({ context, evidence }) => context === 'transfer' && evidence.outcome === 'correct') }
  })
  return { grammar, vocabulary: wordPreparation(state, lesson), strategy: lesson.teaching?.bridge ?? lesson.pedagogy?.rubric.map(({ criterion }) => criterion).join(' · ') }
}
