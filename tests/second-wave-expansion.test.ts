import { expect, test } from 'vitest'
import enWave from '../src/content/packs/en-mvp2b-second-wave.json'
import ruWave from '../src/content/packs/ru-mvp2b-second-wave.json'
import esWave from '../src/content/packs/es-mvp2b-second-wave.json'
import enThirdWave from '../src/content/packs/en-mvp2b-third-wave.json'
import ruThirdWave from '../src/content/packs/ru-mvp2b-third-wave.json'
import esThirdWave from '../src/content/packs/es-mvp2b-third-wave.json'
import enFourthWave from '../src/content/packs/en-mvp2b-fourth-wave.json'
import ruFourthWave from '../src/content/packs/ru-mvp2b-fourth-wave.json'
import esFourthWave from '../src/content/packs/es-mvp2b-fourth-wave.json'
import { catalog, createCatalog } from '../src/content/catalog'
import { packedLessons } from '../src/content/curriculum/packs'
import { vocabularyIndex, vocabularyReviewExercise } from '../src/content/vocabulary'
import { beginPlacementTrack, finishMiniPlacement, nextPlacementItem, recordPlacementSample, rescreenPlacementTrack } from '../src/domain/adaptive-placement'
import { wordsPrepared } from '../src/domain/instruction'
import { dailyMinutes, dailyPlan, finishLesson, finishPedagogy, finishPlacement, finishTypedReview, isUnlocked, lessonTasks, masteryFor } from '../src/domain/progress'
import { phaseTasks, receptionTask } from '../src/domain/pedagogy'
import { initialState, type Profile } from '../src/domain/state'
import type { Course, Lesson } from '../src/content/schema'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { parseBackup } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const waves = { en: enWave, ru: ruWave, es: esWave } as const
const thirdWaves = { en: enThirdWave, ru: ruThirdWave, es: esThirdWave } as const
const fourthWaves = { en: enFourthWave, ru: ruFourthWave, es: esFourthWave } as const
const waveGroups = [
  { name: 'second-wave', packs: waves },
  { name: 'third-wave', packs: thirdWaves },
] as const
const dayLength = 86_400_000
const startAt = '2026-11-30T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const legacyAt = '2026-11-16T09:00:00.000Z'
const legacyNextDay = '2026-11-17T09:00:00.000Z'

function answer(exercise: Parameters<typeof sampleAnswers>[0][number]['exercise']) {
  return sampleAnswers([{ exercise }])[exercise.id]
}

function completeAdaptivePlacement(course: Course) {
  const target = course.language === 'en' ? 'B2' : 'A2'
  const state = initialState({
    id: `a2e831b8-2f0c-49e0-9610-00000000000${{ en: 1, ru: 2, es: 3 }[course.language]}`, language: course.language,
    estimate: course.language === 'en' ? 'B1' : 'A1', target, minutes: 20, goals: ['general'], days: [1, 2, 3, 4, 5],
  })
  let placed = beginPlacementTrack(state, startAt)
  for (let sample = 0; !placed.placementAt && sample < 40; sample++) {
    const item = nextPlacementItem(placed, startAt, zone)
    if (!item) {
      placed = finishMiniPlacement(placed, startAt)
      break
    }
    const exercise = item.exercise
    placed = recordPlacementSample(placed, item.id, exercise && !item.transcript
      ? { status: 'answered', answer: answer(exercise) }
      : { status: 'unknown' }, startAt, zone)
  }
  if (!placed.placementAt) throw new Error(`${course.language} placement did not finish`)
  return placed
}

