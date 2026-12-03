import { describe, expect, it } from 'vitest'
import { speakingTasks } from '../src/content/assessment/speaking-practice'
import { catalog } from '../src/content/catalog'
import { dailyProgram } from '../src/domain/daily-program'
import { beginSpeaking, finishLesson, finishPlacement, importReport, lessonTasks, markSpeakingSession, masteryFor, studyRouteAccess } from '../src/domain/progress'
import { dailySpeakingPlan, speakingOptions } from '../src/domain/speaking-plan'
import { buildSpeakingPrompt, checkedSpeakingTargets, parseSpeakingReport, pendingSpeakingCorrections, speakingFocus,
  speakingSuccesses, type SpeakingObservation, type SpeakingReport, type SpeakingSession } from '../src/domain/speaking'
import { initialState } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-12-01T09:00:00.000Z'
const later = '2026-12-02T10:00:00.000Z'
const earlier = '2026-11-30T09:00:00.000Z'
const zone = 'Europe/Istanbul'
const uuid = (index: number) => `a9b63c04-a064-4a29-82f7-833a5a60d21${index}`
const placed = (language: 'en' | 'ru', estimate: 'A1' | 'B1' | 'B2', minutes = 30) => {
  const course = catalog[language]
  return finishPlacement(initialState({ id: uuid(0), language, estimate, target: language === 'en' ? 'C1' : 'A2', minutes,
    goals: ['general'], prioritySkills: ['speaking'], days: [0, 1, 2, 3, 4, 5, 6] }), course, sampleAnswers(course.placement), earlier)
}
const proposal = (session: SpeakingSession, observations: SpeakingObservation[]): Extract<SpeakingReport, { schemaVersion: 2 }> => ({
  schemaVersion: 2, sessionId: session.id, lessonId: session.lessonId, taskId: session.taskId, language: session.language,
  completionStatus: 'completed', confidence: 'low', transcriptAvailability: 'partial', observations,
})

