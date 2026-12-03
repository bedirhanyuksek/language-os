import { beginPlacementTrack, finishMiniPlacement } from '../src/domain/adaptive-placement'
import { independentCorrect } from '../src/domain/assessment'
import { skillProfile } from '../src/domain/skill-profile'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { listeningSources, type ListeningSource } from '../src/content/assessment/listening-practice'
import { catalog } from '../src/content/catalog'
import { dailyProgram } from '../src/domain/daily-program'
import { finishListeningPractice, independentListening, listeningMinutes, listeningSourceSeen, nextListeningSource } from '../src/domain/listening-practice'
import { finishLesson, finishPlacement, isUnlocked, lessonTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const now = '2026-12-01T09:00:00.000Z'
const zone = 'Europe/Istanbul'
const day = (n: number) => new Date(Date.parse(now) + n * 86_400_000).toISOString()
const course = catalog.en
const sources = listeningSources(course)
const records = (language: 'en' | 'ru', estimate: 'A1' | 'B1' | 'B2', minutes = 30) =>
  finishPlacement(initialState({ id: 'c35794c8-918c-41a4-9511-11f29ca600c1', language, estimate,
    target: language === 'en' ? 'C1' : 'A2', minutes, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  catalog[language], sampleAnswers(catalog[language].placement), day(-1))

function draft(source: ListeningSource, index = 1, at = now, patch: Partial<StudyDraft> = {}): StudyDraft {
  return { id: `c35794c8-918c-41a4-9511-11f29ca600c${index}`,
    task: { kind: 'listening-practice', sourceId: source.id, lessonId: source.lessonId },
    itemIds: source.items.map(({ exercise }) => exercise.id), contentVersion: 2, contentRevision: studyContentRevision(source),
    minutes: listeningMinutes, reason: 'new_learning', budget: 30, openedAt: at, updatedAt: at, elapsedSeconds: 0,
    step: 0, answers: {}, plays: 1, revision: 0, supports: {}, ...patch }
}

function next(state: ReturnType<typeof records>, n: number, minutes = 30, available = catalog[state.profile.language]) {
  return nextListeningSource(state, available, day(n), day(n).slice(0, 10), zone, minutes)
}

// Isolate the ranking tests from lesson progression. The two-day route test uses the live prerequisites.
function openCourse(language: 'en' | 'ru') {
  const course = catalog[language]
  return { ...course, unit: { ...course.unit, lessons: course.unit.lessons.map((lesson) => ({ ...lesson, prerequisites: [] })) } }
}

it('requires full playback metadata, distinguishes support, and keeps one record for the two answers', () => {
  const state = records('en', 'B1')
  const source = next(state, 0)!
  const answers = sampleAnswers(source.items)
  expect(() => finishListeningPractice(state, source, draft(source, 1, now, { plays: 0, supports: { audioUnavailable: true } }), answers, now))
    .toThrow('Önce kaydın tamamını dinle')
  expect(state.listeningPractice).toBeUndefined()
  const text = finishListeningPractice(state, source, draft(source, 1, now, { plays: 0, supports: { transcript: true } }), answers, now)
  expect(text.listeningPractice).toHaveLength(1)
  expect(text.listeningPractice?.[0]).toMatchObject({ sourceId: source.sourceId, plays: 0, transcript: true, stage: 'practice' })
  expect(independentListening(text.listeningPractice![0])).toBe(false)
  expect(skillProfile(text, course, now).find(({ skill }) => skill === 'listening')?.latest).toContainEqual(expect.objectContaining({
    id: text.listeningPractice![0].id, help: expect.stringContaining('Metin desteğiyle'),
  }))
  const hint = finishListeningPractice(state, source, draft(source, 1, now, {
    supports: { [`listeningHint:${source.items[0].exercise.id}`]: true },
  }), answers, now)
  expect(independentListening(hint.listeningPractice![0])).toBe(false)
  const audio = finishListeningPractice(state, source, draft(source, 1, now, { plays: 2 }), answers, now)
  expect(audio.listeningPractice?.[0]).toMatchObject({ plays: 2, hints: [], transcript: false, familiar: false })
  expect(independentListening(audio.listeningPractice![0])).toBe(true)
  expect(audio.attempts).toEqual(state.attempts)
  expect(parseBackup(exportBackup(audio))).toEqual(audio)
  expect(parseBackup(exportBackup(text))).toEqual(text)
  expect(parseBackup(exportBackup(state))).toEqual(state)
  expect(() => finishListeningPractice(audio, source, draft(source), answers, now)).toThrow('tamamlandı')
})

it('chooses varied B1, B2 and A1 clips, advances after two distinct B1 successes, and returns to an easier clip after a miss', () => {
  let en = records('en', 'B1')
  const trace: string[] = []
  for (const n of [0, 1, 3]) {
    const source = next(en, n, 30, openCourse('en'))!
    trace.push(source.lessonId)
    expect(source.band).toBe(n < 3 ? 'B1' : 'B2')
    expect(listeningSourceSeen(en, source)).toBe(false)
    const answers = sampleAnswers(source.items)
    if (n === 3) answers[source.items[0].exercise.id] = source.items[0].choices![0]
    en = finishListeningPractice(en, source, draft(source, n + 1, day(n)), answers, day(n))
  }
  expect(trace).toEqual(['en.experience', 'en.story', 'en.report'])
  expect(new Set(trace).size).toBe(3)
  expect(en.listeningPractice?.map(({ stage }) => stage)).toEqual(['practice', 'delayed', 'delayed'])
  expect(next(en, 4, 30, openCourse('en'))?.band).toBe('B1')
  let ru = records('ru', 'A1')
  for (const n of [0, 1]) {
    const source = next(ru, n, 30, openCourse('ru'))!
    expect(source.band).toBe('A1')
    const answer = draft(source, n + 1, day(n))
    ru = finishListeningPractice(ru, source, answer, sampleAnswers(source.items), day(n))
  }
  expect(new Set(ru.listeningPractice?.map(({ sourceId }) => sourceId)).size).toBe(2)
  expect(ru.listeningPractice?.map(({ taskId }) => taskId)).toEqual(['ru.intro.listen-practice.v1', 'ru.order.listen-practice.v1'])
})

it('collects two B2 successes from separate recordings before suggesting a C1 recording', () => {
  let state = records('en', 'B2')
  for (const n of [0, 1]) {
    const source = next(state, n, 30, openCourse('en'))!
    expect(source.band).toBe('B2')
    state = finishListeningPractice(state, source, draft(source, n + 1, day(n)), sampleAnswers(source.items), day(n))
  }
  expect(next(state, 2, 30, openCourse('en'))).toBeUndefined()
  expect(next(state, 3, 30, openCourse('en'))?.band).toBe('C1')
  expect(next({ ...state, profile: { ...state.profile, target: 'B2' } }, 3, 30, openCourse('en'))?.band).toBe('B2')
})

it('preserves resumed playback and familiarity, and forbids repeating a recording as independent evidence', () => {
  const state = records('en', 'B2')
  const source = sources.find(({ legacyExerciseIds, band }) => legacyExerciseIds.length && band === 'B2')!
  const current = draft(source)
  const resumed = { ...state, studyDrafts: [current] }
  expect(next(resumed, 0, 30, openCourse('en'))?.id).toBe(source.id)
  expect(listeningSourceSeen(resumed, source, current.id)).toBe(false)
  expect(parseBackup(exportBackup(resumed))).toEqual(resumed)
  const legacyExposure = { ...state, studyDrafts: [draft(source, 2, day(-1), {
    task: { kind: 'pedagogy', phase: 'listening', lessonId: source.lessonId }, plays: 0, supports: { audioStarted: true },
  })] }
  expect(listeningSourceSeen(legacyExposure, source)).toBe(true)
  const first = finishListeningPractice(resumed, source, current, sampleAnswers(source.items), now)
  expect(next(first, 0)).toBeUndefined()
  const repeated = finishListeningPractice(first, source, draft(source, 2, day(1)), sampleAnswers(source.items), day(1))
  expect(repeated.listeningPractice?.at(-1)).toMatchObject({ familiar: true, stage: 'practice' })
  expect(independentListening(repeated.listeningPractice!.at(-1)!)).toBe(false)
  expect(parseBackup(exportBackup(repeated))).toEqual(repeated)
})

it('offers audio after study, permits a quiet day, and resumes planning without manufacturing skill evidence', () => {
  const course = catalog.ru
  const initial = records('ru', 'A1')
  const lesson = course.unit.lessons.find(({ id }) => id === 'ru.cyrillic')!
  const state = finishLesson(initial, course, lesson, sampleAnswers(lessonTasks(initial, lesson)), now)
  const plan = dailyProgram(state, course, now, zone)
  expect(plan.current).toMatchObject({ kind: 'listening-practice' })
  const silent = { ...state, dayChoices: { day: '2026-12-01', deferred: ['listening' as const] } }
  const quiet = dailyProgram(silent, course, now, zone)
  expect(quiet.current.kind).not.toBe('listening-practice')
  expect(quiet.alternatives.some(({ kind }) => kind === 'listening-practice')).toBe(false)
  expect(silent.attempts).toEqual(state.attempts)
  expect(next(silent, 1)?.band).toBe('A1')
  expect(next(silent, 1, 3)).toBeUndefined()
  const source = next(state, 0)!
  const finished = finishListeningPractice(state, source, draft(source), sampleAnswers(source.items), now)
  expect(dailyProgram(finished, course, now, zone).current.kind).not.toBe('listening-practice')
  expect(finished.activity.at(-1)?.itemId).toBe(source.lessonId)
  expect(finished.attempts).toEqual(state.attempts)
})

it('keeps distinct source identities and rejects incomplete or fabricated backup submissions', () => {
  expect(new Set(sources.map(({ sourceId }) => sourceId)).size).toBe(sources.length)
  const state = records('en', 'B1')
  const source = next(state, 0)!
  expect(() => finishListeningPractice(state, source, draft(source), {}, now)).toThrow('İki dinleme sorusunu')
  const done = finishListeningPractice(state, source, draft(source), sampleAnswers(source.items), now)
  const altered = JSON.parse(exportBackup(done))
  altered.state.listeningPractice[0].answers[0].outcome = 'incorrect'
  expect(() => parseBackup(JSON.stringify(altered))).toThrow('Dinleme çalışması kaydı geçersiz')
})


it('ships three attributed human dialogues whose local checksums match the published source manifest', () => {
  const human = sources.filter(({ recording, audio }) => recording && !audio.synthetic)
  expect(human).toHaveLength(3)
  expect(new Set(human.flatMap(({ recording }) => recording!.speakers)).size).toBe(4)
  for (const source of human) {
    const audio = readFileSync(new URL(`../src/content${source.audio.src}`, import.meta.url))
    const provenance = source.recording!
    expect(createHash('sha256').update(audio).digest('hex')).toBe(provenance.sha256)
    expect(provenance.speakers.every((speaker) => source.transcript.includes(`${speaker}:`))).toBe(true)
    expect(provenance.permission).toContain('learningenglish.voanews.com')
    expect(source.audio.synthetic).toBeUndefined()
  }
  expect(listeningSources(catalog.ru).every(({ audio, recording }) => audio.synthetic && !recording?.permission)).toBe(true)
})


it('does not treat historical playback bookkeeping as help, while transcript exposure remains help', () => {
  const base = records('en', 'B1').attempts[0]
  const attempt = { ...base, context: 'listening' as const, evidence: { ...base.evidence, outcome: 'correct' as const, skill: 'listening' as const } }
  expect(independentCorrect({ ...attempt, study: { sessionId: base.id, plays: 1, supports: ['audioStarted'] } })).toBe(true)
  expect(independentCorrect({ ...attempt, study: { sessionId: base.id, plays: 1, supports: ['audioStarted', 'transcript'] } })).toBe(false)
})

it('only recommends openable listening on the first two days of a new Russian A1 route', () => {
  const course = catalog.ru
  const state = finishMiniPlacement(beginPlacementTrack(initialState({
    ...records('ru', 'A1').profile, selfEstimateUnknown: true,
  }), day(-1)), day(-1))
  const firstPlan = dailyProgram(state, course, now, zone)
  const recommended = [firstPlan.current, ...firstPlan.alternatives].find((plan) => plan.kind === 'listening-practice')
  expect(recommended?.sourceId).toBe('ru.intro.listen-practice.v1')
  const source = listeningSources(course).find(({ id }) => id === recommended?.sourceId)!
  const done = finishListeningPractice(state, source, draft(source, 1, now, { plays: 0, supports: { transcript: true } }),
    sampleAnswers(source.items), now)
  const secondPlan = dailyProgram(done, course, day(1), zone)
  const tasks = [secondPlan.current, ...secondPlan.alternatives]
  const order = course.unit.lessons.find(({ id }) => id === 'ru.order')!
  expect(isUnlocked(done, course, order)).toBe(false)
  expect(tasks.some((plan) => plan.kind === 'listening-practice' && plan.lessonId === order.id)).toBe(false)
  expect(tasks.some((plan) => 'lessonId' in plan && course.unit.lessons.some((lesson) =>
    lesson.id === plan.lessonId && isUnlocked(done, course, lesson)))).toBe(true)
})