test.each(waveGroups)('$name lessons add stable senses, separate delayed checks, and preserve existing courses', ({ name, packs }) => {
  for (const [language, wave] of Object.entries(packs)) {
    const ids = new Set(wave.lessons.map(({ id }) => id))
    const languageKey = language as keyof typeof catalog
    const laterWaves = name === 'second-wave' ? [thirdWaves[languageKey], fourthWaves[languageKey]] : [fourthWaves[languageKey]]
    const excludedIds = new Set([...ids, ...laterWaves.flatMap(({ lessons }) => lessons.map(({ id }) => id))])
    expect(wave.lessons).toHaveLength(8)
    const before = createCatalog(packedLessons.filter(({ language: packLanguage, entry }) =>
      packLanguage !== language || !excludedIds.has(entry.id)))[language as keyof typeof catalog]
    const after = catalog[language as keyof typeof catalog]
    expect(after.unit.lessons.filter(({ id }) => !excludedIds.has(id))).toEqual(before.unit.lessons)
    expect(after.placement).toEqual(before.placement)

    for (const band of ['A1', 'A2', 'B1', 'B2'] as const) {
      const expected = language === 'en' ? ['B1', 'B2'].includes(band) : ['A1', 'A2'].includes(band)
      const count = wave.lessons.filter(({ level }) => level === band).length
      expect(count, `${language} ${band}`).toBe(expected ? 4 : 0)
    }

    const course = catalog[language as keyof typeof catalog]
    const normalize = (term: string) => term.normalize('NFC').trim().toLocaleLowerCase(language)
    const existingTerms = new Set(course.unit.lessons.filter(({ id }) => !excludedIds.has(id))
      .flatMap(({ vocabulary }) => vocabulary.map(({ term }) => normalize(term))))
    const index = vocabularyIndex(course)
    const placed = completeAdaptivePlacement(course)

    for (const { entry, lesson } of packedLessons.filter(({ language: packLanguage, entry }) =>
      packLanguage === language && ids.has(entry.id))) {
      expect(entry.level).toBe(lesson.objective.level)
      expect(entry.prerequisite.length, entry.id).toBeGreaterThan(0)
      expect(lesson.prerequisites.length, entry.id).toBeGreaterThan(0)
      expect(lesson.teaching?.audioMode, entry.id).toBe('script-practice')
      expect(lesson.pedagogy?.reviewAfterHours, entry.id).toBeGreaterThanOrEqual(24)
      expect(lesson.vocabulary, entry.id).toHaveLength(4)
      expect(isUnlocked(placed, course, lesson), entry.id).toBe(false)

      for (const [wordIndex, card] of lesson.vocabulary.entries()) {
        const term = normalize(card.term)
        expect(existingTerms.has(term), `${entry.id}: ${card.term}`).toBe(false)
        existingTerms.add(term)
        expect(card.id).toBe(`${lesson.id}.word.${wordIndex + 1}`)
        expect(index.get(card.id)?.sense?.links[0]).toMatchObject({
          cardId: card.id, lessonId: lesson.id, objectiveId: lesson.objective.id, band: lesson.objective.level,
        })
      }

      const checks = lesson.pedagogy!.checks
      const transfers = checks.flatMap(({ transfer }) => transfer)
      const delayed = checks.flatMap(({ delayed: items }) => items)
      expect(transfers.length, entry.id).toBeGreaterThan(0)
      expect(delayed.length, entry.id).toBeGreaterThan(0)
      expect(new Set([...transfers, ...delayed].map(({ id: taskId }) => taskId)).size)
        .toBe(transfers.length + delayed.length)
      for (const item of [...transfers, ...delayed]) {
        expect(item.kind).toBe('fill')
        expect(item.skill).not.toBe('listening')
      }
      expect(lesson.production.kind).toBe('open')
      if (lesson.production.kind === 'open') {
        expect(lesson.production.skill === 'writing' || lesson.production.skill === 'speaking').toBe(true)
      }
    }
  }
})

// Keep the published second/third-wave route and its fixed budget under regression.
const fourthWaveIds = new Set(Object.values(fourthWaves).flatMap(({ lessons }) => lessons.map(({ id }) => id)))
const throughThirdWave = createCatalog(packedLessons.filter(({ entry }) => !fourthWaveIds.has(entry.id)))
const routeCases = waveGroups.flatMap(({ name, packs }) => Object.entries(packs).map(([language, wave]) => [name, language, wave] as const))

