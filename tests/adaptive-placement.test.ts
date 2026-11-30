import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { assessmentBank, assessmentItems, routeLanguage, type AssessmentItem } from '../src/content/assessment/bank'
import { exerciseSchema } from '../src/content/exercise-schema'
import { catalog } from '../src/content/catalog'
import { assessmentItem, beginPlacementTrack, finishMiniPlacement, independent, nextPlacementItem, placementEntry, placementProfileEvidence,
  placementDraftContent, placementSkills, recordPlacementSample, shortPlacementStatus, validPlacementTrack, rescreenPlacementTrack, finishPlacementTrack } from '../src/domain/adaptive-placement'
import { assess } from '../src/domain/assessment'
import { dailyPlan, finishLesson, finishPlacement, isUnlocked, lessonTasks, masteryFor, rankEligibleLessons } from '../src/domain/progress'
import { initialState, type LearningState, type Profile } from '../src/domain/state'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'

const day1 = '2026-11-13T10:00:00.000Z'
const day2 = '2026-11-14T10:00:00.000Z'
const day3 = '2026-11-15T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const profile = (overrides: Partial<Profile> = {}) => initialState({
  id: 'ebe6a17d-dd03-4c5b-b716-5a9f7065a177', language: 'en', estimate: 'B1', target: 'C1',
  minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6], ...overrides,
})
const legacyTrack = (state: LearningState, at = day1) => {
  const next = beginPlacementTrack(state, at)
  if (!next.placementTrack) return next
  const track = { ...next.placementTrack, bankVersion: 1 as const }
  delete track.policy
  return { ...next, placementTrack: track }
}
const waveOneTrack = (state: LearningState, at = day1): LearningState => {
  const next = beginPlacementTrack(state, at)
  return { ...next, placementTrack: { ...next.placementTrack!, policy: 'adaptive-v1' } }
}
const offer = (state: LearningState, at = day1) => nextPlacementItem(state, at, zone)!
const record = (state: LearningState, response: Parameters<typeof recordPlacementSample>[2], at = day1) =>
  recordPlacementSample(state, offer(state, at).id, response, at, zone)
const correct = (state: LearningState, at = day1) => {
  const item = offer(state, at)
  const exercise = item.exercise
  if (!exercise || exercise.kind === 'open') throw new Error('Expected scored fixture')
  return record(state, { status: 'answered', answer: exercise.kind === 'short' || exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted,
    audioPlayed: Boolean(item.transcript) }, at)
}

function completeMini(state: LearningState) {
  for (let step = 0; !state.placementAt && step < 12; step++) {
    state = offer(state).transcript ? record(state, { status: 'unavailable' }) : correct(state)
  }
  expect(state.placementAt).toBe(day1)
  return state
}

function completeCoreFollowups(state: LearningState) {
  for (let day = 1; day <= 3; day++) {
    const at = new Date(Date.parse(day1) + day * 86_400_000).toISOString()
    for (let sample = 0; sample < 2; sample++) {
      const item = nextPlacementItem(state, at, zone)
      if (!item) break
      state = item.transcript || !item.exercise || item.exercise.kind === 'open'
        ? record(state, { status: 'skipped' }, at) : correct(state, at)
    }
    expect(nextPlacementItem(state, at, zone)).toBeUndefined()
  }
  return state
}

