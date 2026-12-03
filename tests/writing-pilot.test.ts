import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { listeningPilotFor } from '../src/content/assessment/listening-pilot'
import { writingPilotFor } from '../src/content/assessment/writing-pilot'
import { catalog } from '../src/content/catalog'
import { beginPlacementTrack, finishMiniPlacement, placementProfileEvidence } from '../src/domain/adaptive-placement'
import { dailyProgram } from '../src/domain/daily-program'
import { finishListeningPilot } from '../src/domain/listening-pilot'
import type { Language } from '../src/domain/model'
import { dailyPlan, finishLesson, finishPlacement, lessonTasks } from '../src/domain/progress'
import { skillProfile } from '../src/domain/skill-profile'
import { initialState } from '../src/domain/state'
import { resolveExerciseStudy, studyContentRevision, type StudyDefinition, type StudyDraft } from '../src/domain/study-session'
import { finishWritingPilot } from '../src/domain/writing-pilot'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-11-30T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const start = (language: Language) => initialState({
  id: '68abb815-0856-4dc5-95be-862517eba186', language, estimate: language === 'en' ? 'B1' : 'A1', target: 'B1',
  minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
})

function fixture(language: 'en' | 'ru') {
  const state = finishMiniPlacement(beginPlacementTrack(start(language), at), at)
  const pilot = writingPilotFor(language)!
  const definition: StudyDefinition = { task: { kind: 'writing-pilot', pilotId: pilot.id },
    reason: 'new_assessment', contentVersion: 2, contentRevision: studyContentRevision(pilot),
    itemIds: [pilot.exercise.id], budget: 15, minutes: 0 }
  const draft: StudyDraft = { ...definition, id: crypto.randomUUID(), openedAt: at, updatedAt: at, revision: 0,
    step: 0, plays: 0, answers: { [pilot.exercise.id]: pilot.exercise.sample }, supports: {}, elapsedSeconds: 0 }
  return { state, pilot, definition, draft }
}

test.each([
  ['en', 'B1', { writingIndependent: true }, 'independent'],
  ['ru', 'A1', { writingAssisted: true }, 'assisted'],
] as const)('%s %s saves explicit assistance and pending evidence without changing the measured bands or plan', (language, band, supports, assistance) => {
  const { state, pilot, draft } = fixture(language)
  expect(pilot).toMatchObject({ band, exercise: { kind: 'open', skill: 'writing' } })
  expect(pilot.rubric.length).toBeGreaterThanOrEqual(4)
  const before = skillProfile(state, catalog[language], at)
  const saved = finishWritingPilot(state, { ...draft, supports }, at)
  expect(saved.writingPilot).toEqual({
    pilotId: pilot.id, answer: pilot.exercise.sample, at, assistance,
    evidence: { skill: 'writing', outcome: 'review_required', confidence: 'low', observation: 'free_production', source: 'learner_text' },
  })
  expect(skillProfile(saved, catalog[language], at).filter(({ skill }) => skill !== 'writing'))
    .toEqual(before.filter(({ skill }) => skill !== 'writing'))
  expect(skillProfile(saved, catalog[language], at).find(({ skill }) => skill === 'writing')?.rows).toEqual([
    expect.objectContaining({ result: 'İnceleme bekliyor',
      help: assistance === 'assisted' ? 'Yardım alındığı beyan edildi' : 'Bağımsız yazma beyanı' }),
  ])
  expect(placementProfileEvidence(saved)).toEqual(placementProfileEvidence(state))
  expect(dailyPlan(saved, catalog[language], at, zone)).toEqual(dailyPlan(state, catalog[language], at, zone))
  expect(saved.attempts).toEqual(state.attempts)
  expect(parseBackup(exportBackup(saved))).toEqual(saved)
})

test('requires a nonempty response, matching task version and an explicit assistance declaration', () => {
  const { state, draft } = fixture('en')
  const declared = { ...draft, supports: { writingIndependent: true } }
  expect(() => finishWritingPilot(state, draft, at)).toThrow(/yardım/)
  expect(() => finishWritingPilot(state, { ...draft, supports: { writingIndependent: true, writingAssisted: true } }, at)).toThrow(/yardım/)
  expect(() => finishWritingPilot(state, { ...declared, answers: { [draft.itemIds[0]]: ' \n ' } }, at)).toThrow(/yanıtını tamamla/)
  expect(() => finishWritingPilot(state, { ...declared, contentRevision: 'old-prompt' }, at)).toThrow(/değişti/)
  expect(writingPilotFor('es')).toBeUndefined()
})

test('restores all v1–v5 backup versions without changing original pending responses', () => {
  const course = catalog.en
  const state = finishPlacement(start('en'), course, sampleAnswers(course.placement), at)
  for (const schemaVersion of [1, 2, 3, 4, 5]) {
    const oldState = schemaVersion === 1 ? { ...state, reviewHistory: undefined, skippedListening: undefined } : state
    const restored = parseBackup(JSON.stringify({ schemaVersion, state: oldState }))
    expect(restored).toEqual(state)
    expect(restored.attempts.some(({ evidence }) => evidence.outcome === 'review_required')).toBe(true)
    expect(restored.writingPilot).toBeUndefined()
  }
})

