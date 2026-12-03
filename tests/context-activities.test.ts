import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { catalog } from '../src/content/catalog'
import { contextActivityOf, exerciseSchema } from '../src/content/exercise-schema'
import { previousCurriculumExercises } from '../src/content/curriculum/practice-history'
import { vocabularyPool } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, finishTypedReview,
  lessonTasks, masteryFor, poolVocabularyTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { buildStudyCenter } from '../src/domain/study-center'
import { resolveExerciseStudy, studyContentRevision, type StudyDefinition } from '../src/domain/study-session'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { completePrerequisites, sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-12-01T10:00:00.000Z'
const early = '2026-12-02T09:59:59.999Z'
const tomorrow = '2026-12-02T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const id = '443a235a-b11c-4615-95f3-a49ef43394f5'

function candidate(language: 'en' | 'ru', lessonId: string) {
  const course = catalog[language]
  const lesson = course.unit.lessons.find((item) => item.id === lessonId)!
  const state = finishPlacement(initialState({ id, language, estimate: language === 'en' ? 'B1' : 'A1',
    target: lesson.objective.level, minutes: 180, days: [0, 1, 2, 3, 4, 5, 6], goals: ['general'] }),
  course, sampleAnswers(course.placement), at)
  return { course, lesson, base: completePrerequisites(state, course, lesson, at) }
}

const families = (tasks: ReturnType<typeof lessonTasks>) => tasks.map(({ exercise }) => contextActivityOf(exercise)?.family ?? exercise.kind)

describe('published contextual activities', () => {
  it.each([
    ['en', 'en.story', ['repair', 'compare'], ['compare', 'repair'], ['repair', 'compare']],
    ['en', 'en.media', ['repair', 'synthesis'], ['compare', 'synthesis'], ['repair', 'synthesis']],
    ['ru', 'ru.home', ['repair', 'compare'], ['compare', 'repair'], ['repair', 'compare']],
  ] as const)('runs %s %s through the shared daily and Center plan', (language, lessonId, guidedKinds, transferKinds, delayedKinds) => {
    const { course, lesson, base } = candidate(language, lessonId)
    const guided = lessonTasks(base, lesson)
    expect(families(guided)).toEqual(guidedKinds)
    expect(dailyPlan(base, course, at, zone, false, { lessonId, minutes: 4 })).toMatchObject({ kind: 'budget' })
    expect(dailyPlan(base, course, at, zone, false, { lessonId, minutes: 15 })).toMatchObject({ kind: 'lesson', lessonId,
      reason: expect.stringContaining('Mesajı düzelt') })
    const center = buildStudyCenter(base, course, at, zone, 15).topics.find(({ id }) => id === lessonId)
    expect(center?.options[0]).toMatchObject({ plan: { kind: 'lesson', lessonId }, reason: expect.stringContaining('Mesajı düzelt') })

    const firstPass = finishLesson(base, course, lesson, sampleAnswers(guided), at)
    expect(masteryFor(firstPass, lesson).status).toBe('developing')
    const prepared = teachWords(firstPass, course, lesson, at)
    const production = lessonTasks(prepared, lesson)
    expect(families(production)).toEqual(['open'])
    const submitted = finishLesson(prepared, course, lesson, sampleAnswers(production), at)
    expect(submitted.attempts.at(-1)?.evidence.outcome).toBe('review_required')
    const transfer = phaseTasks(submitted, lesson, 'transfer', at)
    expect(families(transfer)).toEqual(transferKinds)
    const transferred = finishPedagogy(submitted, course, lesson, 'transfer', sampleAnswers(transfer), at)
    expect(masteryFor(transferred, lesson).status).toBe('ready')
    expect(phaseTasks(transferred, lesson, 'delayed', early)).toEqual([])
    const delayed = phaseTasks(transferred, lesson, 'delayed', tomorrow)
    expect(families(delayed)).toEqual(delayedKinds)
    expect(dailyPlan(transferred, course, tomorrow, zone, false, { lessonId, minutes: 15 }))
      .toMatchObject({ kind: 'pedagogy', phase: 'delayed', lessonId })
    expect(delayed.every(({ exercise }) => transfer.every((task) => task.exercise.prompt !== exercise.prompt))).toBe(true)
    const retained = finishPedagogy(transferred, course, lesson, 'delayed', sampleAnswers(delayed), tomorrow)
    expect(masteryFor(retained, lesson).status).toBe('retained')
    expect(parseBackup(exportBackup(retained))).toEqual(retained)
    if (process.env.LANGUAGE_OS_ACTIVITY_TRACE === '1') {
      console.info(`${lessonId}: ${[guided, production, transfer, delayed].map((tasks) => families(tasks).join('+')).join(' → ')}`)
    }
  })

  it('requires both independent source facts and the supported decision for synthesis', () => {
    const { lesson } = candidate('en', 'en.media')
    const exercise = lesson.pedagogy!.checks[1].transfer[0]
    const activity = contextActivityOf(exercise)
    expect(activity?.family).toBe('synthesis')
    expect(activity?.sources).toHaveLength(2)
    for (const answer of ['at the desk, £18', ' At the ticket desk, 18 pounds! ']) {
      expect(assess(exercise, answer, 'en').outcome).toBe('correct')
    }
    for (const answer of ['at the desk', 'only online, £18', 'at the desk, £25', '£18, at the desk']) {
      expect(assess(exercise, answer, 'en').outcome).toBe('incorrect')
    }
    expect(exercise.explanation).toContain('£18')
    expect(exerciseSchema.safeParse({ ...exercise, accepted: ['at the desk'] }).success).toBe(false)

    const { lesson: story } = candidate('en', 'en.story')
    const repair = story.pedagogy!.checks[1].transfer[0]
    expect(assess(repair, 'It turned out my neighbor was a member.', 'en').outcome).toBe('correct')
    expect(assess(repair, 'It turned that my neighbour was a member.', 'en').outcome).toBe('incorrect')
    const { lesson: home } = candidate('ru', 'ru.home')
    const contrast = home.pedagogy!.checks[0].transfer[0]
    expect(assess(contrast, 'Пальто в шкафу.', 'ru').outcome).toBe('correct')
    expect(assess(contrast, 'Пальто на стуле.', 'ru').outcome).toBe('incorrect')
  })

  it('records hint support only for the field where it was opened and requires a fresh transfer', async () => {
    const { course, lesson, base } = candidate('en', 'en.story')
    const guidedTasks = lessonTasks(base, lesson)
    const wrong = { ...sampleAnswers(guidedTasks), [guidedTasks[0].exercise.id]: 'I thought the other singers will know everyone' }
    const missed = finishLesson(base, course, lesson, wrong, at)
    const repair = lessonTasks(missed, lesson)
    expect(repair.map(({ exercise }) => exercise.id)).toEqual(['en.story.form.1.guided.2'])
    const guided = finishLesson(missed, course, lesson, sampleAnswers(repair), at)
    const prepared = teachWords(guided, course, lesson, at)
    const submitted = finishLesson(prepared, course, lesson, sampleAnswers(lessonTasks(prepared, lesson)), at)
    const tasks = phaseTasks(submitted, lesson, 'transfer', at)
    const repository = new IndexedLearningRepository('context-activity-hint')
    try {
      await repository.create(submitted)
      const definition: StudyDefinition = { task: { kind: 'pedagogy', phase: 'transfer', lessonId: lesson.id },
        itemIds: tasks.map(({ exercise }) => exercise.id), contentVersion: course.version,
        contentRevision: studyContentRevision([tasks]), reason: 'new_assessment', minutes: 4, budget: 30 }
      const draft = await repository.openStudy(id, definition, studyCursor(submitted), at)
      await repository.saveStudy(id, draft.id, draft.revision, { supports: {
        [`opened:activityHint:${tasks[0].exercise.id}`]: true,
      } }, at)
      const supported = await repository.completeStudy(id, draft.id, draft.revision + 1, 55, (current) =>
        finishPedagogy(current, course, lesson, 'transfer', sampleAnswers(tasks), at))
      expect(supported.attempts.slice(-2).map(({ study }) => study?.supports)).toEqual([
        [`activityHint:${tasks[0].exercise.id}`], [],
      ])
      expect(masteryFor(supported, lesson).status).toBe('developing')
      expect(phaseTasks(supported, lesson, 'delayed', tomorrow).map(({ conceptId }) => conceptId)).toEqual([tasks[1].conceptId])
      const retry = phaseTasks(supported, lesson, 'transfer', at)
      expect(families(retry)).toEqual(['repair'])
      expect(retry[0].exercise.id).not.toBe(tasks[0].exercise.id)
      const independent = finishPedagogy(supported, course, lesson, 'transfer', sampleAnswers(retry), at)
      expect(masteryFor(independent, lesson).status).toBe('ready')
      if (process.env.LANGUAGE_OS_ACTIVITY_TRACE === '1') {
        console.info('en.story · destekli karşılaştırma → yeni bağlamda yardımsız düzeltme')
      }
    } finally { await repository.delete() }
  })

  it('restores old fill-in answers and drafts under their original questions', () => {
    const { course, lesson, base } = candidate('ru', 'ru.home')
    const current = lessonTasks(base, lesson)
    const oldTasks = current.map((task) => ({ ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! }))
    const context = [lesson.teaching, lesson.pedagogy?.rubric]
    const oldRevision = studyContentRevision([oldTasks, ...context])
    const resolved = resolveExerciseStudy(lesson, current, context, oldRevision)
    expect(resolved.contentRevision).toBe(oldRevision)
    expect(lessonTasks(base, resolved.previousLesson!)).toEqual(oldTasks)
    const oldAnswers = sampleAnswers(oldTasks)
    const draft = { id: '40564048-295f-4562-94fc-fb7268935e67', task: { kind: 'lesson' as const, lessonId: lesson.id },
      contentVersion: course.version, contentRevision: oldRevision, itemIds: oldTasks.map(({ exercise }) => exercise.id),
      answers: oldAnswers, supports: {}, step: 2, plays: 0, elapsedSeconds: 35, minutes: 5, budget: 30,
      reason: 'new_learning' as const, openedAt: at, updatedAt: at, revision: 1 }
    const restored = parseBackup(exportBackup({ ...base, studyDrafts: [draft] }))
    expect(restored.studyDrafts).toEqual([draft])
    const completed = finishLesson(restored, course, resolved.previousLesson!, oldAnswers, at)
    expect(completed.attempts.slice(-2).every(({ evidence }) => evidence.outcome === 'correct')).toBe(true)
    expect(parseBackup(exportBackup(completed))).toEqual(completed)
  })
})

it('offers contextual word production only after spaced independent practice and keeps it unscored', () => {
  const { course, base } = candidate('en', 'en.story')
  const cards = [...vocabularyPool(course).values()].slice(0, 5)
  const known = cards.slice(0, 2).map(({ card }) => card.id)
  let state = finishPoolVocabulary(base, course, known, sampleAnswers(poolVocabularyTasks(course, known)), at, zone,
    undefined, undefined, { opened: true })
  for (const { card, learning } of cards.slice(0, 2)) {
    state = finishTypedReview(state, course, card.id, String(sampleAnswers([{ exercise: learning.recall }])[learning.recall.id]), tomorrow)
  }
  const fresh = cards.slice(2).map(({ card }) => card.id)
  const baseline = poolVocabularyTasks(course, fresh, true)
  expect(families(baseline)).toEqual(['single', 'fill', 'single', 'fill'])
  const earlyTasks = poolVocabularyTasks(course, fresh, true, { state, at: early })
  expect(earlyTasks).toEqual(baseline)
  const adapted = poolVocabularyTasks(course, fresh, true, { state, at: tomorrow })
  expect(families(adapted)).toEqual(['single', 'fill', 'single', 'open'])
  const saved = finishPoolVocabulary(state, course, fresh, sampleAnswers(adapted), tomorrow, zone,
    undefined, undefined, { focused: true, opened: true, adaptiveAt: tomorrow })
  expect(saved.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  expect(saved.attempts.at(-1)?.openReview).toBeDefined()
  expect(saved.reviews.filter(({ cardId }) => fresh.includes(cardId)).every(({ dueAt }) => dueAt === '2026-12-03T10:00:00.000Z')).toBe(true)
})