describe('published speaking tasks and route', () => {
  it('rotates a five-minute priority learner from yesterday’s written work to a brief B2 conversation', () => {
    const course = catalog.en
    const state = placed('en', 'B2', 5)
    const lesson = studyRouteAccess(state, course).unlocked.find((lesson) => lessonTasks(state, lesson).length > 0)!
    const studied = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), earlier)
    expect(dailyProgram(studied, course, at, zone).current)
      .toMatchObject({ kind: 'speaking', taskId: 'en.uncertainty.voice.lost.v1', minutes: 5 })
  })

  it.each([
    ['en', 'B1', 'conversation', 'en.experience.voice.club.v1'],
    ['en', 'B2', 'problem_solving', 'en.negotiate.voice.library.v1'],
    ['ru', 'A1', 'conversation', 'ru.intro.voice.neighbour.v1'],
  ] as const)('selects %s %s work with a level-specific role, interaction, and rubric', (language, band, family, id) => {
    const course = catalog[language]
    const state = placed(language, band)
    const options = speakingOptions(state, course, 10)
    expect(options[0].entry).toMatchObject({ id, family, context: 'social' })
    expect(options.every(({ lesson }) => lesson.objective.level === band)).toBe(true)
    expect(speakingOptions(state, course, 10, 'professional').every(({ entry }) => entry.context === 'professional')).toBe(true)
    const { entry, lesson } = options[0]
    const opened = beginSpeaking(state, lesson, at, uuid(1), undefined, undefined, entry.id)
    const prompt = buildSpeakingPrompt(opened.speakingSessions[0], lesson, speakingFocus(opened, lesson))
    for (const value of [entry.id, entry.scene, entry.role, entry.turns[0], entry.independent, entry.rubric[0]]) expect(prompt).toContain(value)
    expect(prompt).toContain('Do not give me a script to read')
    expect(prompt).toContain('Do not infer pronunciation')
    expect(opened.speakingAssessments).toEqual([])
    const repeatedClick = beginSpeaking(opened, lesson, at, uuid(2), undefined, undefined, entry.id)
    expect(repeatedClick).toEqual(opened)
  })

  it('keeps B2-profile speaking offers at or below a B1 learning target', () => {
    const state = placed('en', 'B2')
    const options = speakingOptions({ ...state, profile: { ...state.profile, target: 'B1' } }, catalog.en, 10)
    expect(options.length).toBeGreaterThan(0)
    expect(options.every(({ lesson }) => lesson.objective.level === 'B1')).toBe(true)
  })

  it('covers eight interaction families with distinct published scenario IDs', () => {
    const tasks = [catalog.en, catalog.ru].flatMap(speakingTasks)
    expect(tasks).toHaveLength(20)
    expect(new Set(tasks.map(({ entry }) => entry.family)).size).toBe(8)
    expect(new Set(tasks.map(({ entry }) => entry.id)).size).toBe(20)
    expect(new Set(tasks.map(({ entry }) => entry.scene)).size).toBe(20)
  })

  it('offers speaking to a priority learner, permits silent work, and offers speaking again tomorrow', () => {
    const initial = placed('en', 'B1')
    const course = catalog.en
    const first = dailyProgram(initial, course, at, zone)
    expect(first.alternatives.some(({ kind }) => kind === 'speaking')).toBe(true)
    const lesson = course.unit.lessons.find(({ id }) => id === 'en.experience')!
    const state = finishLesson(initial, course, lesson, sampleAnswers(lessonTasks(initial, lesson)), at)
    expect(dailyProgram(state, course, at, zone).current).toMatchObject({ kind: 'speaking', taskId: 'en.experience.voice.club.v1' })
    expect(dailySpeakingPlan(state, course, at, '2026-12-01', zone, 4)).toBeUndefined()
    const quiet = { ...state, dayChoices: { day: '2026-12-01', deferred: ['speaking' as const, 'listening' as const] } }
    expect(dailyProgram(quiet, course, at, zone).current).toMatchObject({ kind: 'pedagogy', phase: 'vocabulary' })
    expect(quiet.activity).toEqual(state.activity)
    expect(quiet.speakingAssessments).toEqual([])
    expect(dailySpeakingPlan(quiet, course, later, '2026-12-02', zone, 30)).toMatchObject({ kind: 'speaking' })
  })
})

it('keeps self-reported speech separate, validates the task and saves a later report without double progress', () => {
  const course = catalog.en
  const state = placed('en', 'B1')
  const { lesson, entry } = speakingOptions(state, course, 10)[0]
  const open = beginSpeaking(state, lesson, at, uuid(1), '2026-12-01', 'center', entry.id)
  const session = open.speakingSessions[0]
  const started = markSpeakingSession(open, session.id, 'started', at)
  expect(started.activity).toEqual(state.activity)
  const submitted = markSpeakingSession(started, session.id, 'reported', at)
  expect(submitted.activity.at(-1)).toMatchObject({ kind: 'speaking', itemId: session.id, extraOrigin: 'center', minutes: entry.minutes })
  expect(submitted.speakingAssessments).toEqual([])
  expect(masteryFor(submitted, lesson).status).toBe('not_assessed')
  const correct = proposal(session, [{
    id: '1', kind: 'independent_correct', target: { kind: 'objective', id: lesson.objective.id },
    quote: 'I went hiking last April. Have you ever walked that route?',
  }])
  expect(() => parseSpeakingReport(JSON.stringify({ ...correct, taskId: 'unrelated' }), session, lesson)).toThrow(/eşleşmiyor/)
  expect(() => parseSpeakingReport(JSON.stringify({ ...correct, transcriptAvailability: 'unavailable' }), session, lesson)).toThrow(/tutarsız/)
  const accepted = parseSpeakingReport(JSON.stringify(correct), session, lesson)
  const saved = importReport(submitted, lesson, accepted, later)
  expect(masteryFor(saved, lesson).status).toBe('not_assessed')
  expect(saved.activity).toEqual(submitted.activity)
  expect(saved.attempts).toEqual(state.attempts)
  expect(() => importReport(saved, lesson, accepted, later)).toThrow(/daha önce/)
  expect(parseBackup(exportBackup(submitted))).toEqual(submitted)
  expect(parseBackup(exportBackup(saved))).toEqual(saved)
})