test('resumes an unsubmitted draft with its declaration and keeps existing listening evidence on atomic completion', async () => {
  const { state, draft, definition } = fixture('ru')
  const pilot = listeningPilotFor('ru')!
  const listeningAnswers = Object.fromEntries(pilot.questions.map(({ exercise }) => [exercise.id, exercise.accepted]))
  const withListening = finishListeningPilot(state, { ...draft, task: { kind: 'listening-pilot', pilotId: pilot.id },
    contentRevision: studyContentRevision(pilot), plays: 1 }, listeningAnswers, at)
  const repository = new IndexedLearningRepository(`writing-pilot-${crypto.randomUUID()}`)
  try {
    await repository.create(withListening)
    const lesson = catalog.ru.unit.lessons[0]
    const tasks = lessonTasks(withListening, lesson)
    const lessonDraft = await repository.openStudy(state.profile.id, {
      task: { kind: 'lesson', lessonId: lesson.id }, reason: 'new_learning', minutes: lesson.minutes, budget: 15,
      contentVersion: catalog.ru.version, contentRevision: resolveExerciseStudy(lesson, tasks, [lesson.teaching, lesson.pedagogy?.rubric]).contentRevision,
      itemIds: tasks.map(({ exercise }) => exercise.id),
    }, studyCursor(withListening), at)
    const opened = await repository.openStudy(state.profile.id, definition, studyCursor(withListening), at)
    const edited = await repository.saveStudy(state.profile.id, opened.id, opened.revision, {
      answers: { [draft.itemIds[0]]: 'Меня зовут' }, supports: { writingAssisted: true },
    }, at)
    const backedUp = parseBackup(exportBackup(edited))
    const resumed = await repository.openStudy(state.profile.id, definition, studyCursor(backedUp), at)
    expect(backedUp.writingPilot).toBeUndefined()
    expect(resumed).toEqual(backedUp.studyDrafts?.find(({ id }) => id === resumed.id))
    expect(resumed.answers[draft.itemIds[0]]).toBe('Меня зовут')
    expect(resumed.supports.writingAssisted).toBe(true)
    await repository.saveStudy(state.profile.id, resumed.id, resumed.revision, { answers: draft.answers }, at)
    const submit = () => repository.completeStudy(state.profile.id, resumed.id, resumed.revision + 1, 0,
      (current, stored) => finishWritingPilot(current, stored, at))
    const completed = await submit()
    expect(completed.listeningPilot).toEqual(withListening.listeningPilot)
    expect(completed.studyDrafts).toEqual([lessonDraft])
    expect(completed.writingPilot).toMatchObject({ assistance: 'assisted', evidence: { outcome: 'review_required' } })
    expect(parseBackup(exportBackup(completed))).toEqual(completed)
    await expect(submit()).rejects.toThrow(/tamamlanmış/)
  } finally {
    await repository.delete()
  }
})

test('rejects a backup that fabricates a pilot score', () => {
  const { state, draft } = fixture('en')
  const pending = finishWritingPilot(state, { ...draft, supports: { writingIndependent: true } }, at)
  const corrupt = JSON.parse(exportBackup(pending))
  corrupt.state.writingPilot.evidence.outcome = 'correct'
  expect(() => parseBackup(JSON.stringify(corrupt))).toThrow()
})

test.each([5, 15])('a daily writing submission counts once toward %i minutes with pending skill evidence', (minutes) => {
  const course = catalog.en
  const startAt = '2026-11-29T12:00:00.000Z'
  const lesson = course.unit.lessons.find(({ id }) => id === 'en.identity')!
  const initial = start('en')
  const state = finishMiniPlacement(beginPlacementTrack({ ...initial, profile: { ...initial.profile, estimate: 'A1', target: 'A1' } }, startAt), startAt)
  const guided = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), startAt)
  const prepared = teachWords(guided, course, lesson, startAt)
  const ready = { ...prepared, profile: { ...prepared.profile, minutes },
    reviews: prepared.reviews.map((card) => ({ ...card, dueAt: '2026-12-01T10:00:00.000Z' })), activity: [...prepared.activity,
    { id: 'prior-daily-activity', kind: 'lesson' as const, itemId: lesson.id, minutes: 2, at }] }
  expect(dailyProgram(ready, course, at, zone).current).toMatchObject({ kind: 'practice', lessonId: lesson.id, minutes: 3 })
  const tasks = lessonTasks(ready, lesson)
  expect(tasks.map(({ exercise }) => exercise.id)).toEqual([lesson.production.id])
  const answer = sampleAnswers(tasks)
  const submitted = finishLesson(ready, course, lesson, answer, at)
  expect(submitted.activity).toHaveLength(ready.activity.length + 1)
  expect(submitted.attempts.at(-1)?.evidence).toMatchObject({ skill: 'writing', outcome: 'review_required' })
  expect(() => finishLesson(submitted, course, lesson, answer, at)).toThrow(/değişti/)
  const restored = parseBackup(exportBackup(submitted))
  expect(restored.attempts).toEqual(submitted.attempts)
  const program = dailyProgram(restored, course, at, zone)
  expect(program.progress.targetUsed).toBe(5)
  if (minutes === 5) expect(program).toMatchObject({ planComplete: false, targetReached: false })
  else expect(program.current).toMatchObject({ kind: 'pedagogy', phase: 'transfer', lessonId: lesson.id })
})