test.each(routeCases)('daily planner reaches every %s %s lesson with its prerequisites ready', (name, language, wave) => {
  const course = throughThirdWave[language as keyof typeof throughThirdWave]
  const ids = new Set(wave.lessons.map(({ id }) => id))
  let state = completeAdaptivePlacement(course)
  const reached = new Set<string>()
  const delayed = new Set<string>()
  const lessonById = new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson]))
  const vocabulary = vocabularyIndex(course)

  for (let elapsed = 0; elapsed < 240 && delayed.size < ids.size; elapsed++) {
    const now = new Date(Date.parse(startAt) + elapsed * dayLength).toISOString()
    for (let block = 0; block < 50; block++) {
      const plan = dailyPlan(state, course, now, zone)
      if (!('minutes' in plan)) break
      expect(dailyMinutes(state, now, zone) + plan.minutes).toBeLessThanOrEqual(state.profile.minutes)

      if (plan.kind === 'review') {
        for (const cardId of plan.cardIds) {
          const recall = vocabularyReviewExercise(vocabulary.get(cardId))
          if (recall?.kind !== 'fill' && recall?.kind !== 'short') throw new Error(`Missing typed recall task ${cardId}`)
          state = finishTypedReview(state, course, cardId, recall.accepted[0], now)
          expect(state.reviewHistory.at(-1)?.result, cardId).toBe('remembered')
        }
        continue
      }
      if (plan.kind === 'speaking') {
        state = { ...state, skippedSpeaking: [...state.skippedSpeaking, plan.lessonId] }
        continue
      }

      const lesson = lessonById.get(plan.lessonId)!
      if (ids.has(lesson.id)) {
        reached.add(lesson.id)
        for (const prerequisiteId of lesson.prerequisites) {
          const prerequisite = course.unit.lessons.find(({ objective }) => objective.id === prerequisiteId)
          expect(prerequisite, `${lesson.id} requires a published prerequisite`).toBeDefined()
          expect(['ready', 'retained'], `${lesson.id} requires ${prerequisite!.id}`).toContain(masteryFor(state, prerequisite!).status)
          expect(wordsPrepared(state, prerequisite!), `${lesson.id} requires ${prerequisite!.id} vocabulary`).toBe(true)
        }
      }

      if (plan.kind === 'pedagogy') {
        const tasks = phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds)
        if (ids.has(lesson.id) && plan.phase === 'delayed') {
          const transfer = state.attempts.find(({ lessonId, context }) => lessonId === lesson.id && context === 'transfer')
          expect(transfer, lesson.id).toBeDefined()
          expect(Date.parse(now) - Date.parse(transfer!.at), lesson.id).toBeGreaterThanOrEqual(dayLength)
          expect(tasks.every(({ exercise }) => !state.attempts.some(({ lessonId, context, exerciseId }) =>
            lessonId === lesson.id && context === 'transfer' && exerciseId === exercise.id)), lesson.id).toBe(true)
        }
        state = finishPedagogy(state, course, lesson, plan.phase, sampleAnswers(tasks), now,
          plan.phase === 'listening' ? 'unavailable' : undefined, now, plan.vocabularyCardIds)
        if (ids.has(lesson.id) && plan.phase === 'delayed') delayed.add(lesson.id)
      } else {
        state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), now)
      }
    }
  }

  expect([...reached].sort(), `${name} ${language} lessons reached within the simulation bound`).toEqual([...ids].sort())
  expect([...delayed].sort()).toEqual([...ids].sort())
  expect(state.attempts.some(({ lessonId, context }) => ids.has(lessonId ?? '') && context === 'listening')).toBe(false)
  for (const id of ids) {
    expect(state.skippedListening).toContain(id)
    const lesson = lessonById.get(id) as Lesson
    expect(state.attempts.find(({ lessonId, exerciseId }) => lessonId === id && exerciseId === lesson.production.id)
      ?.evidence.outcome).toBe('review_required')
  }
})

