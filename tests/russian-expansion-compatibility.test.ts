import { expect, test } from 'vitest'
import firstWave from '../src/content/packs/ru-mvp2b-first-wave.json'
import secondWave from '../src/content/packs/ru-mvp2b-second-wave.json'
import thirdWave from '../src/content/packs/ru-mvp2b-third-wave.json'
import fourthWave from '../src/content/packs/ru-mvp2b-fourth-wave.json'
import { catalog, createCatalog, legacyCatalog } from '../src/content/catalog'
import { measureCurriculum } from '../src/content/curriculum/inventory'
import { packedLessons } from '../src/content/curriculum/packs'
import { nextPlacementItem, recordPlacementSample, rescreenPlacementTrack } from '../src/domain/adaptive-placement'
import { phaseTasks, receptionTask } from '../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, finishReview, finishTypedReview, isUnlocked, lessonTasks, masteryFor } from '../src/domain/progress'
import { initialState, type Profile } from '../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { parseBackup } from '../src/persistence/repository'
import { sampleAnswers, teachWords } from './teaching-fixture'

const at = '2026-11-16T09:00:00.000Z'
const nextDay = '2026-11-17T09:00:00.000Z'
const zone = 'Europe/Istanbul'
const profile: Profile = { id: '6ba455f4-d689-4508-acde-d291449d206d', language: 'ru', estimate: 'A1', target: 'A2',
  minutes: 20, goals: ['general'], days: [1, 2, 3, 4, 5] }

test.each([
  { wave: 'first', pack: firstWave, later: [secondWave, thirdWave, fourthWave] },
  { wave: 'fourth', pack: fourthWave, later: [] },
])('$wave-wave Russian expansion preserves legacy assessments, evidence, due dates, access and open drafts in v1–v5 backups', ({ pack, later }) => {
  const added = new Set(pack.lessons.map(({ id }) => id))
  const laterWaveIds = new Set(later.flatMap(({ lessons }) => lessons.map(({ id }) => id)))
  const candidatePacks = packedLessons.filter(({ entry }) => !laterWaveIds.has(entry.id))
  const beforeExpansion = createCatalog(candidatePacks.filter(({ entry }) => !added.has(entry.id)))
  const before = beforeExpansion.ru
  const after = createCatalog(candidatePacks).ru
  expect(after.unit.lessons.filter(({ id }) => !added.has(id))).toEqual(before.unit.lessons)
  expect(after.placement).toEqual(before.placement)
  expect(catalog.en).toEqual(beforeExpansion.en)
  expect(catalog.es).toEqual(beforeExpansion.es)

  const legacy = legacyCatalog.ru
  const firstLegacy = legacy.unit.lessons[0]
  let v1 = finishPlacement(initialState(profile), legacy, sampleAnswers(legacy.placement), at)
  v1 = finishLesson(v1, legacy, firstLegacy, sampleAnswers(lessonTasks(v1, firstLegacy)), at)
  v1 = finishReview(v1, firstLegacy.vocabulary[0].id, 'remembered', nextDay)
  const migrated = parseBackup(JSON.stringify({ schemaVersion: 1, state: { ...v1, reviewHistory: undefined, skippedListening: undefined } }))
  expect(migrated.attempts).toEqual(v1.attempts)
  expect(migrated.reviews).toEqual(v1.reviews)

  const lesson = before.unit.lessons.find(({ id }) => id === 'ru.intro')!
  const successor = before.unit.lessons.find(({ id }) => id === 'ru.roles')!
  let state = finishPlacement(initialState(profile), before,
    Object.fromEntries(before.placement.map(({ exercise }) => [exercise.id, 'Bilmiyorum'])), at)
  const cyrillic = before.unit.lessons.find(({ id }) => id === 'ru.cyrillic')!
  state = finishLesson(state, before, cyrillic, sampleAnswers(lessonTasks(state, cyrillic)), at)
  state = finishLesson(state, before, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = teachWords(state, before, lesson, at)
  state = finishLesson(state, before, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = finishPedagogy(state, before, lesson, 'transfer', sampleAnswers(phaseTasks(state, lesson, 'transfer', at)), at)
  const { cardId, recall } = lesson.pedagogy!.vocabulary[0]
  state = finishTypedReview(state, before, cardId, String(sampleAnswers([{ exercise: recall }])[recall.id]), nextDay)

  const reading = phaseTasks(state, lesson, 'reading', nextDay)
  const draft: StudyDraft = {
    id: '9ca455f4-d689-4508-acce-d291449d206d', task: { kind: 'pedagogy', lessonId: lesson.id, phase: 'reading' },
    reason: 'new_assessment', contentVersion: before.version, itemIds: reading.map(({ exercise }) => exercise.id),
    contentRevision: studyContentRevision([reading, receptionTask(state, lesson, 'reading')?.material, lesson.teaching, undefined]),
    minutes: 2, budget: profile.minutes, openedAt: nextDay, updatedAt: nextDay, revision: 1,
    step: 0, plays: 0, answers: sampleAnswers(reading), supports: { glossary: true }, elapsedSeconds: 22,
  }
  const withDraft = { ...state, studyDrafts: [draft] }
  const rescreen = rescreenPlacementTrack(withDraft, nextDay)
  const item = nextPlacementItem(rescreen, nextDay, zone)!
  const exercise = item.exercise!
  const rescanned = recordPlacementSample(rescreen, item.id, { status: 'answered',
    answer: sampleAnswers([{ exercise }])[exercise.id], audioPlayed: Boolean(item.transcript) }, nextDay, zone)
  expect(rescanned.placementTrack?.samples[0]).toMatchObject({ itemId: item.id, result: 'correct' })

  const afterLesson = after.unit.lessons.find(({ id }) => id === lesson.id)!
  const afterSuccessor = after.unit.lessons.find(({ id }) => id === successor.id)!
  for (const [schemaVersion, prior] of [[2, state], [3, withDraft], [4, withDraft], [5, rescanned]] as const) {
    const restored = parseBackup(JSON.stringify({ schemaVersion, state: prior }))
    expect(restored).toEqual(prior)
    expect(restored.reviews.find((card) => card.cardId === cardId)?.lastAt).toBe(nextDay)
    expect(masteryFor(restored, afterLesson)).toEqual(masteryFor(prior, lesson))
    expect(isUnlocked(restored, after, afterSuccessor)).toBe(true)
  }
  expect(studyContentRevision([phaseTasks(withDraft, afterLesson, 'reading', nextDay),
    receptionTask(withDraft, afterLesson, 'reading')?.material, afterLesson.teaching, undefined])).toBe(draft.contentRevision)

  for (const band of ['A1', 'A2']) {
    const previousCoverage = measureCurriculum(before).find((row) => row.band === band)!
    const currentCoverage = measureCurriculum(after).find((row) => row.band === band)!
    expect(currentCoverage.listening).toBe(previousCoverage.listening)
    expect(currentCoverage.scriptPractice - previousCoverage.scriptPractice)
      .toBe(pack.lessons.filter(({ level, audioMode }) => level === band && audioMode === 'script-practice').length * 2)
  }
})
