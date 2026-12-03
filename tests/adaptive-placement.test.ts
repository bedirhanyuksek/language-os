import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { assessmentBank, assessmentItems, routeLanguage, shortAssessmentBank, type AssessmentItem } from '../src/content/assessment/bank'
import { exerciseSchema } from '../src/content/exercise-schema'
import { catalog } from '../src/content/catalog'
import { assessmentItem, beginPlacementTrack, finishMiniPlacement, independent, nextPlacementItem, placementEntry, placementProfileEvidence,
  familiarPlacementItems, placementDraftContent, placementSkills, recordPlacementSample, shortPlacementProgress, shortPlacementStatus,
  upcomingPlacement, validPlacementTrack, rescreenPlacementTrack, finishPlacementTrack } from '../src/domain/adaptive-placement'
import { assess } from '../src/domain/assessment'
import { dailyProgram } from '../src/domain/daily-program'
import { workingPlacement } from '../src/domain/working-placement'
import { buildRoadmap } from '../src/domain/roadmap'
import { buildStudyCenter } from '../src/domain/study-center'
import { SHORT_PLACEMENT_LIMIT, shortPlacementItemAllowed } from '../src/domain/short-placement'
import { dailyPlan, finishLesson, finishPedagogy, finishPlacement, isUnlocked, lessonTasks, masteryFor, positionedReading, rankEligibleLessons } from '../src/domain/progress'
import { phaseTasks } from '../src/domain/pedagogy'
import { sampleAnswers, teachWords } from './teaching-fixture'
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

