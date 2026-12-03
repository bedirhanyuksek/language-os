import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { listeningSources } from '../src/content/assessment/listening-practice'
import { episodeForSource } from '../src/content/assessment/spoken-episodes'
import { speakingTask } from '../src/content/assessment/speaking-practice'
import { catalog } from '../src/content/catalog'
import { dailyProgram } from '../src/domain/daily-program'
import { finishListeningPractice, independentListening } from '../src/domain/listening-practice'
import { beginSpeaking, importReport, markSpeakingSession } from '../src/domain/progress'
import { episodeVoicePlan } from '../src/domain/spoken-episode-progress'
import { buildSpeakingPrompt, speakingFocus, speakingSuccesses, type SpeakingReport } from '../src/domain/speaking'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { placeThroughBand, prepareEpisodeLesson, sampleAnswers } from './teaching-fixture'

const at = '2026-12-02T09:00:00.000Z'
const tomorrow = '2026-12-03T09:00:00.000Z'
const zone = 'Europe/Istanbul'
const placedAt = '2026-12-01T09:00:00.000Z'
const uuid = (number: number) => `68d740d7-4336-4917-bb31-${number.toString().padStart(12, '0')}`

it.each([
  ['en', 'B2', 'en.weekend-compromise'], ['en', 'B1', 'en.clarify'], ['ru', 'A1', 'ru.order'],
] as const)('offers the %s %s listening decision and links a later speech check without merging evidence', (language, estimate, lessonId) => {
  const course = catalog[language]
  const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
  const source = listeningSources(course).find((source) => source.lessonId === lessonId && source.decision)!
  const episode = episodeForSource(source.id)!
  const placed = placeThroughBand({ id: uuid(1), language, estimate, target: estimate === 'A1' ? 'A2' : 'B2',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }, placedAt, zone)
  const state = prepareEpisodeLesson(placed, course, lesson, placedAt, at)
  const program = dailyProgram(state, course, at, zone)
  expect([program.current, ...program.alternatives]).toContainEqual(expect.objectContaining({ kind: 'listening-practice', sourceId: source.id }))
  const audio = readFileSync(new URL(`../src/content${source.audio.src}`, import.meta.url))
  expect(createHash('sha256').update(audio).digest('hex')).toBe(source.recording!.sha256)
  expect(Boolean(source.audio.synthetic)).toBe(lessonId !== 'en.clarify')
  expect(source.recording!.replayFrom.every((seconds) => seconds >= 0 &&
    seconds < source.recording!.excerptSeconds[1] - source.recording!.excerptSeconds[0])).toBe(true)
  expect(() => beginSpeaking(state, lesson, at, uuid(3), undefined, undefined, episode.voiceId)).toThrow(/dinleme/)

  const items = [...source.items, { exercise: source.decision! }]
  const answers = sampleAnswers(items)
  const draft: StudyDraft = { id: uuid(2), task: { kind: 'listening-practice', lessonId, sourceId: source.id },
    itemIds: items.map(({ exercise }) => exercise.id), openedAt: at, updatedAt: at, revision: 0, answers: {},
    contentVersion: course.version, contentRevision: studyContentRevision(source), minutes: 4, budget: 30,
    elapsedSeconds: 20, reason: 'new_learning', supports: {}, plays: 1, step: 2 }
  expect(() => finishListeningPractice(state, source, { ...draft, plays: 0 }, answers, at)).toThrow(/kaydın tamamını/)
  expect(() => finishListeningPractice(state, source, draft, sampleAnswers(source.items), at)).toThrow(/bütün soruları/)
  const assisted = finishListeningPractice(state, source, { ...draft, plays: 0, supports: { transcript: true } }, answers, at)
  expect(independentListening(assisted.listeningPractice![0])).toBe(false)

  const listened = finishListeningPractice(state, source, draft, answers, at)
  const result = listened.listeningPractice![0]
  expect(independentListening(result)).toBe(true)
  expect(result.decision?.outcome).toBe('correct')
  expect(listened.speakingAssessments).toEqual([])
  expect(listened.attempts).toEqual(state.attempts)
  const deferral = { ...listened, dayChoices: { day: at.slice(0, 10), deferred: ['speaking' as const] } }
  const today = dailyProgram(deferral, course, at, zone)
  expect([today.current, ...today.alternatives].every((plan) => plan.kind !== 'speaking')).toBe(true)
  expect(dailyProgram(deferral, course, tomorrow, zone).alternatives.concat(dailyProgram(deferral, course, tomorrow, zone).current))
    .toContainEqual(expect.objectContaining({ taskId: episode.voiceId, listeningResultId: result.id }))
  expect(deferral.listeningPractice).toEqual(listened.listeningPractice)

  const voice = episodeVoicePlan(listened, result, at)!
  const opened = beginSpeaking(listened, lesson, at, uuid(3), undefined, undefined, voice.taskId, result.id)
  expect(beginSpeaking(opened, lesson, at, uuid(4), '2026-12-02', 'center', voice.taskId, result.id)).toBe(opened)
  const session = opened.speakingSessions[0]
  const prompt = buildSpeakingPrompt(session, lesson, speakingFocus(opened, lesson))
  expect(prompt).toContain(episode.coachFacts)
  expect(prompt).toContain('depends on that answer')
  expect(prompt).toContain('without a model')
  const selfReported = markSpeakingSession(opened, session.id, 'reported', at)
  expect(selfReported.speakingAssessments).toHaveLength(0)
  expect(selfReported.activity.at(-1)?.minutes).toBe(voice.minutes)
  expect(episodeVoicePlan(selfReported, result, tomorrow)).toBeUndefined()

  const report: SpeakingReport = { schemaVersion: 2, sessionId: session.id, taskId: voice.taskId, lessonId, language,
    completionStatus: 'completed', transcriptAvailability: 'partial', confidence: 'medium',
    observations: [{ id: 'voice.first', kind: 'independent_correct', target: { kind: 'objective', id: lesson.objective.id },
      quote: language === 'ru' ? 'Мне чай, пожалуйста.' : 'Let me check that I understood the plan.' },
    { id: 'voice.changed', kind: 'independent_correct', target: { kind: 'objective', id: lesson.objective.id },
      quote: language === 'ru' ? 'Воду, пожалуйста.' : 'Could we do it a different way?' }] }
  expect(speakingSuccesses(report)).toEqual([])
  expect(() => importReport(selfReported, lesson, { ...report, linkedExchange: { change: 'Yeni ayrıntı', observationId: 'unknown' } }, at)).toThrow()
  const linked: SpeakingReport = { ...report, linkedExchange: { change: 'Öğretmenin eklediği yeni kısıt', observationId: 'voice.changed' } }
  expect(speakingSuccesses(linked).map(({ id }) => id)).toEqual(['voice.changed'])
  const assistedSpeech: SpeakingReport = { ...linked, observations: [report.observations[0],
    { ...report.observations[1], kind: 'scaffolded', quote: report.observations[1].quote!, support: 'Öğretmen başlangıcı söyledi.' }] }
  expect(speakingSuccesses(assistedSpeech)).toEqual([])
  const saved = importReport(selfReported, lesson, linked, at)
  expect(saved.activity).toEqual(selfReported.activity)
  expect(saved.listeningPractice).toEqual(listened.listeningPractice)
  expect(() => importReport(saved, lesson, linked, at)).toThrow(/daha önce/)
  const early = new Date(Date.parse(tomorrow) - 1).toISOString()
  expect(episodeVoicePlan(saved, result, early)).toBeUndefined()
  expect(() => beginSpeaking(saved, lesson, early, uuid(5), undefined, undefined, episode.checkId, result.id)).toThrow(/dinleme/)
  const check = episodeVoicePlan(saved, result, tomorrow)!
  expect(speakingTask(check.taskId)?.scene).not.toBe(speakingTask(voice.taskId)?.scene)
  const followup = beginSpeaking(saved, lesson, tomorrow, uuid(5), '2026-12-03', undefined, check.taskId, result.id)
  expect(followup.speakingSessions.at(-1)).toMatchObject({ taskId: episode.checkId, extraDay: '2026-12-03' })
  const backup = exportBackup(followup)
  expect(parseBackup(backup)).toEqual(followup)
  const altered = JSON.parse(backup)
  altered.state.speakingSessions[0].listeningResultId = uuid(7)
  expect(() => parseBackup(JSON.stringify(altered))).toThrow(/Konuşma oturumu/)
})