test.each(waveGroups)('$name catalog preserves old mastery, typed review dates, and an open draft in a v5 backup', ({ name }) => {
  const excludedWaves = name === 'second-wave' ? [enWave, enThirdWave, enFourthWave] : [enThirdWave, enFourthWave]
  const excludedIds = new Set(excludedWaves.flatMap(({ lessons }) => lessons.map(({ id }) => id)))
  const before = createCatalog(packedLessons.filter(({ language, entry }) => language !== 'en' || !excludedIds.has(entry.id))).en
  const after = catalog.en
  const profile: Profile = { id: 'c1288d67-673e-436f-a554-c5fe6e8c81dc', language: 'en', estimate: 'B1', target: 'B2',
    minutes: 20, goals: ['general'], days: [1, 2, 3, 4, 5] }
  const lesson = name === 'third-wave'
    ? before.unit.lessons.find(({ id }) => id === 'en.public-faq')!
    : before.unit.lessons[0]
  const successor = before.unit.lessons[1]
  let state = finishPlacement(initialState(profile), before, sampleAnswers(before.placement), legacyAt)
  const priorPath = name === 'third-wave' ? ['en.experience', 'en.sequence', 'en.update', 'en.opinion', 'en.clarify'] : []
  for (const id of [...priorPath, lesson.id]) {
    const current = before.unit.lessons.find((item) => item.id === id)!
    state = finishLesson(state, before, current, sampleAnswers(lessonTasks(state, current)), legacyAt)
    state = teachWords(state, before, current, legacyAt)
    state = finishLesson(state, before, current, sampleAnswers(lessonTasks(state, current)), legacyAt)
    state = finishPedagogy(state, before, current, 'transfer', sampleAnswers(phaseTasks(state, current, 'transfer', legacyAt)), legacyAt)
  }
  expect(masteryFor(state, lesson).status).toBe('ready')
  const { cardId, recall } = lesson.pedagogy!.vocabulary[0]
  state = finishTypedReview(state, before, cardId, String(answer(recall)), legacyNextDay)

  const reading = phaseTasks(state, lesson, 'reading', legacyNextDay)
  const draft: StudyDraft = {
    id: '78b455f4-d689-4508-acce-d291449d206d', task: { kind: 'pedagogy', lessonId: lesson.id, phase: 'reading' },
    reason: 'new_assessment', contentVersion: before.version, itemIds: reading.map(({ exercise }) => exercise.id),
    contentRevision: studyContentRevision([reading, receptionTask(state, lesson, 'reading')?.material, lesson.teaching, undefined]),
    minutes: 2, budget: profile.minutes, openedAt: legacyNextDay, updatedAt: legacyNextDay, revision: 1,
    step: 0, plays: 0, answers: sampleAnswers(reading), supports: { glossary: true }, elapsedSeconds: 22,
  }
  const withDraft = { ...state, studyDrafts: [draft] }
  const rescreen = rescreenPlacementTrack(withDraft, legacyNextDay)
  const item = nextPlacementItem(rescreen, legacyNextDay, zone)!
  const v5State = recordPlacementSample(rescreen, item.id, { status: 'unknown' }, legacyNextDay, zone)
  const restored = parseBackup(JSON.stringify({ schemaVersion: 5, state: v5State }))
  const afterLesson = after.unit.lessons.find(({ id }) => id === lesson.id)!
  const afterSuccessor = after.unit.lessons.find(({ id }) => id === successor.id)!

  expect(restored).toEqual(v5State)
  expect(restored.reviews.find(({ cardId: id }) => id === cardId)).toEqual(v5State.reviews.find(({ cardId: id }) => id === cardId))
  expect(restored.reviews.find(({ cardId: id }) => id === cardId)).toMatchObject({ lastAt: legacyNextDay })
  expect(masteryFor(restored, afterLesson)).toEqual(masteryFor(v5State, lesson))
  expect(restored.studyDrafts).toEqual([draft])
  expect(studyContentRevision([phaseTasks(restored, afterLesson, 'reading', legacyNextDay),
    receptionTask(restored, afterLesson, 'reading')?.material, afterLesson.teaching, undefined])).toBe(draft.contentRevision)
  expect(isUnlocked(restored, after, afterSuccessor)).toBe(true)
})