function shortRun(options: Partial<Profile>, succeeds: (item: AssessmentItem) => boolean, useUnknown = false, legacy = false) {
  let state = beginPlacementTrack(profile(options), day1)
  if (legacy) state = { ...state, placementTrack: { ...state.placementTrack!, policy: 'adaptive-v2' } }
  const questions: AssessmentItem[] = []
  while (!state.placementAt && questions.length < SHORT_PLACEMENT_LIMIT) {
    const item = offer(state)
    const earlier = questions.filter(({ skill }) => skill === item.skill)
    const level = earlier.at(-1)?.band
    expect(item.exercise?.kind).toMatch(/^(single|short|fill)$/)
    expect(questions.some((seen) => seen.id === item.id || seen.exercise?.prompt === item.exercise?.prompt ||
      Boolean(item.passage && seen.passage === item.passage))).toBe(false)
    if (level && item.band !== level) {
      const initialRows = earlier.filter(({ band }) => band === level)
      const upward = ['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(item.band) > ['A1', 'A2', 'B1', 'B2', 'C1'].indexOf(level)
      if (upward) expect(new Set(initialRows.filter(succeeds).map(({ id, family }) =>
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
    count: 18, reason: 'limit', bands: ['C1', 'C1', 'C1'], traversed: ['B1', 'B2', 'C1'], proposal: 'C1', lesson: 'en.evidence' },
  { name: 'EN B2/C1 boundary', options: { estimate: 'B2' },
    succeeds: (item: AssessmentItem) => item.band !== 'C1' || item.id === 'en.assess.adv.cg1',
    count: 12, reason: 'balanced', bands: ['B2', 'B2', 'B2'], traversed: ['B2', 'C1'], proposal: 'B2', lesson: 'en.weekend-compromise' },
  { name: 'novice RU A1', options: { language: 'ru', estimate: 'A1', target: 'B2' }, succeeds: () => false, useUnknown: true,
    count: 8, reason: 'insufficient', bands: [null, null, null], traversed: ['A1'], proposal: null, lesson: 'ru.cyrillic' },
  { name: 'strong RU B1', options: { language: 'ru', estimate: 'B1', target: 'B2' }, succeeds: () => true,
    count: 12, reason: 'balanced', bands: ['B2', 'B2', 'B2'], traversed: ['B1', 'B2'], proposal: 'B2', lesson: 'ru.handover' },
  { name: 'mixed EN', options: { estimate: 'B1' }, succeeds: (item: AssessmentItem) =>
    item.skill === 'reading' || (item.skill === 'vocabulary' && item.band === 'B1') || (item.skill === 'grammar' && item.band === 'A2'),
  count: 14, reason: 'balanced', bands: ['A2', 'B1', 'C1'], traversed: ['B1', 'B2', 'A2', 'C1'], proposal: 'A2', lesson: 'en.experience' },
  { name: 'EN with insufficient grammar at the cap', options: { estimate: 'B1' }, succeeds: (item: AssessmentItem) =>
    item.skill !== 'grammar' || item.id === 'en.assess.b1.g1' || item.id === 'en.assess.start.g1',
  count: 18, reason: 'limit', bands: [null, 'C1', 'C1'], traversed: ['B1', 'B2', 'A2', 'C1', 'A1'], proposal: null, lesson: 'en.return-process' },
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
  const withoutAnswer = workingPlacement(finishMiniPlacement(start, day1))
  expect(offer(beginPlacementTrack(profile({ target: 'A1' }), day1))).toBe(offer(start))
  for (const answered of [correct(start), record(start, { status: 'answered', answer: 'I meet the manager last Tuesday.' })]) {
    expect(offer(answered)).toMatchObject({ band: 'B1', skill: 'reading' })
    const ended = finishMiniPlacement(answered, day1)
    expect(placementEntry(ended)?.id).toBe('en.identity')
    expect(placementProfileEvidence(ended).proposal).toBeNull()
    expect(workingPlacement(ended)).toMatchObject({ level: withoutAnswer.level, source: 'estimate', gaps: [] })
    expect(shortPlacementStatus(ended.placementTrack!).reason).toBe('manual')
  }
})

test.each([
  { name: 'foundation gaps', succeeds: () => false, count: 18, path: ['B1', 'A2', 'A1'],
    bands: [null, null, null], level: 'A1', lesson: 'en.identity' },
  { name: 'mixed B1', succeeds: (item: AssessmentItem) => item.band === 'A2' ||
    (item.band === 'B1' && item.skill !== 'grammar') || ['en.assess.b1.g1', 'en.assess.b1.g6'].includes(item.id),
  count: 13, path: ['B1', 'B2', 'A2'], bands: ['A2', 'B1', 'B1'], level: 'B1', lesson: 'en.return-process' },
  { name: 'ready to study toward B2', succeeds: ({ band }: AssessmentItem) => band === 'B1', count: 12,
    path: ['B1', 'B2'], bands: ['B1', 'B1', 'B1'], level: 'B1', lesson: 'en.experience' },
  { name: 'B2 with C1 probes', succeeds: ({ band }: AssessmentItem) => band !== 'C1', count: 18,
    path: ['B1', 'B2', 'C1'], bands: ['B2', 'B2', 'B2'], level: 'B2', lesson: 'en.weekend-compromise' },
])('adapts the same B1 initial estimate for $name', ({ succeeds, count, path, bands, level, lesson }) => {
  const { state, questions } = shortRun({}, succeeds)
  expect(state.profile.estimate).toBe('B1')
  expect(questions).toHaveLength(count)
  expect([...new Set(questions.map(({ band }) => band))]).toEqual(path)
  expect(workingPlacement(state).level).toBe(level)
  expect(placementProfileEvidence(state).profiles.map(({ band }) => band)).toEqual([...bands, null, null, null])
  expect(dailyPlan(state, catalog.en, day1, zone)).toMatchObject({ lessonId: lesson })
})

test('a saved 6/8 entirely at B1 keeps B1 and targets the passive without claiming B2', () => {
  const itemIds = ['g1', 'g5', 'g6', 'r1', 'r2', 'r5', 'v1', 'v3'].map((id) => `en.assess.b1.${id}`)
  const state = finishMiniPlacement(beginPlacementTrack(profile(), day1), day1)
  const samples = itemIds.map((itemId) => {
    const exercise = assessmentItem(itemId)!.exercise!
    const wrong = itemId.endsWith('.g5') || itemId.endsWith('.v3')
    const answer = wrong ? exercise.kind === 'single' ? exercise.options.find((option) => option !== exercise.accepted)! : 'xyz' :
      sampleAnswers([{ exercise }])[exercise.id]
    const result = assess(exercise, answer, 'en').outcome as 'correct' | 'incorrect'
    return { itemId, at: day1, stage: 'mini' as const, status: 'answered' as const, timing: 'before_teaching' as const,
      mode: 'text' as const, result, answer }
  })
  const restored = parseBackup(exportBackup({ ...state, placementTrack: { ...state.placementTrack!, policy: 'adaptive-v2', samples } }))
  expect(restored.placementTrack?.samples.filter(({ result }) => result === 'correct')).toHaveLength(6)
  expect(restored.placementTrack?.samples).toEqual(samples)
  expect(workingPlacement(restored)).toMatchObject({ level: 'B1', source: 'samples' })
  expect(dailyPlan(restored, catalog.en, day1, zone)).toMatchObject({ lessonId: 'en.return-process' })

  const prior = finishMiniPlacement(beginPlacementTrack(profile({ estimate: 'A2' }), day1), day1).placementTrack!
  const a2Samples = ['g1', 'g2', 'r1', 'r2', 'v1', 'v2'].map((suffix) => {
    const itemId = `en.assess.a2.${suffix}`
    const exercise = assessmentItem(itemId)!.exercise!
    return { ...samples[0], itemId, answer: sampleAnswers([{ exercise }])[exercise.id], result: 'correct' as const }
  })
  const rescreen = parseBackup(exportBackup({ ...restored, placementHistory: [{ ...prior, samples: a2Samples }],
    placementTrack: { ...restored.placementTrack!, origin: 'existing', startedAt: day2, completedAt: day2, finishedAt: undefined,
      samples: samples.map((sample) => ({ ...sample, at: day2 })) } }))
  expect(workingPlacement(rescreen)).toMatchObject({ level: 'B1', source: 'samples', measured: { proposal: 'A2', retained: true } })
  expect(dailyPlan(rescreen, catalog.en, day2, zone)).toMatchObject({ lessonId: 'en.return-process' })
})

test('the same B1 estimate yields distinct routes, with a scoped reading task and continuity after transfer', () => {
  const course = catalog.en
  const strong = shortRun({}, ({ band }) => band !== 'C1').state
  const mixed = shortRun({}, (item) => item.skill !== 'grammar' ||
    item.id === 'en.assess.b1.g1' || item.id === 'en.assess.start.g1').state
  const weak = shortRun({}, () => false).state
  expect(workingPlacement(strong)).toMatchObject({ level: 'B2', source: 'supported' })
  expect(workingPlacement(mixed)).toMatchObject({ level: 'B1', source: 'samples', measured: { proposal: null } })
  expect(workingPlacement(weak)).toMatchObject({ level: 'A1', source: 'samples', measured: { proposal: null } })
  for (const minutes of [5, 10, 15, 30, 60]) {
    const withBudget = (state: LearningState) => ({ ...state, profile: { ...state.profile, minutes } })
    expect(dailyPlan(withBudget(strong), course, day1, zone)).toMatchObject({ lessonId: 'en.weekend-compromise' })
    expect(dailyPlan(withBudget(mixed), course, day1, zone)).toMatchObject({ lessonId: 'en.return-process' })
  }
  const reading = positionedReading(mixed, course, day1)
  expect(reading).toMatchObject({ phase: 'reading', lessonId: 'en.evidence', minutes: 2 })
  expect(dailyProgram(mixed, course, day1, zone).alternatives).toContainEqual(reading)
  expect(buildRoadmap(mixed, course).current?.id).toBe('en.return-process')
  expect(buildStudyCenter(mixed, course, day1, zone, 10).options).toEqual(expect.arrayContaining([
    expect.objectContaining({ skills: ['reading'], plan: reading }),
  ]))
  const readingLesson = course.unit.lessons.find(({ id }) => id === 'en.evidence')!
  const read = finishPedagogy(mixed, course, readingLesson, 'reading', sampleAnswers(phaseTasks(mixed, readingLesson, 'reading', day1)), day1)
  expect(read.attempts.map(({ context }) => context)).toEqual(['reading'])
  expect(isUnlocked(read, course, readingLesson)).toBe(false)
  expect(positionedReading(read, course, day1)).toBeUndefined()
  const lesson = course.unit.lessons.find(({ id }) => id === 'en.return-process')!
  const taught = finishLesson(read, course, lesson, sampleAnswers(lessonTasks(read, lesson)), day1)
  const prepared = teachWords(taught, course, lesson, day1)
  const wrote = finishLesson(prepared, course, lesson, sampleAnswers(lessonTasks(prepared, lesson)), day1)
  const transferred = finishPedagogy(wrote, course, lesson, 'transfer', sampleAnswers(phaseTasks(wrote, lesson, 'transfer', day2)), day2)
  expect(workingPlacement(transferred).gaps.some(({ lesson: id }) => id === lesson.id)).toBe(false)
  expect(isUnlocked(transferred, course, lesson)).toBe(true)
  expect(phaseTasks(transferred, lesson, 'delayed', day2)).toEqual([])
  expect(phaseTasks(transferred, lesson, 'delayed', day3).length).toBeGreaterThan(0)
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
  const olderChoice = shortAssessmentBank.find((candidate) => candidate.id !== item.id &&
    shortPlacementItemAllowed(candidate, state.profile.language) && !state.placementTrack?.samples.some(({ itemId }) => itemId === candidate.id))!
  const olderDraft: StudyDraft = { ...draft, task: { kind: 'assessment', itemId: olderChoice.id }, itemIds: [olderChoice.id], answers: {},
    contentRevision: studyContentRevision(placementDraftContent(state.placementTrack!, olderChoice)) }
  const restoredOlder = parseBackup(exportBackup({ ...state, studyDrafts: [olderDraft] }))
  expect(offer(restoredOlder, day3)).toBe(olderChoice)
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

test.each(['en', 'ru'] as const)('%s short rescreen runs on one day, rotates skills and resumes rather than archiving again', (language) => {
  const initial = finishMiniPlacement(beginPlacementTrack(profile({ language, estimate: 'B1', target: 'A1', days: [1] }), day1), day1)
  let state = rescreenPlacementTrack(initial, day2)
  expect(state.placementTrack).toMatchObject({ route: language === 'en' ? 'en-b1' : 'ru-advanced', policy: 'adaptive-v3', origin: 'existing' })
  expect(rescreenPlacementTrack(state, day2)).toBe(state)
  state = correct(state, day2)
  expect(state.placementTrack?.completedAt).toBeUndefined()
  expect(upcomingPlacement(state, day2, zone)).toBeUndefined()
  const item = offer(state, day2)
  const draft: StudyDraft = {
    id: 'e32ce587-30bc-4fdf-9358-b666ef65d031', task: { kind: 'assessment', itemId: item.id },
    itemIds: [item.id], reason: 'new_assessment', contentVersion: 2,
    contentRevision: studyContentRevision(placementDraftContent(state.placementTrack!, item)),
    minutes: 0, budget: 30, openedAt: day2, updatedAt: day2, revision: 1, step: 0, plays: 0, elapsedSeconds: 1,
    supports: {}, answers: {},
  }
  const restored = parseBackup(exportBackup({ ...state, studyDrafts: [draft] }))
  expect(rescreenPlacementTrack(restored, day3)).toBe(restored)
  expect(offer(restored, day3)).toBe(item)
  expect(restored.studyDrafts).toEqual([draft])
  expect(state.placementHistory).toEqual([initial.placementTrack])
  while (!state.placementTrack?.completedAt) state = correct(state, day2)
  expect(state.placementTrack.samples.length).toBeGreaterThanOrEqual(6)
  expect(state.placementTrack.samples.length).toBeLessThanOrEqual(SHORT_PLACEMENT_LIMIT)
  expect(new Set(state.placementTrack.samples.slice(0, 3).map(({ itemId }) => assessmentItem(itemId)?.skill)))
    .toEqual(new Set(['grammar', 'reading', 'vocabulary']))
  expect(new Set(state.placementTrack.samples.map(({ itemId }) => itemId)).size).toBe(state.placementTrack.samples.length)
  expect(state.placementTrack.samples.every(({ stage }) => stage === 'mini')).toBe(true)
  expect(placementProfileEvidence(state)).toMatchObject({ proposal: language === 'en' ? 'C1' : 'B2', resultAt: day2, retained: false })
  expect(state.placementAt).toBe(day1)
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('rescreen prioritizes novel items and keeps the previous result when stopped with too little evidence', () => {
  const { state: prior } = shortRun({ estimate: 'B1' }, () => true)
  const before = placementProfileEvidence(prior)
  let state = rescreenPlacementTrack(prior, day2)
  const familiar = familiarPlacementItems(state, state.placementTrack!)
  expect(familiar.has('en.assess.b1.g1')).toBe(true)
  expect(familiar.has(offer(state, day2).id)).toBe(false)
  state = correct(state, day2)
  expect(placementProfileEvidence(state)).toMatchObject({ proposal: before.proposal, profiles: before.profiles, resultAt: day1, retained: true })
  const closed = finishMiniPlacement(state, day2)
  expect(placementProfileEvidence(closed)).toMatchObject({ proposal: before.proposal, profiles: before.profiles, resultAt: day1, retained: true })
  expect(placementEntry(closed)).toEqual(placementEntry(prior))
})

test('rescreen can use a fresh lower-band probe when its starting band is familiar', () => {
  const { state: prior } = shortRun({ estimate: 'B1' }, ({ band }) => band === 'B1')
  const source = prior.placementTrack!
  const extraAt = '2026-11-13T15:00:00.000Z'
  const additional = shortAssessmentBank.filter((item) => shortPlacementItemAllowed(item, 'en') &&
    item.band === 'B1' && !source.samples.some(({ itemId }) => itemId === item.id))
  const archived = { ...source, origin: 'existing' as const, startedAt: extraAt, completedAt: extraAt, finishedAt: undefined,
    samples: additional.map(({ id }) => ({ itemId: id, at: extraAt, stage: 'mini' as const, status: 'unknown' as const,
      timing: 'before_teaching' as const, mode: 'none' as const })) }
  const rescreen = rescreenPlacementTrack({ ...prior, placementTrack: undefined, placementHistory: [source, archived] }, day2)
  const first = offer(rescreen, day2)
  expect(first.band).toBe('A2')
  expect(familiarPlacementItems(rescreen, rescreen.placementTrack!).has(first.id)).toBe(false)
})

test('rescreen uses the last new opening-band item without recycling previously seen questions', () => {
  const { state: prior } = shortRun({ estimate: 'A1' }, () => false)
  const opening = rescreenPlacementTrack(prior, day2)
  const item = offer(opening, day2)
  expect(familiarPlacementItems(opening, opening.placementTrack!).has(item.id)).toBe(false)
  const state = correct(opening, day2)
  expect(shortPlacementProgress(state, state.placementTrack!)).toMatchObject({ count: 1, reason: 'insufficient' })
  expect(placementProfileEvidence(state).profiles.every(({ band }) => !band)).toBe(true)
  expect(workingPlacement(state).level).toBe('A1')
})

test('a later rescreen with enough novel evidence replaces the displayed result and keeps the earlier track intact', () => {
  const { state: prior } = shortRun({ estimate: 'A1' }, ({ band }) => band === 'A1')
  expect(placementProfileEvidence(prior)).toMatchObject({ proposal: 'A1', resultAt: day1 })
  let state = rescreenPlacementTrack({ ...prior, profile: { ...prior.profile, estimate: 'B1' } }, day2)
  while (!state.placementTrack?.completedAt) state = correct(state, day2)
  expect(placementProfileEvidence(state)).toMatchObject({ proposal: 'C1', resultAt: day2, retained: false })
  expect(state.placementHistory).toEqual([prior.placementTrack])
})

test('an exhausted rescreen closes without repeating archived questions or adding confidence', () => {
  const { state: prior } = shortRun({ estimate: 'B1' }, () => true)
  const source = prior.placementTrack!
  const eligible = shortAssessmentBank.filter((item) => shortPlacementItemAllowed(item, 'en'))
  const archived = Array.from({ length: Math.ceil(eligible.length / 12) }, (_, index) => {
    const at = new Date(Date.parse(day1) + (index + 1) * 3_600_000).toISOString()
    return { ...source, origin: 'existing' as const, startedAt: at, completedAt: at, finishedAt: undefined,
      samples: eligible.slice(index * 12, (index + 1) * 12).map(({ id }) => ({
        itemId: id, at, stage: 'mini' as const, status: 'unknown' as const, timing: 'before_teaching' as const, mode: 'none' as const,
      })) }
  })
  const state = rescreenPlacementTrack({ ...prior, placementHistory: [source, ...archived], placementTrack: undefined }, day2)
  const before = placementProfileEvidence(prior)
  expect(state.placementTrack).toMatchObject({ completedAt: day2, samples: [] })
  expect(rescreenPlacementTrack(state, day3)).toBe(state)
  expect(nextPlacementItem(state, day2, zone)).toBeUndefined()
  expect(placementProfileEvidence(state)).toMatchObject({ proposal: before.proposal, profiles: before.profiles, retained: true })
  expect(shortPlacementProgress(state, state.placementTrack!).reason).toBe('insufficient')
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('short rescreen respects the cap with unresolved grammar', () => {
  const initial = finishMiniPlacement(beginPlacementTrack(profile(), day1), day1)
  let state = rescreenPlacementTrack(initial, day2)
  for (let count = 0; !state.placementTrack?.completedAt && count < SHORT_PLACEMENT_LIMIT; count++) {
    const item = offer(state, day2)
    state = item.skill !== 'grammar' || ['en.assess.b1.g1', 'en.assess.start.g1'].includes(item.id)
      ? correct(state, day2) : record(state, { status: 'unknown' }, day2)
  }
  expect(shortPlacementProgress(state, state.placementTrack!)).toEqual({ count: SHORT_PLACEMENT_LIMIT, reason: 'limit' })
  expect(nextPlacementItem(state, day2, zone)).toBeUndefined()
  expect(placementProfileEvidence(state).proposal).toBeNull()
})

test('daily supplementary assessment stays on the legacy track with the working-day and two-item rules', () => {
  const start = profile({ days: [5] })
  const course = catalog.en
  const legacy = finishPlacement(start, course, Object.fromEntries(course.placement.map(({ exercise }) => [
    exercise.id, exercise.kind === 'open' ? exercise.sample : exercise.kind === 'single' ? exercise.accepted : exercise.accepted[0],
  ])), day1)
  const daily = beginPlacementTrack(legacy, day1)
  expect(daily.placementTrack).toMatchObject({ policy: 'adaptive-v1', origin: 'existing' })
  expect(upcomingPlacement(daily, day1, zone)?.today).toBe(true)
  const answered = correct(correct(daily))
  expect(answered.placementTrack?.samples.map(({ stage }) => stage)).toEqual(['followup', 'followup'])
  expect(nextPlacementItem(answered, day1, zone)).toBeUndefined()
  expect(upcomingPlacement(answered, day1, zone)?.today).toBe(false)
  expect(parseBackup(exportBackup(answered))).toEqual(answered)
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

test('new RU A1 runs verify the weak vocabulary area instead of asking 8 reading, 3 grammar and 2 vocabulary items', () => {
  const runProfile = (legacy = false) => {
    let grammar = 0
    return shortRun({ language: 'ru', estimate: 'A1', target: 'B2' }, ({ skill, band }) =>
      skill === 'reading' ? band !== 'B2' : skill === 'grammar' && ++grammar === 2, false, legacy)
  }
  const distribution = (questions: AssessmentItem[]) => Object.fromEntries(['reading', 'grammar', 'vocabulary'].map((skill) =>
    [skill, questions.filter((item) => item.skill === skill).length]))
  const legacy = runProfile(true)
  expect(distribution(legacy.questions)).toEqual({ reading: 8, grammar: 3, vocabulary: 2 })
  expect(parseBackup(exportBackup(legacy.state))).toEqual(legacy.state)
  const run = runProfile()
  const counts = distribution(run.questions)
  expect(counts).toEqual({ reading: 6, grammar: 3, vocabulary: 3 })
  expect(run.questions.length).toBeLessThanOrEqual(SHORT_PLACEMENT_LIMIT)
  expect(placementProfileEvidence(run.state).proposal).toBeNull()
})

test('Spanish uses the short selector and requires distinct and varied evidence per skill', () => {
  const run = shortRun({ language: 'es', estimate: 'A1', target: 'B2' }, ({ band }) => band === 'A1')
  expect(run.state.placementTrack?.policy).toBe('adaptive-v3')
  expect(new Set(run.questions.map(({ skill }) => skill))).toEqual(new Set(['grammar', 'reading', 'vocabulary']))
  expect(placementProfileEvidence(run.state).profiles.map(({ band }) => band)).toEqual(['A1', 'A1', 'A1', null, null, null])
  expect(parseBackup(exportBackup(run.state))).toEqual(run.state)
})

test('a declared correct guess is recorded and excluded from independent placement', () => {
  let state = beginPlacementTrack(profile({ estimate: 'B2' }), day1)
  while (offer(state).exercise?.kind !== 'single') state = correct(state)
  const item = offer(state)
  if (item.exercise?.kind !== 'single') throw new Error('Expected a choice')
  state = record(state, { status: 'answered', answer: item.exercise.accepted, guessed: true })
  const sample = state.placementTrack!.samples.at(-1)!
  expect(sample).toMatchObject({ result: 'correct', guessed: true })
  expect(independent(sample)).toBe(false)
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

test('new reading bands require retrieval as well as recognition at B1 and above', () => {
  const { questions, state } = shortRun({ estimate: 'B2' }, (item) => item.skill === 'reading'
    ? item.exercise?.kind === 'single' : true)
  expect(questions.some(({ skill, exercise }) => skill === 'reading' && exercise?.kind === 'short')).toBe(true)
  expect(placementProfileEvidence(state).profiles.find(({ skill }) => skill === 'reading')?.band).toBeNull()
})
