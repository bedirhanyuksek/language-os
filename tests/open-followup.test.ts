import { expect, it } from 'vitest'
import { catalog } from '../src/content/catalog'
import { beforeNaturalAlternatives } from '../src/content/curriculum/natural-alternatives'
import { vocabularyPool } from '../src/content/vocabulary'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { buildOpenReviewRequest, connectedOpenReview, finishOpenFollowup, followupSnapshot, nextOpenFollowup,
  openFollowupMaterial, openReviewFor, openReviewInput, openReviewStatus, saveOpenReview, type OpenFollowupTask } from '../src/domain/open-review'
import { phaseTasks } from '../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, finishPoolVocabulary, lessonTasks, masteryFor, poolVocabularyTasks } from '../src/domain/progress'
import { initialState, type LearningState } from '../src/domain/state'
import { resolveExerciseStudy, studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { completePrerequisites, sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-12-02T09:00:00.000Z'
const later = '2026-12-03T09:00:00.000Z'
const zone = 'Europe/Istanbul'
const id = 'd392b81d-b794-4cc2-81b4-2df3f1daf1b0'
const course = catalog.en
const lesson = course.unit.lessons.find(({ id }) => id === 'en.experience')!

function profile(language: 'en' | 'ru', estimate: 'A1' | 'B1' | 'B2') {
  const course = catalog[language]
  return finishPlacement(initialState({ id, language, estimate, target: estimate === 'A1' ? 'A2' : 'B2',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }), course, sampleAnswers(course.placement), at)
}

function original(language: 'en' | 'ru', lessonId: string, answer: string) {
  const course = catalog[language]
  const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
  const start = completePrerequisites(profile(language, lesson.objective.level as 'A1' | 'B1' | 'B2'), course, lesson, at)
  const guided = finishLesson(start, course, lesson, sampleAnswers(lessonTasks(start, lesson)), at)
  const prepared = teachWords(guided, course, lesson, at)
  return finishLesson(prepared, course, lesson, { [lesson.production.id]: answer }, at)
}

function draft(state: LearningState, phase: OpenFollowupTask['phase'], answer: string, number: number, now = at): StudyDraft {
  const attempt = state.attempts.at(-1)!
  const material = openFollowupMaterial(catalog[state.profile.language], attempt, phase, now)!
  return { id: `d392b81d-b794-4cc2-81b4-2df3f1daf1b${number}`,
    task: { kind: 'open-followup', attemptId: attempt.id, phase }, reason: 'writing_revision',
    contentVersion: 2, contentRevision: material.draftRevision, minutes: 0, budget: 30, itemIds: [material.itemId],
    step: 0, plays: 0, revision: 0, answers: { [material.itemId]: answer }, supports: { writingIndependent: true },
    elapsedSeconds: 0, openedAt: now, updatedAt: now }
}

function reportFor(request: ReturnType<typeof buildOpenReviewRequest>, snapshot: NonNullable<ReturnType<typeof openReviewFor>>) {
  return { ...openReviewInput(request, snapshot).output, corrections: [], revision: 'Örneğini yeni bir durumda anlat.' }
}

it('preserves the first answer, binds revision feedback to its own text and opens different and delayed prompts', () => {
  const initial = original('en', lesson.id, 'I have helped at a charity. I have helped there last April.')
  const attempt = initial.attempts.at(-1)!
  const base = openReviewFor(course, attempt)!
  const request = buildOpenReviewRequest(course, attempt, base)
  const feedback = { ...reportFor(request, base), corrections: [{ quote: 'I have helped there last April',
    correction: 'I helped there last April', explanation: 'Bitmiş tarih için geçmiş zaman kullan.' }] }
  const reviewed = saveOpenReview(initial, course, request, attempt.id, feedback, 'connected_chatgpt')
  expect(nextOpenFollowup(course, reviewed.attempts.at(-1)!, at)).toBe('revision')
  expect(saveOpenReview(reviewed, course, request, attempt.id, feedback, 'connected_chatgpt')).toBe(reviewed)
  expect(() => finishOpenFollowup(reviewed, course, draft(reviewed, 'revision', String(attempt.answer), 1), at)).toThrow(/aynen/)
  const revisionDraft = draft(reviewed, 'revision', 'I have helped at a charity. I helped there last April.', 1)
  const revised = finishOpenFollowup(reviewed, course, revisionDraft, at)
  expect(() => finishOpenFollowup(revised, course, revisionDraft, at)).toThrow(/tamamlandı/)
  const row = revised.attempts.at(-1)!
  const revision = row.openReview!.followups![0]
  expect(revision).toMatchObject({ phase: 'revision', assistance: 'assisted' })
  const snapshot = followupSnapshot(row.exerciseId, row.openReview!, 'revision')!
  const revisionRequest = buildOpenReviewRequest(course, row, snapshot, revision)
  expect(revisionRequest.reference).not.toBe(request.reference)
  expect(connectedOpenReview(course, revisionRequest).sentence).toBe(revision.answer)
  expect(() => saveOpenReview(revised, course, revisionRequest, row.id, feedback, 'user_imported')).toThrow(/eşleşmiyor/)
  const checked = saveOpenReview(revised, course, revisionRequest, row.id, reportFor(revisionRequest, snapshot), 'user_imported')
  expect(openReviewStatus(course, checked.attempts.at(-1)!, at)).toBe('Yeniden doğrulama açık')
  const transfer = openFollowupMaterial(course, checked.attempts.at(-1)!, 'transfer', at)!
  expect(transfer.prompt).toContain('film kulübüne')
  const learned = finishOpenFollowup(checked, course, draft(checked, 'transfer',
    'I have organised a film night. I organised it in May with a friend.', 2), at)
  expect(openFollowupMaterial(course, learned.attempts.at(-1)!, 'delayed', '2026-12-03T08:59:59.999Z')).toBeUndefined()
  expect(nextOpenFollowup(course, learned.attempts.at(-1)!, later)).toBe('delayed')
  const delayed = finishOpenFollowup(learned, course, draft(learned, 'delayed',
    'I have taught someone to skate. I taught my cousin in February.', 3, later), later)
  expect(delayed.attempts.at(-1)).toMatchObject({ answer: attempt.answer, evidence: { outcome: 'review_required' } })
  expect(delayed.attempts.at(-1)?.openReview?.followups?.map(({ phase }) => phase)).toEqual(['revision', 'transfer', 'delayed'])
  expect(masteryFor(delayed, lesson)).toEqual(masteryFor(initial, lesson))
  expect(delayed.activity).toEqual(initial.activity)
  expect(dailyProgram(delayed, course, at, zone).current).toEqual(dailyProgram(initial, course, at, zone).current)
  expect(parseBackup(exportBackup(delayed))).toEqual(delayed)
  const tampered = JSON.parse(exportBackup(delayed))
  tampered.state.attempts.at(-1).openReview.followups[1].revision = 'deadbeef'
  expect(() => parseBackup(JSON.stringify(tampered))).toThrow(/eşleşmiyor/)
})

it.each([
  ['en', 'en.media', 'The square was quiet, but the ticket count covers advance sales only.', 'The poster claims a record, but the ticket log only covers advance sales.'],
  ['ru', 'ru.home', 'Ключ на столе. Книга на полке. Сумка на стуле.', 'Сумка на стуле. Книга лежит на полке.'],
] as const)('keeps the %s contextual open task inconclusive and permits a direct fresh task when no correction is requested', (language, id, sentence, replacement) => {
  const course = catalog[language]
  const initial = original(language, id, sentence)
  const attempt = initial.attempts.at(-1)!
  const review = attempt.openReview!
  const request = buildOpenReviewRequest(course, attempt, review)
  if (id === 'en.media') expect(connectedOpenReview(course, request).sourceText).toContain('Volunteer account')
  const reviewed = saveOpenReview(initial, course, request, attempt.id, reportFor(request, review), 'user_imported')
  expect(nextOpenFollowup(course, reviewed.attempts.at(-1)!, at)).toBe('transfer')
  const drafted = draft(reviewed, 'transfer', replacement, 1)
  expect(drafted.itemIds[0]).toBe(`${attempt.exerciseId}.transfer`)
  expect(parseBackup(exportBackup({ ...reviewed, studyDrafts: [drafted] })).studyDrafts).toEqual([drafted])
  const submitted = finishOpenFollowup(reviewed, course, { ...drafted, supports: { writingAssisted: true } }, at)
  expect(submitted.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  expect(nextOpenFollowup(course, submitted.attempts.at(-1)!, later)).toBeUndefined()
})

it('keeps both advice and ambiguous messages open and gives the same self-revision path to Center vocabulary', () => {
  const state = profile('en', 'B1')
  const card = vocabularyPool(course).values().next().value!.card
  const tasks = poolVocabularyTasks(course, [card.id])
  for (const sentence of ['can you give some advice to me', 'is this assignment for the personal']) {
    const use = tasks.find(({ exercise }) => exercise.kind === 'open')!.exercise
    const result = finishPoolVocabulary(state, course, [card.id], { ...sampleAnswers(tasks), [use.id]: sentence }, at, zone, '2026-12-02',
      10, { opened: true })
    const attempt = result.attempts.at(-1)!
    expect(attempt.evidence.outcome).toBe('review_required')
    const snapshot = openReviewFor(course, attempt)!
    const request = buildOpenReviewRequest(course, attempt, snapshot)
    const input = connectedOpenReview(course, request)
    expect(input.sentence).toBe(sentence)
    expect(input.instructions.join(' ')).toContain('ask a focused clarification')
    expect(input.instructions.join(' ')).toContain('optional improvement, not a correction')
    const revised = finishOpenFollowup(result, course, draft(result, 'revision', 'Would you give me some advice about this assignment?', 1), at)
    expect(revised.activity).toEqual(result.activity)
    expect(revised.attempts.at(-1)?.lessonId).toBeUndefined()
    expect(parseBackup(exportBackup(revised))).toEqual(revised)
  }
})

it('accepts both family-profile variants today and restores the earlier draft and incorrect record', () => {
  const family = course.unit.lessons.find(({ id }) => id === 'en.family-profile')!
  const start = completePrerequisites(profile('en', 'A1'), course, family, at)
  const guided = finishLesson(start, course, family, sampleAnswers(lessonTasks(start, family)), at)
  const prepared = teachWords(guided, course, family, at)
  const state = finishLesson(prepared, course, family, sampleAnswers(lessonTasks(prepared, family)), at)
  const tasks = phaseTasks(state, family, 'transfer', at)
  const current = tasks[0].exercise
  for (const answer of ['His mother is coming', 'His mum is coming']) expect(assess(current, answer, 'en').outcome).toBe('correct')
  expect(assess(current, 'Her mum is coming', 'en').outcome).toBe('incorrect')
  expect(current.explanation).toContain('Ali')
  const previous = tasks.map((task) => ({ ...task, exercise: beforeNaturalAlternatives(task.exercise) ?? task.exercise }))
  const savedRevision = studyContentRevision([previous])
  expect(resolveExerciseStudy(family, tasks, [], savedRevision).contentRevision).toBe(savedRevision)
  const olderExercise = beforeNaturalAlternatives(current)!
  const oldLesson = { ...family, pedagogy: { ...family.pedagogy!, checks: family.pedagogy!.checks.map((check) => ({
    ...check, transfer: check.transfer.map((exercise) => exercise.id === current.id ? olderExercise : exercise),
  })) } }
  const earlier = finishPedagogy(state, course, oldLesson, 'transfer', { ...sampleAnswers(tasks), [current.id]: 'His mum is coming' }, at)
  expect(earlier.attempts.find(({ exerciseId }) => exerciseId === current.id)?.evidence.outcome).toBe('incorrect')
  expect(parseBackup(exportBackup(earlier))).toEqual(earlier)
})
