import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { vocabularyPool, vocabularyReviewExercise } from '../src/content/vocabulary'
import { independentCorrect, usedAnswerSupport } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, finishTypedReview, lessonTasks, poolVocabularyTasks } from '../src/domain/progress'
import { phaseTasks, receptionTask } from '../src/domain/pedagogy'
import { initialState } from '../src/domain/state'
import { studyContentRevision } from '../src/domain/study-session'
import { buildStudyCenter } from '../src/domain/study-center'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-12-04T08:00:00.000Z'
const end = '2026-12-04T08:31:00.000Z'
const due = '2026-12-05T08:31:00.000Z'
const zone = 'Europe/Istanbul'
const profiles = (['en', 'ru', 'es'] as const).flatMap((language) => [5, 15, 30].map((minutes) => ({ language, minutes })))

test.each(profiles)('$language $minutes-minute day resumes its draft and separates support, closure and review', async ({ language, minutes }) => {
  const course = catalog[language]
  const level = language === 'en' ? 'B1' : 'A1'
  const initial = initialState({
    id: '14200708-f018-435b-a0bf-7dd468e3dd7e', language, estimate: level, target: level,
    minutes, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  })
  const placed = finishPlacement(initial, course, language === 'es' ? null : sampleAnswers(course.placement), at)
  const pool = vocabularyPool(course)
  const beforeNew = [...pool.values()].filter(({ senseId }) => !senseId.includes('.pool-year-one-next-'))
  const state = { ...placed, reviews: beforeNew.map(({ card }) => ({
    cardId: card.id, step: 0, introducedAt: '2026-12-03T08:00:00.000Z', dueAt: '2026-12-06T08:00:00.000Z',
  })) }
  const { current: first } = dailyProgram(state, course, at, zone)
  if (first.kind !== 'lesson' && first.kind !== 'pedagogy') throw new Error('Expected a route lesson or skill task')
  expect(first.minutes).toBeLessThanOrEqual(minutes)
  const lesson = course.unit.lessons.find(({ id }) => id === first.lessonId)!
  const selected = first.kind === 'pedagogy' ? first.vocabularyCardIds : undefined
  const reception = first.kind === 'pedagogy' && (first.phase === 'reading' || first.phase === 'listening')
    ? receptionTask(state, lesson, first.phase)?.material : undefined
  const tasks = first.kind === 'pedagogy' ? phaseTasks(state, lesson, first.phase, at, selected) : lessonTasks(state, lesson)
  const commit = (current: typeof state) => first.kind === 'pedagogy' ?
    finishPedagogy(current, course, lesson, first.phase, answers, at, first.phase === 'listening' ? 'played' : undefined, at, selected) :
    finishLesson(current, course, lesson, answers, at)
  const answers = sampleAnswers(tasks)
  const repo = new IndexedLearningRepository(`package-4a-day-${language}-${minutes}`)
  try {
    await repo.create(state)
    const definition = {
      task: first.kind === 'pedagogy' ? { kind: 'pedagogy' as const, lessonId: lesson.id, phase: first.phase, vocabularyCardIds: selected } :
        { kind: 'lesson' as const, lessonId: lesson.id },
      reason: 'new_learning' as const,
      contentVersion: course.version,
      contentRevision: studyContentRevision(first.kind === 'pedagogy' ? [tasks, reception, lesson.teaching, first.phase === 'vocabulary' ? lesson.vocabulary : undefined] :
        [tasks, lesson.teaching, lesson.pedagogy?.rubric]),
      itemIds: tasks.map(({ exercise }) => exercise.id), budget: minutes, minutes: first.minutes,
    }
    const opened = await repo.openStudy(state.profile.id, definition, studyCursor(state), at)
    const midway = await repo.saveStudy(state.profile.id, opened.id, opened.revision, {
      answers: { [definition.itemIds[0]]: answers[definition.itemIds[0]] }, step: 1,
    }, at)
    const resumed = await repo.openStudy(state.profile.id, definition, studyCursor(midway), at)
    expect(resumed).toMatchObject({ id: opened.id, step: 1, answers: midway.studyDrafts![0].answers })
    const afterLesson = await repo.completeStudy(state.profile.id, opened.id, resumed.revision, 300,
      commit)
    expect(afterLesson.studyDrafts).toEqual([])
    await expect(repo.completeStudy(state.profile.id, opened.id, resumed.revision, 300,
      commit)).rejects.toThrow()
    const afterFirst = dailyProgram(afterLesson, course, at, zone)
    expect(afterFirst.finishedTasks).toBe(1)
    expect(afterFirst.targetReached).toBe(minutes === 5)
    if (minutes > 5) {
      expect('minutes' in afterFirst.current).toBe(true)
      expect(afterFirst.current).not.toEqual(first)
    }
    const wordPlan = buildStudyCenter(afterLesson, course, at, zone, 5).options.find(({ plan }) => plan.kind === 'vocabulary')?.plan
    if (wordPlan?.kind !== 'vocabulary') throw new Error('Expected a new word in the explicit study menu')
    const id = wordPlan.cardIds[0]
    expect(id).toContain('.pool-year-one-next-')
    const entry = pool.get(id)!
    const wordTasks = poolVocabularyTasks(course, [id], true)
    const wordAnswers = sampleAnswers(wordTasks)
    const word = await repo.openStudy(state.profile.id, {
      task: { kind: 'vocabulary', cardIds: [id] }, reason: 'new_learning', contentVersion: course.version,
      contentRevision: studyContentRevision([wordTasks, [entry.card]]), itemIds: wordTasks.map(({ exercise }) => exercise.id),
      budget: minutes, minutes: wordPlan.minutes, extraDay: '2026-12-04', extraOrigin: 'center',
    }, studyCursor(afterLesson), at)
    const hint = `wordHint:${entry.learning.recognize.id}`
    const draft = await repo.saveStudy(state.profile.id, word.id, word.revision, { answers: wordAnswers, supports: { [`opened:${hint}`]: true } }, at)
    const learned = await repo.completeStudy(state.profile.id, word.id, draft.studyDrafts![0].revision, 180, (current) =>
      finishPoolVocabulary(current, course, [id], wordAnswers, end, zone, '2026-12-04', 5, { focused: true, opened: true }))
    const [recognition, recall, production] = learned.attempts.slice(-3)
    expect(usedAnswerSupport(recognition)).toBe(true)
    expect(independentCorrect(recognition)).toBe(false)
    expect(independentCorrect(recall)).toBe(true)
    expect(production.evidence.outcome).toBe('review_required')
    expect(learned.reviews.find(({ cardId }) => cardId === id)?.dueAt).toBe(due)
    expect(() => finishTypedReview(learned, course, id, entry.card.term, '2026-12-05T08:30:59.999Z')).toThrow()
    const next = finishTypedReview(learned, course, id, entry.card.term, due)
    expect(next.reviewHistory.at(-1)).toMatchObject({ cardId: id, mode: 'typed', result: 'remembered' })
    expect(parseBackup(exportBackup(next))).toEqual(next)

    // Follow a second trajectory where the learner forgets the same word.
    expect(vocabularyReviewExercise(entry)?.prompt).not.toBe(entry.learning.recall.prompt)
    const missed = finishTypedReview(learned, course, id, '???', due)
    expect(missed.reviewHistory.at(-1)?.result).toBe('again')
    const retry = '2026-12-05T08:41:00.000Z'
    expect(missed.reviews.find((card) => card.cardId === id)?.dueAt).toBe(retry)
    const restored = parseBackup(exportBackup(missed))
    const repaired = finishTypedReview(restored, course, id, entry.card.term, retry)
    const confirmed = finishTypedReview(repaired, course, id, entry.card.term, '2026-12-06T08:41:00.000Z')
    const later = '2026-12-09T08:41:00.000Z'
    expect(confirmed.reviews.find((card) => card.cardId === id)?.dueAt).toBe(later)
    const retained = finishTypedReview(parseBackup(exportBackup(confirmed)), course, id, entry.card.term, later)
    expect(retained.reviewHistory.slice(-4).map((item) => item.result)).toEqual(['again', 'remembered', 'remembered', 'remembered'])
  } finally {
    await repo.delete()
  }
})