it('saves incomplete feedback without time credit or independent success', () => {
  const state = placed('ru', 'A1')
  const { lesson, entry } = speakingOptions(state, catalog.ru, 10)[0]
  const opened = beginSpeaking(state, lesson, at, uuid(1), undefined, undefined, entry.id)
  const session = opened.speakingSessions[0]
  const report = { ...proposal(session, [{ id: '1', kind: 'insufficient_evidence' as const,
    target: { kind: 'objective' as const, id: lesson.objective.id }, reason: 'Konuşma kaydı okunamadı.' }]),
    transcriptAvailability: 'unavailable' as const, completionStatus: 'partial' as const }
  const stored = importReport(opened, lesson, report, at)
  expect(stored.activity).toEqual(opened.activity)
  expect(stored.speakingSessions[0].reportedAt).toBeUndefined()
  expect(speakingSuccesses(stored.speakingAssessments[0].report)).toEqual([])
  expect(masteryFor(stored, lesson).observations).toEqual({})
  expect(parseBackup(exportBackup(stored))).toEqual(stored)
})

it('uses mapped errors to pick a different task and recognizes a new independent quote in a later session', () => {
  const course = catalog.en
  const state = placed('en', 'B1')
  const { lesson, entry } = speakingOptions(state, course, 10)[0]
  const first = beginSpeaking(state, lesson, at, uuid(1), undefined, undefined, entry.id)
  const target = { kind: 'concept' as const, id: lesson.concepts[0].id }
  const recorded = importReport(first, lesson, proposal(first.speakingSessions[0], [
    { id: 'e', kind: 'error_observed', target, quote: 'I have joined last May', description: 'Bitmiş zaman',
      correction: 'I joined last May', explanation: 'Bitmiş zamana geçmiş zaman gerekir.' },
    { id: 'r', kind: 'repeated_after_correction', target, quote: 'I joined last May', followsErrorId: 'e' },
  ]), at)
  const next = dailySpeakingPlan(recorded, course, later, '2026-12-02', zone, 30)!
  expect(next.taskId).toBe('en.experience.voice.volunteer.v1')
  expect(next.reason).toContain('Bitmiş zaman')
  const second = beginSpeaking(recorded, lesson, later, uuid(2), undefined, undefined, next.taskId)
  const newSession = second.speakingSessions.at(-1)!
  const replay = importReport(second, lesson, proposal(newSession, [{
    id: 'i', kind: 'independent_correct', target, quote: 'I joined last May',
  }]), later)
  expect(checkedSpeakingTargets(replay, replay.speakingAssessments[1])).toEqual([])
  const saved = importReport(second, lesson, proposal(newSession, [{
    id: 'i', kind: 'independent_correct', target, quote: 'I sorted donated books last Saturday.',
  }]), later)
  expect(checkedSpeakingTargets(saved, saved.speakingAssessments[1])).toEqual([target.id])
  expect(pendingSpeakingCorrections(saved, lesson, false)).toEqual([])
  expect(saved.speakingSessions).toHaveLength(2)
  expect(parseBackup(exportBackup(saved))).toEqual(saved)
})


it('stores an initial teacher cue as assisted, without promoting it to independent speech', () => {
  const state = placed('ru', 'A1')
  const { lesson, entry } = speakingOptions(state, catalog.ru, 10)[0]
  const opened = beginSpeaking(state, lesson, at, uuid(1), undefined, undefined, entry.id)
  const session = opened.speakingSessions[0]
  const report = proposal(session, [{ id: 'help', kind: 'scaffolded', support: 'Öğretmen ilk kelimeyi söyledi.',
    target: { kind: 'objective', id: lesson.objective.id }, quote: 'Меня зовут Оля.' }])
  const saved = importReport(opened, lesson, parseSpeakingReport(JSON.stringify(report), session, lesson), at)
  expect(speakingSuccesses(saved.speakingAssessments[0].report)).toEqual([])
  expect(masteryFor(saved, lesson).observations).toEqual({ speaking_application: 1 })
})