function shortRun(options: Partial<Profile>, succeeds: (item: AssessmentItem) => boolean, useUnknown = false) {
  let state = beginPlacementTrack(profile(options), day1)
  const questions: AssessmentItem[] = []
  while (!state.placementAt && questions.length < 15) {
    const item = offer(state)
    const earlier = questions.filter(({ skill }) => skill === item.skill)
    const level = earlier.at(-1)?.band
    expect(item.exercise?.kind).toMatch(/^(single|short|fill)$/)
    expect(questions.some((seen) => seen.id === item.id || seen.exercise?.prompt === item.exercise?.prompt ||
      Boolean(item.passage && seen.passage === item.passage))).toBe(false)
    if (level && item.band !== level) {
      const initialRows = earlier.filter(({ band }) => band === level)
      const upward = ['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(item.band) > ['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(level)
      expect(new Set(initialRows.filter((candidate) => succeeds(candidate) === upward).map(({ id, family }) =>
        id === 'en.assess.start.gp1' ? id : family)).size).toBeGreaterThanOrEqual(2)
    }
    questions.push(item)
    const exercise = item.exercise
    if (succeeds(item)) state = correct(state)
    else if (useUnknown) state = record(state, { status: 'unknown' })
    else state = record(state, { status: 'answered', answer: exercise?.kind === 'single'
      ? exercise.options.find((option) => option !== exercise.accepted)! : 'xyz' })
  }
  expect(state.placementAt).toBe(day1)
  expect(nextPlacementItem(state, day2, zone)).toBeUndefined()
  return { state, questions }
}

test.each([
  { name: 'weak EN A1', options: { estimate: 'A1' }, succeeds: () => false,
    count: 6, reason: 'insufficient', bands: [null, null, null], traversed: ['A1'], proposal: null, lesson: 'en.identity' },
  { name: 'strong EN B1', options: { estimate: 'B1' }, succeeds: () => true,
    count: 12, reason: 'balanced', bands: ['B2', 'B2', 'B2'], traversed: ['B1', 'B2'], proposal: 'B2', lesson: 'en.uncertainty' },
  { name: 'EN B2/C1 boundary', options: { estimate: 'B2' },
    succeeds: (item: AssessmentItem) => item.band !== 'C1' || item.id === 'en.assess.adv.cg1',
    count: 12, reason: 'balanced', bands: ['B2', 'B2', 'B2'], traversed: ['B2', 'C1'], proposal: 'B2', lesson: 'en.uncertainty' },
  { name: 'novice RU A1', options: { language: 'ru', estimate: 'A1', target: 'B2' }, succeeds: () => false, useUnknown: true,
    count: 6, reason: 'insufficient', bands: [null, null, null], traversed: ['A1'], proposal: null, lesson: 'ru.cyrillic' },
  { name: 'strong RU B1', options: { language: 'ru', estimate: 'B1', target: 'B2' }, succeeds: () => true,
    count: 12, reason: 'balanced', bands: ['B2', 'B2', 'B2'], traversed: ['B1', 'B2'], proposal: 'B2', lesson: 'ru.handover' },
  { name: 'mixed EN', options: { estimate: 'B1' }, succeeds: (item: AssessmentItem) =>
    item.skill === 'reading' || (item.skill === 'vocabulary' && item.band === 'B1') || (item.skill === 'grammar' && item.band === 'A2'),
  count: 12, reason: 'balanced', bands: ['A2', 'B1', 'B2'], traversed: ['B1', 'A2', 'B2'], proposal: 'A2', lesson: 'en.rebook' },
  { name: 'EN with insufficient grammar at the cap', options: { estimate: 'B1' }, succeeds: (item: AssessmentItem) =>
    item.skill !== 'grammar' || item.id === 'en.assess.b1.g1' || item.id === 'en.assess.start.g1',
  count: 15, reason: 'limit', bands: [null, 'B2', 'B2'], traversed: ['B1', 'B2', 'A2', 'A1'], proposal: null, lesson: 'en.identity' },
] as const)('$name stops after $count with skill-specific evidence and a daily entry', (scenario) => {
  const { state, questions } = shortRun(scenario.options, scenario.succeeds, 'useUnknown' in scenario && scenario.useUnknown)
  const result = placementProfileEvidence(state)
  expect(shortPlacementStatus(state.placementTrack!)).toEqual({ count: scenario.count, reason: scenario.reason })
  expect([...new Set(questions.map(({ band }) => band))]).toEqual(scenario.traversed)
  expect(result.profiles.map(({ band, confidence, evidenceIds }) => [band, confidence, evidenceIds.length])).toEqual(
    [...scenario.bands, null, null, null].map((band) => [band, band ? 'low' : null, band ? 2 : 0]),
  )
  expect(result.proposal).toBe(scenario.proposal)
  expect(state.profile.estimate).toBe(scenario.options.estimate)
  expect(dailyPlan(state, catalog[state.profile.language], day1, zone)).toMatchObject({ lessonId: scenario.lesson })
  const firstLesson = catalog[state.profile.language].unit.lessons.find(({ id }) => id === scenario.lesson)!
  expect(firstLesson.prerequisites.every((objective) => masteryFor(state,
    catalog[state.profile.language].unit.lessons.find((lesson) => lesson.objective.id === objective)!).status === 'not_assessed')).toBe(true)
  expect(state.attempts).toEqual([])
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('one answer leaves the short route provisional and the target does not alter the opening question', () => {
  const start = beginPlacementTrack(profile(), day1)
  expect(offer(beginPlacementTrack(profile({ target: 'A1' }), day1))).toBe(offer(start))
  for (const answered of [correct(start), record(start, { status: 'answered', answer: 'I meet the manager last Tuesday.' })]) {
    expect(offer(answered)).toMatchObject({ band: 'B1', skill: 'reading' })
    const ended = finishMiniPlacement(answered, day1)
    expect(placementEntry(ended)?.id).toBe('en.identity')
    expect(placementProfileEvidence(ended).proposal).toBeNull()
    expect(shortPlacementStatus(ended.placementTrack!).reason).toBe('manual')
  }
})

test('Russian A2 requires distinct grammar targets before it can support the fallback route', () => {
  const { state, questions } = shortRun({ language: 'ru', estimate: 'B1', target: 'B2' }, ({ band }) => band === 'A2')
  const exercise = questions.find(({ id }) => id === 'ru.assess.a2.gp3')!.exercise!
  expect(assess(exercise, 'работала', 'ru').outcome).toBe('correct')
  expect(exercise.explanation).toContain('dişil tekil')
  expect(assess(exercise, 'работал', 'ru').outcome).toBe('incorrect')
  expect(placementProfileEvidence(state).proposal).toBe('A2')
  expect(placementEntry(state)?.id).toBe('ru.weekend')
})

test('a short draft retains its item through restore and an early exit preserves it without scoring it on rescreen', () => {
  const state = correct(beginPlacementTrack(profile(), day1))
  const item = offer(state)
  const draft: StudyDraft = {
    id: 'e32ce587-30bc-4fdf-9358-b666ef65d031', task: { kind: 'assessment', itemId: item.id },
    itemIds: [item.id], reason: 'new_assessment', contentVersion: 2,
    contentRevision: studyContentRevision(placementDraftContent(state.placementTrack!, item)),
    minutes: 0, budget: 30, openedAt: day1, updatedAt: day1, revision: 1, step: 0, plays: 0, elapsedSeconds: 3,
    supports: {}, answers: { [item.id]: 'Reply before Wednesday evening' },
  }
  const restored = parseBackup(exportBackup({ ...state, studyDrafts: [draft] }))
  expect(offer(restored)).toBe(item)
  expect(restored.studyDrafts).toEqual([draft])
  const answered = record(restored, { status: 'answered', answer: draft.answers[item.id] })
  expect(answered.placementTrack?.samples.at(-1)).toMatchObject({ itemId: item.id, result: 'correct' })
  const rescreened = rescreenPlacementTrack(finishMiniPlacement(restored, day1), day2)
  expect(rescreened.placementHistory?.[0].samples).toEqual(state.placementTrack?.samples)
  expect(rescreened.studyDrafts).toEqual([draft])
  expect(rescreened.placementTrack?.samples).toEqual([])
  expect(studyContentRevision(placementDraftContent(rescreened.placementTrack!, item))).not.toBe(draft.contentRevision)
})

test('authored assessment families keep distinct items, compatible exercise schemas and local audio tied to the prompt text', () => {
  expect(new Set(assessmentBank.map(({ id }) => id)).size).toBe(assessmentBank.length)
  const audio = new Set<string>()
  for (const item of assessmentBank) {
    expect(item.id.startsWith(routeLanguage(item.route))).toBe(true)
    expect(catalog[routeLanguage(item.route)].unit.lessons.some(({ id }) => id === item.lesson)).toBe(true)
    if (item.exercise) expect(exerciseSchema.parse(item.exercise).skill).toBe(item.skill)
    if (item.transcript) {
      expect(audio.has(item.transcript)).toBe(false)
      audio.add(item.transcript)
      const language = routeLanguage(item.route)
      const options = ['-b', '1', '-v', language === 'en' ? 'en-us' : 'ru', '-s', language === 'en' ? '150' : '135']
      const digest = createHash('sha256').update(JSON.stringify([options, item.transcript])).digest('hex')
      expect(readFileSync(`src/content/audio/${item.id}.mp3`).includes(digest)).toBe(true)
    }
  }
})

test('unknown estimate starts with a lower anchor and answers choose a harder or baseline next initial item', () => {
  const unknown = profile({ estimate: 'C1', target: 'C2', selfEstimateUnknown: true })
  let strong = waveOneTrack(unknown, day1)
  expect(strong.placementTrack?.route).toBe('en-start')
  expect(offer(strong).id).toBe('en.assess.start.g1')
  strong = correct(strong)
  while (offer(strong).id !== 'en.assess.start.gp1') strong = correct(strong)
  strong = correct(strong)
  expect(offer(strong).id).toBe('en.assess.a2.g1')

  let weaker = waveOneTrack(unknown, day1)
  weaker = record(weaker, { status: 'answered', answer: 'are' })
  while (offer(weaker).id !== 'en.assess.start.gp1') weaker = correct(weaker)
  weaker = record(weaker, { status: 'answered', answer: 'walks' })
  expect(offer(weaker).id).toBe('en.assess.start.vp2')
})

test('wave one offers the corrected English and Russian bank while retaining old keys', () => {
  const counts = (version: 1 | 2, language: 'en' | 'ru') => ['A1', 'A2', 'B1', 'B2', 'C1'].map((band) =>
    assessmentItems(version).filter((item) => routeLanguage(item.route) === language &&
      item.band === band && item.exercise && item.exercise.kind !== 'open').length)
  expect(counts(1, 'en')).toEqual([7, 1, 13, 10, 1])
  expect(counts(1, 'ru')).toEqual([11, 8, 0, 0, 0])
  expect(counts(2, 'en')).toEqual([7, 7, 13, 13, 6])
  expect(counts(2, 'ru')).toEqual([11, 8, 6, 6, 0])
  expect(assessmentItems(2).some(({ id }) => id === 'en.assess.b1.v2')).toBe(false)
  expect(assessmentItem('en.assess.b1.v2')?.exercise).toMatchObject({ accepted: 'Keeps the written record of the meeting' })
  expect(assessmentItem('en.assess.b1.r3')?.exercise).toMatchObject({ accepted: 'At the front desk' })
})

test.each([
  ['en.assess.a2.g2', 'faster', 'fast'],
  ['en.assess.b1.g5', "Each parcel is weighed before it's dispatched.", 'Each parcel are weighed before dispatch.'],
  ['en.assess.b1.r5', 'In the secure box by the main entrance', 'At the front desk'],
  ['en.assess.adv.g3', 'had already signed', 'were signing'],
  ['en.assess.adv.cg2', 'Should demand fall below the threshold, the board may review the policy.', 'Should demand falls below the threshold, the board may review the policy.'],
  ['en.assess.adv.cr1', 'The apparent agreement may reflect who was heard.', 'The residents rejected the changes in the meeting.'],
  ['ru.assess.a1.gp2', 'живy', 'живёт'],
  ['ru.assess.a2.gp2', 'на почту', 'на почте'],
  ['ru.assess.b1.g2', 'чтобы', 'что'],
  ['ru.assess.b1.g2', 'чтоб', 'когда'],
  ['ru.assess.b1.v2', 'опоздаю', 'опоздал'],
  ['ru.assess.b2.g2', 'серьёзную задержку', 'серьёзной задержки'],
  ['ru.assess.b2.r1', 'Заявку зарегистрировали, но окончание ремонта не подтверждено.', 'Ремонт к шести уже закончили.'],
] as const)('scores the contextual key and rejects its distractor for %s', (id, key, distractor) => {
  const item = assessmentItem(id)!
  expect(assessmentItems(2)).toContain(item)
  expect(assess(item.exercise!, key, routeLanguage(item.route)).outcome).toBe('correct')
  expect(assess(item.exercise!, distractor, routeLanguage(item.route)).outcome).toBe('incorrect')
  expect(item.exercise!.explanation).not.toBe(item.focus)
})

test('a strong English B1 learner reaches B2 and a C1 probe without upgrading the self estimate', () => {
  const initial = completeMini(waveOneTrack(profile(), day1))
  expect(initial.placementTrack).toMatchObject({ bankVersion: 2, route: 'en-b1' })
  expect(initial.placementTrack?.samples.map(({ itemId }) => itemId)).toContain('en.assess.adv.g1')
  expect(placementProfileEvidence(initial).proposal).toBe('B1')
  const state = completeCoreFollowups(initial)
  expect(state.profile.estimate).toBe('B1')
  expect(state.placementTrack?.samples.some(({ itemId }) => assessmentItem(itemId)?.band === 'C1')).toBe(true)
  expect(placementProfileEvidence(state).proposal).toBe('B2')
  expect(placementEntry(state)?.id).toBe('en.uncertainty')
  expect(dailyPlan(state, catalog.en, day3, zone)).toMatchObject({ kind: 'lesson', lessonId: 'en.uncertainty' })
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('English A2 and C1 routes can collect core evidence at their respective levels', () => {
  const a2 = completeMini(waveOneTrack(profile({ estimate: 'A2', target: 'A2' }), day1))
  expect(a2.placementTrack?.route).toBe('en-a2')
  expect(placementProfileEvidence(a2).proposal).toBe('A2')
  expect(dailyPlan(a2, catalog.en, day1, zone)).toMatchObject({ kind: 'lesson', lessonId: 'en.rebook' })

  const initial = completeMini(waveOneTrack(profile({ estimate: 'C1', target: 'C1' }), day1))
  expect(initial.placementTrack?.route).toBe('en-advanced')
  expect(placementProfileEvidence(initial).proposal).toBe('B2')
  const c1 = completeCoreFollowups(initial)
  expect(placementProfileEvidence(c1).proposal).toBe('C1')
  expect(placementEntry(c1)?.id).toBe('en.evidence')
})

test('Russian A1 without confident script evidence starts with Cyrillic and receives no measured band', () => {
  let state = waveOneTrack(profile({ language: 'ru', estimate: 'A1', target: 'B1' }), day1)
  expect(state.placementTrack).toMatchObject({ bankVersion: 2, route: 'ru-start' })
  while (!state.placementAt) {
    expect(offer(state).band).toBe('A1')
    state = record(state, { status: 'unknown' })
  }
  expect(placementProfileEvidence(state).profiles.every(({ band }) => band === null)).toBe(true)
  expect(dailyPlan(state, catalog.ru, day1, zone)).toMatchObject({ kind: 'lesson', lessonId: 'ru.cyrillic' })
})

test('Russian B1 and B2 evidence requires separate text samples for all three core skills', () => {
  const initial = completeMini(waveOneTrack(profile({ language: 'ru', estimate: 'B1', target: 'B2' }), day1))
  expect(initial.placementTrack?.route).toBe('ru-advanced')
  expect(placementProfileEvidence(initial).proposal).toBe('B1')
  expect(dailyPlan(initial, catalog.ru, day1, zone)).toMatchObject({ kind: 'lesson', lessonId: 'ru.service' })
  const state = completeCoreFollowups(initial)
  const evidence = placementProfileEvidence(state)
  expect(state.profile.estimate).toBe('B1')
  expect(evidence.proposal).toBe('B2')
  expect(evidence.profiles.map(({ band, confidence }) => [band, confidence])).toEqual([
    ['B2', 'low'], ['B2', 'low'], ['B2', 'low'], [null, null], [null, null], [null, null],
  ])
  expect(dailyPlan(state, catalog.ru, day3, zone)).toMatchObject({ kind: 'lesson', lessonId: 'ru.handover' })
  const lesson = catalog.ru.unit.lessons.find(({ id }) => id === 'ru.service')!
  expect(lesson.prerequisites.every((id) =>
    masteryFor(initial, catalog.ru.unit.lessons.find(({ objective }) => objective.id === id)!).status === 'not_assessed')).toBe(true)

  expect(offer(initial, day2)).toMatchObject({ id: 'ru.assess.b2.g1' })
  const mixed = completeCoreFollowups(record(initial, { status: 'answered', answer: 'Отчёт, подготовленный для стажёра, лежит на столе.' }, day2))
  expect(placementProfileEvidence(mixed).profiles).toEqual(expect.arrayContaining([
    expect.objectContaining({ skill: 'grammar', band: 'B1' }),
    expect.objectContaining({ skill: 'vocabulary', band: 'B2' }),
    expect.objectContaining({ skill: 'reading', band: 'B2' }),
  ]))
  expect(placementProfileEvidence(mixed).proposal).toBe('B1')
  expect(placementEntry(mixed)?.id).toBe('ru.service')
})

test('a Russian grammar miss leads to an easier grammar probe without suppressing vocabulary and reading evidence', () => {
  let state = waveOneTrack(profile({ language: 'ru', estimate: 'B1', target: 'B2' }), day1)
  state = record(state, { status: 'answered', answer: 'писала' })
  state = correct(state)
  expect(offer(state)).toMatchObject({ skill: 'grammar', band: 'A2' })
  state = completeMini(state)
  const evidence = placementProfileEvidence(state)
  expect(evidence.proposal).toBeNull()
  expect(evidence.profiles).toEqual(expect.arrayContaining([
    expect.objectContaining({ skill: 'grammar', band: null }),
    expect.objectContaining({ skill: 'reading', band: 'B1' }),
    expect.objectContaining({ skill: 'vocabulary', band: 'B1' }),
  ]))
  expect(evidence.updates).toEqual(expect.arrayContaining([
    expect.objectContaining({ skill: 'grammar', outcome: 'incorrect', label: 'Tamamlanmış adımı ayırt etme' }),
  ]))
})

test.each([
  [1, 'en.assess.b1.r3', 'At the front desk'],
  [2, 'en.assess.b1.r5', 'In the secure box by the main entrance'],
] as const)('a bank v%i adaptive draft and its original answer resume against the unchanged item', (bankVersion, itemId, answer) => {
  const started = waveOneTrack(profile(), day1)
  let state: LearningState = { ...started, placementTrack: { ...started.placementTrack!, bankVersion } }
  for (let step = 0; step < 8 && offer(state).id !== itemId; step++) state = correct(state)
  const item = offer(state)
  expect(item.id).toBe(itemId)
  const draft: StudyDraft = {
    id: 'e32ce587-30bc-4fdf-9358-b666ef65d031', task: { kind: 'assessment', itemId: item.id },
    itemIds: [item.id], reason: 'new_assessment', contentVersion: 2, contentRevision: studyContentRevision(item),
    minutes: 0, budget: 30, openedAt: day1, updatedAt: day1, revision: 1, step: 0, plays: 0, elapsedSeconds: 1,
    supports: {}, answers: { [item.id]: answer },
  }
  const saved = parseBackup(exportBackup({ ...state, studyDrafts: [draft] }))
  expect(saved.studyDrafts).toEqual([draft])
  expect(studyContentRevision(offer(saved))).toBe(draft.contentRevision)
  const answered = record(saved, { status: 'answered', answer: draft.answers[item.id] })
  expect(answered.placementTrack?.samples.at(-1)?.result).toBe('correct')
  expect(parseBackup(exportBackup(answered)).placementTrack).toEqual(answered.placementTrack)
})

test('rescreen preserves prior recommendation and backup history; unanswered run does not replace it', () => {
  let state = waveOneTrack(profile(), day1)
  state = correct(state)
  state = finishMiniPlacement(state, day1)
  const before = dailyPlan(state, catalog.en, day2, zone)
  const originalAt = state.placementAt
  let rescreen = rescreenPlacementTrack(state, day2)
  expect(rescreen.placementAt).toBe(originalAt)
  expect(rescreen.placementHistory).toEqual([state.placementTrack])
  expect(dailyPlan(rescreen, catalog.en, day2, zone)).toMatchObject({ kind: before.kind, lessonId: 'en.experience' })
  const item = offer(rescreen, day2)
  rescreen = record(rescreen, { status: 'unknown' }, day2)
  rescreen = finishPlacementTrack(rescreen, day2)
  expect(dailyPlan(rescreen, catalog.en, day2, zone)).toMatchObject({ kind: before.kind, lessonId: 'en.experience' })
  expect(parseBackup(exportBackup(rescreen))).toEqual(rescreen)
  expect(rescreen.placementTrack?.samples[0]?.itemId).toBe(item.id)
})

test('active assessment seconds and fixed per-day limits are independent of daily study minutes', () => {
  const nextAfterOne = (minutes: number) => {
    let state = finishMiniPlacement(beginPlacementTrack(profile({ minutes }), day1), day1)
    state = rescreenPlacementTrack(state, day2)
    const item = offer(state, day2)
    state = recordPlacementSample(state, item.id, { status: 'unknown' }, day2, zone)
    return nextPlacementItem(state, day2, zone)?.id
  }
  expect(nextAfterOne(5)).toBe(nextAfterOne(180))

  let timed = rescreenPlacementTrack(finishMiniPlacement(beginPlacementTrack(profile({ minutes: 5 }), day1), day1), day2)
  const item = offer(timed, day2)
  timed = recordPlacementSample(timed, item.id, { status: 'unknown', elapsedSeconds: 600 }, day2, zone)
  expect(timed.placementTrack?.completedAt).toBe(day2)
  expect(parseBackup(exportBackup(timed))).toEqual(timed)
})

test('priority skills influence interchangeable eligible lessons without changing the legacy order', () => {
  const speaking = catalog.en.unit.lessons.find((lesson) => lesson.speaking)!
  const other = catalog.en.unit.lessons.find((lesson) => lesson !== speaking && !lesson.speaking)!
  const eligible = [other, speaking]
  expect(rankEligibleLessons(eligible, [], [], () => 0).map(({ id }) => id)).toEqual(eligible.map(({ id }) => id))
  expect(rankEligibleLessons(eligible, ['speaking'], [], () => 0)[0].id).toBe(speaking.id)
})

test('Russian script uncertainty selects Kiril and preserves the distinctions between unknown, skipped and unavailable', () => {
  let state = legacyTrack(profile({ language: 'ru', estimate: 'A1', target: 'A1' }), day1)
  const first = offer(state).id
  state = record(state, { status: 'unknown' })
  state = record(state, { status: 'skipped' })
  state = record(state, { status: 'unavailable' })
  expect(state.placementTrack?.samples.map(({ status, result }) => [status, result])).toEqual([
    ['unknown', undefined], ['skipped', undefined], ['unavailable', undefined],
  ])
  expect(state.attempts).toEqual([])
  expect(dailyPlan(state, catalog.ru, day1, zone)).toMatchObject({ kind: 'lesson', lessonId: 'ru.cyrillic' })
  expect(() => recordPlacementSample(state, first, { status: 'unknown' }, day2, zone)).toThrow(/değişti/)
  expect(offer(state, day2).id).not.toBe(first)
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('different strengths get a harder listening sample and a separate grammar conflict sample', () => {
  let state = legacyTrack(profile(), day1)
  state = correct(state)
  state = record(state, { status: 'unknown' })
  state = correct(state)
  state = correct(state)
  expect(dailyPlan(state, catalog.en, day1, zone)).toMatchObject({ kind: 'lesson', lessonId: 'en.identity', reason: expect.stringContaining('Temel derslerden') })
  expect(nextPlacementItem(state, day1, zone)).toBeUndefined()
  expect(offer(state, day2).id).toBe('en.assess.b1.l2')
  state = correct(state, day2)
  expect(offer(state, day2).id).toBe('en.assess.b1.l3')
  state = correct(state, day2)
  expect(nextPlacementItem(state, day2, zone)).toBeUndefined()
  expect(offer(state, day3).id).toBe('en.assess.b1.g3')
  state = record(state, { status: 'answered', answer: 'I have helped at the exhibition in March.' }, day3)
  expect(offer(state, day3).id).toBe('en.assess.b1.g4')
  expect(offer(structuredClone(state), day3).id).toBe(offer(state, day3).id)
})

test('two explicit unknowns lower the initial reading demand without adding a fifth question', () => {
  let state = legacyTrack(profile(), day1)
  state = record(state, { status: 'unknown' })
  state = record(state, { status: 'unknown' })
  state = correct(state)
  expect(offer(state)).toMatchObject({ band: 'A2', id: 'en.assess.b1.r-foundation' })
  state = correct(state)
  expect(offer(state)).toBeUndefined()
  expect(state.placementTrack?.samples).toHaveLength(4)
})

test('transcript answers stay assisted and cannot qualify an upward listening sample', () => {
  let state = legacyTrack(profile(), day1)
  state = correct(state)
  state = correct(state)
  expect(() => record(state, { status: 'answered', answer: 'To change the collection time' })).toThrow(/dinle/)
  state = record(state, { status: 'answered', answer: 'To change the collection time', transcript: true })
  state = correct(state)
  const listening = placementSkills(state).find(({ skill }) => skill === 'listening')!
  expect(listening.rows[0].sample.mode).toBe('transcript')
  expect(independent(listening.rows[0].sample)).toBe(false)
  expect(offer(state, day2).id).not.toBe('en.assess.b1.l3')
})

test('advanced guided entry leaves prerequisite mastery unchanged, and empty placement falls back to teaching', () => {
  const options = { estimate: 'C1', target: 'C2', minutes: 60 } as const
  let state = legacyTrack(profile(options), day1)
  for (let count = 0; count < 4; count++) state = correct(state)
  const course = catalog.en
  const plan = dailyPlan(state, course, day1, zone)
  expect(plan).toMatchObject({ kind: 'lesson', lessonId: 'en.evidence' })
  const lesson = course.unit.lessons.find(({ id }) => id === 'en.evidence')!
  expect(isUnlocked(state, course, lesson)).toBe(true)
  for (const objective of lesson.prerequisites) {
    expect(masteryFor(state, course.unit.lessons.find((item) => item.objective.id === objective)!).status).toBe('not_assessed')
  }
  expect(lessonTasks(state, lesson).length).toBeGreaterThan(0)
  const observed = finishLesson(state, course, lesson, Object.fromEntries(lessonTasks(state, lesson).map(({ exercise }) =>
    [exercise.id, exercise.kind === 'fill' ? exercise.accepted[0] : 'synthetic response'])), day1)
  expect(observed.attempts.every(({ context }) => context === 'lesson')).toBe(true)
  expect(dailyPlan(finishMiniPlacement(legacyTrack(profile(options), day1), day1), course, day1, zone))
    .toMatchObject({ kind: 'lesson', lessonId: 'en.experience' })
})

test('workdays, early teaching, existing assessment and v4 validation preserve legacy evidence', () => {
  const course = catalog.en
  const input = profile({ days: [5, 0], minutes: 5 })
  const earlier = finishPlacement(input, course, Object.fromEntries(course.placement.map(({ exercise }) =>
    [exercise.id, exercise.kind === 'open' ? exercise.sample :
      exercise.kind === 'short' || exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted])), day1)
  expect(parseBackup(exportBackup(earlier))).toEqual(earlier)
  const state = legacyTrack(earlier, day1)
  expect(state.attempts).toEqual(earlier.attempts)
  expect(offer(state).id).toBe('en.assess.b1.g1')
  const answered = correct(state)
  expect(nextPlacementItem(answered, day1, zone)?.id).toBe('en.assess.b1.v1')
  expect(nextPlacementItem(answered, day2, zone)).toBeUndefined()
  expect(nextPlacementItem(answered, day3, zone)).toBeTruthy()
  expect(validPlacementTrack({ ...answered, profile: { ...answered.profile, language: 'ru' } })).toBe(false)
  const modified = JSON.parse(exportBackup(answered))
  modified.state.placementTrack.samples[0].result = 'incorrect'
  expect(() => parseBackup(JSON.stringify(modified))).toThrow(/kanıtı/)
})
