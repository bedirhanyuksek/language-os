import { z } from 'zod'
import { assessmentBank, assessmentBankVersion, assessmentItems, previousAssessmentItems, routeLanguage, type AssessmentItem, type Route } from '../content/assessment/bank'
import { assess } from './assessment'
import { answerSchema, levelSchema, skillSchema, type Answer, type CEFRLevel, type Skill } from './model'
import { usesShortPlacement, type PlacementResponse, type PlacementSample, type PlacementTrack } from './placement-state'
import { PLACEMENT_ACTIVE_BUDGET_SECONDS, SHORT_PLACEMENT_LIMIT, shortPlacementItemAllowed, shortPlacementStatus, shortSkillEvidence } from './short-placement'
import type { LearningState, Profile } from './state'
import { studyContentRevision } from './study-session'

export { PLACEMENT_ACTIVE_BUDGET_SECONDS, SHORT_PLACEMENT_LIMIT, shortPlacementStatus, shortSkillEvidence } from './short-placement'

function startRoute({ language, estimate, target, selfEstimateUnknown }: Profile): Route {
  const beginner = selfEstimateUnknown || estimate === 'A1' || target === 'A1'
  const a2 = estimate === 'A2' || target === 'A2'
  if (language === 'es') return beginner ? 'es-start' : 'es-medium'
  if (language === 'ru') return beginner ? 'ru-start' : a2 ? 'ru-a2' : 'ru-advanced'
  if (beginner) return 'en-start'
  if (a2) return 'en-a2'
  return ['B2', 'B2+', 'C1', 'C2'].includes(estimate) && ['B2', 'B2+', 'C1', 'C2'].includes(target) ? 'en-advanced' : 'en-b1'
}

function trackVersion(language: Profile['language']): PlacementTrack['bankVersion'] {
  return language === 'es' ? 1 : assessmentBankVersion
}

export function beginPlacementTrack(state: LearningState, now: string): LearningState {
  if (state.placementTrack) return state
  const profile = state.profile
  const short = !state.placementAt
  const route = startRoute(short ? { ...profile, target: profile.estimate } : profile)
  return { ...state, placementTrack: { bankVersion: short ? assessmentBankVersion : trackVersion(profile.language), route, startedAt: now, targetAtStart: profile.target,
    policy: short ? 'adaptive-v3' : 'adaptive-v1', origin: state.placementAt ? 'existing' : 'new', samples: [] } }
}

export function placementDraftContent(track: PlacementTrack, item: AssessmentItem) {
  return usesShortPlacement(track) ? [item, track.policy, track.startedAt] : item
}

export function assessmentDraftItem(track: PlacementTrack, item: AssessmentItem, revision?: string) {
  const previous = previousAssessmentItems.get(item.id)
  return previous && revision === studyContentRevision(placementDraftContent(track, previous)) ? previous : item
}

export function currentAssessmentAnswer(item: AssessmentItem, displayed: AssessmentItem, answer: Answer | undefined) {
  return displayed !== item && displayed.exercise?.kind === 'single' && item.exercise?.kind === 'single' &&
    answer === displayed.exercise.accepted ? item.exercise.accepted : answer
}

export function isShortRescreen(track: PlacementTrack | undefined) {
  return usesShortPlacement(track) && track?.origin === 'existing'
}

function placementRuns(state: LearningState) {
  return [...(state.placementHistory ?? []), ...(state.placementTrack ? [state.placementTrack] : [])]
}

export function familiarPlacementItems(state: LearningState, track: PlacementTrack) {
  const runs = placementRuns(state)
  const previous = runs.slice(0, Math.max(0, runs.indexOf(track)))
  const familiar = new Set(previous.flatMap(({ samples }) => samples.map(({ itemId }) => itemId)))
  const prompts = new Set<string>()
  const passages = new Set<string>()
  for (const id of familiar) {
    const item = assessmentItem(id)
    if (item?.exercise) prompts.add(item.exercise.prompt)
    if (item?.passage) passages.add(item.passage)
  }
  for (const item of assessmentBank) {
    if ((item.exercise && prompts.has(item.exercise.prompt)) || (item.passage && passages.has(item.passage))) familiar.add(item.id)
  }
  return familiar
}

function shortFamiliar(state: LearningState, track: PlacementTrack) {
  return isShortRescreen(track) ? familiarPlacementItems(state, track) : undefined
}

export function shortPlacementProgress(state: LearningState, track: PlacementTrack) {
  const progress = shortPlacementStatus(track, shortFamiliar(state, track))
  if (track !== state.placementTrack || track.completedAt || progress.reason === 'limit' || progress.reason === 'time') return progress
  // An active draft issued by an earlier selector keeps its original question.
  for (const draft of state.studyDrafts ?? []) {
    if (draft.task.kind !== 'assessment') continue
    const item = assessmentItem(draft.task.itemId)
    if (item && shortPlacementItemAllowed(item, state.profile.language, track.policy) && !track.samples.some(({ itemId }) => itemId === item.id) &&
      draft.contentRevision === studyContentRevision(placementDraftContent(track, item))) return { count: progress.count, item }
  }
  return progress
}

export function hasOpenPlacementDraft(state: LearningState) {
  const completedShortRuns = [...(state.placementHistory ?? []), state.placementTrack]
    .filter((track): track is PlacementTrack => usesShortPlacement(track) && Boolean(track?.completedAt))
  return (state.studyDrafts ?? []).some(({ task, contentRevision }) => {
    if (task.kind !== 'assessment') return false
    const item = assessmentItem(task.itemId)
    return !item || !completedShortRuns.some((track) => contentRevision === studyContentRevision(placementDraftContent(track, item)))
  })
}

export function rescreenPlacementTrack(state: LearningState, now: string): LearningState {
  if (!state.placementAt) throw new Error('Bu profil için yeni başlangıç taraması açılamıyor.')
  if (isShortRescreen(state.placementTrack) && !state.placementTrack?.completedAt) return state
  if (hasOpenPlacementDraft(state)) {
    throw new Error('Önce açık değerlendirme taslağını tamamla veya kapat.')
  }
  const history = [...(state.placementHistory ?? []), ...(state.placementTrack ? [state.placementTrack] : [])]
  const profile = state.profile
  const next: LearningState = { ...state, placementHistory: history, placementTrack: {
    bankVersion: assessmentBankVersion, route: startRoute({ ...profile, target: profile.estimate }),
    startedAt: now, targetAtStart: profile.target, policy: 'adaptive-v3', origin: 'existing', samples: [],
  } }
  if (shortPlacementProgress(next, next.placementTrack!).item) return next
  if (state.placementTrack?.origin === 'existing' && state.placementTrack.completedAt && !state.placementTrack.samples.length &&
    state.placementTrack.route === next.placementTrack?.route) return state
  return finishPlacementTrack(next, now)
}

const MAX_FOLLOWUP_SAMPLES = 6

const items = new Map(assessmentBank.map((item) => [item.id, item]))
export function assessmentItem(id: string) { return items.get(id) }

const postMilestoneItems = new Set([
  'en.assess.start.r2', 'en.assess.start.vr1', 'en.assess.start.gp1', 'en.assess.start.vp1',
  'en.assess.b1.vr1', 'en.assess.b1.gp1', 'en.assess.b1.r3',
  'ru.assess.a1.r2m', 'ru.assess.a1.vr1', 'ru.assess.a1.gp1', 'ru.assess.a1.vp1',
  'ru.assess.a2.r2', 'ru.assess.a2.vr1', 'ru.assess.a2.gp1', 'ru.assess.a2.vp1',
])

function neighboringRoutes(route: Route, version: PlacementTrack['bankVersion']) {
  if (version === 2) {
    const neighbors: Partial<Record<Route, Route[]>> = {
      'en-start': ['en-a2'], 'en-a2': ['en-start', 'en-b1'], 'en-b1': ['en-a2', 'en-advanced'], 'en-advanced': ['en-b1'],
      'ru-start': ['ru-a2'], 'ru-a2': ['ru-start', 'ru-advanced'], 'ru-advanced': ['ru-a2'],
    }
    return neighbors[route] ?? []
  }
  const neighbors: Record<string, string[]> = {
    'en-start': ['en-b1'], 'en-b1': ['en-start', 'en-advanced'], 'en-advanced': ['en-b1'],
    'ru-start': ['ru-a2'], 'ru-a2': ['ru-start'], 'es-start': ['es-medium'], 'es-medium': ['es-start'],
  }
  return neighbors[route] ?? []
}

export function placementRouteAllowed(track: NonNullable<LearningState['placementTrack']>, item: AssessmentItem, language: LearningState['profile']['language']) {
  if (usesShortPlacement(track)) return track.bankVersion === 2 && shortPlacementItemAllowed(item, language, track.policy)
  return assessmentItems(track.bankVersion).includes(item) && routeLanguage(item.route) === language &&
    (item.route === track.route || (track.policy === 'adaptive-v1' && neighboringRoutes(track.route, track.bankVersion).includes(item.route)))
}

function unused(state: LearningState, includeNeighbors = false) {
  const track = state.placementTrack
  const routes = track ? [track.route, ...(includeNeighbors && track.policy === 'adaptive-v1' ? neighboringRoutes(track.route, track.bankVersion) : [])] : []
  return track ? assessmentItems(track.bankVersion).filter((item) => routes.includes(item.route) &&
    (track.policy === 'adaptive-v1' || !postMilestoneItems.has(item.id)) &&
    !track.samples.some(({ itemId }) => itemId === item.id)) : []
}

function localDay(at: string, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' }).format(new Date(at))
}

function workingDay(at: string, timeZone: string, days: Profile['days']) {
  return days.includes(new Date(`${localDay(at, timeZone)}T00:00:00Z`).getUTCDay())
}

type Evidence = { sample: PlacementSample; item: AssessmentItem }
function paired(state: LearningState): Evidence[] {
  return (state.placementTrack?.samples ?? []).flatMap((sample) => {
    const item = items.get(sample.itemId)
    return item ? [{ sample, item }] : []
  })
}

export function independent(sample: PlacementSample) {
  return sample.status === 'answered' && !sample.guessed && sample.mode !== 'transcript' &&
    (sample.result === 'correct' || sample.result === 'incorrect')
}

function lowerReadingProbe(state: LearningState) {
  const samples = state.placementTrack?.samples ?? []
  return ['en.assess.b1.g1', 'en.assess.b1.v1'].every((id) =>
    samples.some(({ itemId, status }) => itemId === id && status === 'unknown'))
}

function nextMiniItem(state: LearningState, candidates = unused(state)) {
  const track = state.placementTrack
  const pairs: Partial<Record<Route, [string, string]>> = {
    'en-start': ['en.assess.start.g1', 'en.assess.start.gp1'],
    'en-a2': ['en.assess.a2.g1', 'en.assess.a2.g2'],
    'en-b1': ['en.assess.b1.g1', 'en.assess.b1.gp1'],
    'ru-start': ['ru.assess.a1.g1', track?.bankVersion === 2 ? 'ru.assess.a1.gp2' : 'ru.assess.a1.gp1'],
    'ru-a2': ['ru.assess.a2.g1', track?.bankVersion === 2 ? 'ru.assess.a2.gp2' : 'ru.assess.a2.gp1'],
    'ru-advanced': ['ru.assess.b1.g1', 'ru.assess.b1.g2'],
    'es-start': ['es.assess.start.g1', 'es.assess.start.gp1'],
    'es-medium': ['es.assess.a2.g1', 'es.assess.a2.gp1'],
  }
  if (track?.policy === 'adaptive-v1' && !track.samples.some(({ itemId }) => items.get(itemId)?.route !== track.route)) {
    const pair = pairs[track.route]
    const samples = new Map(track.samples.map((sample) => [sample.itemId, sample]))
    if (pair && pair.every((id) => samples.has(id))) {
      const strong = pair.every((id) => independent(samples.get(id)!) && samples.get(id)?.result === 'correct')
      const base = Math.min(...assessmentItems(track.bankVersion).filter((item) => item.route === track.route && item.stage === 'mini' && item.skill === 'grammar')
        .map((item) => levelSchema.options.indexOf(item.band)))
      const neighbor = unused(state, true).find((item) => item.route !== track.route && item.stage === 'mini' &&
        item.skill === 'grammar' && (strong
          ? levelSchema.options.indexOf(item.band) > base
          : levelSchema.options.indexOf(item.band) < base))
      if (neighbor) return neighbor
    }
    if (pair && pair.every((id) => samples.has(id)) && pair.some((id) => !independent(samples.get(id)!) || samples.get(id)?.result !== 'correct')) {
      const base = Math.min(...assessmentItems(track.bankVersion).filter((item) => item.route === track.route && item.stage === 'mini' && item.skill === 'grammar')
        .map((item) => levelSchema.options.indexOf(item.band)))
      const easier = unused(state, true).find((item) => item.route !== track.route && item.stage === 'mini' && item.skill === 'grammar' &&
        levelSchema.options.indexOf(item.band) < base)
      if (easier) return easier
    }
  }
  if (lowerReadingProbe(state)) {
    const hasFirstListening = state.placementTrack?.samples.some(({ itemId }) => itemId === 'en.assess.b1.l1')
    const early = candidates.find(({ id }) => id === (hasFirstListening ? 'en.assess.b1.r-foundation' : 'en.assess.b1.l1'))
    if (early) return early
  }
  return candidates.find(({ stage, id }) => stage === 'mini' &&
    (id === 'en.assess.b1.r-foundation' ? lowerReadingProbe(state) : id !== 'en.assess.b1.r1' || !lowerReadingProbe(state)))
}

function earlierAtLevel(evidence: Evidence[], item: AssessmentItem) {
  const matches = evidence.filter((row) => row.item.family === item.family && row.item.band === item.band)
  const latest = matches.at(-1)
  return matches.filter(({ sample }) => sample.timing === latest?.sample.timing)
}

function controlled(item: AssessmentItem) {
  return item.exercise?.kind === 'short' || item.exercise?.kind === 'fill'
}

function enoughTextEvidence(skill: Skill, rows: Evidence[]) {
  if (rows.some(({ sample }) => sample.result !== 'correct')) return false
  if (skill === 'reading') return new Set(rows.map(({ item }) => item.id)).size >= 2
  return (skill === 'grammar' || skill === 'vocabulary') &&
    rows.some(({ item }) => item.exercise?.kind === 'single') && rows.some(({ item }) => controlled(item))
}

export function nextPlacementItem(state: LearningState, now: string, timeZone: string) {
  const track = state.placementTrack
  if (!track || track.completedAt) return
  if (usesShortPlacement(track)) return shortPlacementProgress(state, track).item
  if (!state.placementAt) return nextMiniItem(state, unused(state))
  const candidates = unused(state, true)
  const day = localDay(now, timeZone)
  if (!workingDay(now, timeZone, state.profile.days) ||
    (track.origin === 'new' && (!track.finishedAt || day <= localDay(track.finishedAt, timeZone)))) return
  const used = track.samples.filter(({ at, stage }) => stage === 'followup' && localDay(at, timeZone) === day).length
  if (used >= 2 || track.samples.filter(({ stage }) => stage === 'followup').length >= MAX_FOLLOWUP_SAMPLES) return

  const allSamples = paired(state)
  const evidence = allSamples.filter(({ sample }) => independent(sample))
  const bank = assessmentItems(track.bankVersion)
  // The bank has no B2+ assessment tier between B2 and C1.
  const bands: readonly CEFRLevel[] = track.bankVersion === 2
    ? levelSchema.options.filter((band) => band !== 'B2+') : levelSchema.options
  const routeBase = (skill: Skill) => Math.min(...bank.filter((candidate) => candidate.route === track.route && candidate.stage === 'mini' && candidate.skill === skill &&
    (track.bankVersion === 1 || candidate.id !== 'en.assess.b1.r-foundation'))
    .map((candidate) => bands.indexOf(candidate.band)))
  const trackSamples = (skill: Skill, band: number) => allSamples.filter(({ item, sample }) => item.skill === skill &&
    bands.indexOf(item.band) === band && sample.timing === 'before_teaching')
  const followups = candidates.filter(({ id }) => id !== 'en.assess.b1.r-foundation' &&
    (id !== 'en.assess.b1.r1' || !lowerReadingProbe(state)))
  return followups.flatMap((item) => {
    const base = routeBase(item.skill)
    const bandIndex = bands.indexOf(item.band)
    if (track.bankVersion === 2 && ['grammar', 'vocabulary', 'reading'].includes(item.skill) && bandIndex !== base) {
      const rows = trackSamples(item.skill, bandIndex)
      const scored = rows.filter(({ sample }) => independent(sample))
      if (bandIndex > base) {
        const lower = trackSamples(item.skill, bandIndex - 1).filter(({ sample }) => independent(sample))
        if (!enoughTextEvidence(item.skill, lower) || enoughTextEvidence(item.skill, scored) ||
          rows.some(({ sample }) => sample.result === 'incorrect' || sample.status === 'unknown')) return []
        if (item.skill !== 'reading' && scored.some(({ item: seen }) => controlled(seen) === controlled(item))) return []
        return [{ item, priority: scored.length ? -1 : bandIndex - base - 1 }]
      }
      const needsFoundation = trackSamples(item.skill, base)
        .some(({ sample }) => sample.result === 'incorrect' || sample.status === 'unknown')
      return needsFoundation && !rows.length ? [{ item, priority: 0 }] : []
    }
    if (item.route !== track.route) {
      const baseEvidence = trackSamples(item.skill, base)
      const alreadySampledAtBand = allSamples.some(({ item: seen }) => seen.route === item.route && seen.skill === item.skill && seen.band === item.band)
      if (alreadySampledAtBand) return []
      if (bandIndex > base) {
        const readingPair = item.skill === 'reading' && new Set(baseEvidence.filter(({ sample }) => sample.result === 'correct').map(({ item: seen }) => seen.id)).size >= 2
        const productionPair = ['grammar', 'vocabulary'].includes(item.skill) &&
          baseEvidence.some(({ item: seen, sample }) => seen.exercise?.kind === 'single' && sample.result === 'correct') &&
          baseEvidence.some(({ item: seen, sample }) => ['short', 'fill'].includes(seen.exercise?.kind ?? '') && sample.result === 'correct')
        return readingPair || productionPair ? [{ item, priority: 0 }] : []
      }
      const weakerEvidence = baseEvidence.some(({ sample }) => sample.result === 'incorrect' || sample.status === 'unknown')
      return weakerEvidence ? [{ item, priority: 0 }] : []
    }
    const family = evidence.filter((row) => row.item.family === item.family)
    const atLevel = earlierAtLevel(family, item)
    const band = Math.min(...bank.filter((candidate) => candidate.route === item.route &&
      candidate.family === item.family && candidate.id !== 'en.assess.b1.r-foundation').map((candidate) => levelSchema.options.indexOf(candidate.band)))
    const higher = levelSchema.options.indexOf(item.band) > band
    if (higher) {
      const lower = family.filter((row) => levelSchema.options.indexOf(row.item.band) === band &&
        (row.sample.timing === 'after_teaching') === family.some(({ sample }) => sample.timing === 'after_teaching'))
      return lower.length >= 2 && lower.every(({ sample }) => sample.result === 'correct') ? [{ item, priority: 0 }] : []
    }
    const correct = atLevel.filter(({ sample }) => sample.result === 'correct').length
    if (atLevel.length >= 2 && (correct === 0 || correct === atLevel.length)) return []
    if (atLevel.length >= 2) return [{ item, priority: 1 }]
    if (item.skill === 'writing') return [{ item, priority: 3 }]
    if (item.skill === 'speaking') return [{ item, priority: 6 }]
    if (item.skill === 'listening' && correct) return [{ item, priority: 2 }]
    if (atLevel.length) return [{ item, priority: 3 }]
    if (allSamples.some((row) => row.item.family === item.family && row.sample.status === 'unknown')) return [{ item, priority: 3 }]
    if (allSamples.some((row) => row.item.skill === item.skill && row.item.lesson === item.lesson) &&
      (item.skill === 'grammar' || item.skill === 'vocabulary')) return [{ item, priority: 3 }]
    return [{ item, priority: item.stage === 'mini' ? 2 : 4 }]
  }).sort((a, b) => a.priority - b.priority)[0]?.item
}

export function upcomingPlacement(state: LearningState, now: string, timeZone: string) {
  if (usesShortPlacement(state.placementTrack)) return
  for (let offset = 0; offset <= 7; offset++) {
    const at = new Date(Date.parse(now) + offset * 86_400_000).toISOString()
    const item = nextPlacementItem(state, at, timeZone)
    if (item) return { item, at, today: offset === 0 }
  }
}

export function finishMiniPlacement(state: LearningState, now: string): LearningState {
  if (isShortRescreen(state.placementTrack)) return finishPlacementTrack(state, now)
  if (!state.placementTrack || state.placementTrack.origin !== 'new' || state.placementAt) return state
  return { ...state, placementAt: now, placementTrack: { ...state.placementTrack, finishedAt: now,
    ...(usesShortPlacement(state.placementTrack) && { completedAt: now }) } }
}

type Response = { status: PlacementResponse; answer?: Answer; audioPlayed?: boolean; transcript?: boolean; guessed?: boolean; elapsedSeconds?: number }
function validAnswer(exercise: NonNullable<AssessmentItem['exercise']>, answer: Answer) {
  return typeof answer === 'string' && (exercise.kind !== 'single' || exercise.options.includes(answer))
}

export function recordPlacementSample(state: LearningState, id: string, response: Response, now: string, timeZone: string): LearningState {
  const track = state.placementTrack
  const item = nextPlacementItem(state, now, timeZone)
  if (!track || !item || item.id !== id) throw new Error('Örnek değişti. Günlük planı yeniden aç.')
  const status = response.status
  if ((status === 'unavailable' && !item.transcript) || (status === 'practiced' && item.skill !== 'speaking')) {
    throw new Error('Bu seçenek bu alıştırmaya uygun değil.')
  }
  if (response.guessed && (track.policy !== 'adaptive-v3' || status !== 'answered' || item.exercise?.kind !== 'single')) {
    throw new Error('Tahmin işareti bu yanıta uygun değil.')
  }
  let scored: Pick<PlacementSample, 'answer' | 'result' | 'mode'> = { mode: 'none' }
  if (status === 'answered') {
    if (!item.exercise || (item.transcript && !response.audioPlayed && !response.transcript)) {
      throw new Error('Önce sesi dinle veya metinli çalışma seçeneğini kullan.')
    }
    const answer = answerSchema.parse(response.answer)
    if (!validAnswer(item.exercise, answer)) throw new Error('Yanıt bu örneğe uygun değil.')
    const result = assess(item.exercise, answer, state.profile.language).outcome
    if (result === 'observed') throw new Error('Değerlendirme sonucu doğrulanamadı.')
    scored = { answer, result, mode: item.transcript ? response.transcript ? 'transcript' : 'audio' : 'text' }
  }
  const practiced = state.attempts.some((attempt) => attempt.lessonId === item.lesson &&
    attempt.evidence.skill === item.skill && attempt.context !== 'placement' && attempt.context !== 'diagnostic')
  const exposed = (state.studyDrafts ?? []).some(({ task }) => 'lessonId' in task && task.lessonId === item.lesson &&
    ((task.kind === 'lesson' && item.skill === 'grammar') ||
      (task.kind === 'pedagogy' && task.phase === item.skill)))
  const timing: PlacementSample['timing'] = practiced || exposed ? 'after_teaching' : 'before_teaching'
  const stage: PlacementSample['stage'] = usesShortPlacement(track) || !state.placementAt ? 'mini' : 'followup'
  const elapsedSeconds = response.elapsedSeconds === undefined ? undefined : z.number().int().min(0).max(3600).parse(response.elapsedSeconds)
  const updatedTrack = { ...track, samples: [...track.samples, { itemId: id, at: now, stage, status, timing, elapsedSeconds, ...(response.guessed && { guessed: true as const }), ...scored }] }
  const next: LearningState = { ...state, placementTrack: updatedTrack }
  const activeSeconds = updatedTrack.samples.reduce((total, sample) => total + (sample.elapsedSeconds ?? 0), 0)
  if (activeSeconds >= PLACEMENT_ACTIVE_BUDGET_SECONDS) {
    const atEnd = stage === 'mini' ? finishMiniPlacement(next, now) : next
    return finishPlacementTrack(atEnd, now)
  }
  if (stage === 'mini' && !nextPlacementItem(next, now, timeZone)) return finishMiniPlacement(next, now)
  if (stage === 'followup' && (updatedTrack.samples.filter(({ stage: itemStage }) => itemStage === 'followup').length >= MAX_FOLLOWUP_SAMPLES ||
    !upcomingPlacement(next, now, timeZone))) return finishPlacementTrack(next, now)
  return next
}

export function finishPlacementTrack(state: LearningState, now: string): LearningState {
  const track = state.placementTrack
  if (!track || track.completedAt) return state
  return { ...state, placementTrack: { ...track, completedAt: now } }
}

const placementCore = ['grammar', 'vocabulary', 'reading'] as const
const isPlacementComplete = (track: PlacementTrack) => Boolean(track.completedAt || (track.origin === 'new' && track.finishedAt))

function placementBands(state: LearningState, track: PlacementTrack) {
  if (usesShortPlacement(track)) return shortSkillEvidence(track, shortFamiliar(state, track))
  const rows = paired({ ...state, placementTrack: track }).filter(({ sample }) =>
    independent(sample) && (track.bankVersion === 1 || sample.timing === 'before_teaching'))
  return placementCore.map((skill) => {
    const match = levelSchema.options.flatMap((band) => {
      const atBand = rows.filter(({ item }) => item.skill === skill && item.band === band)
      return enoughTextEvidence(skill, atBand) ? [{ band, rows: atBand }] : []
    }).at(-1)
    return { skill, band: match?.band ?? null, rows: match?.rows ?? [] }
  })
}

function latestSupportedPlacement(state: LearningState) {
  return placementRuns(state).reverse().find((track) => isPlacementComplete(track) &&
    placementBands(state, track).every(({ band }) => band !== null))
}

export function placementEntry(state: LearningState) {
  if (!state.placementAt) return
  const routeTrack = latestSupportedPlacement(state) ?? placementRuns(state).reverse().find((track) => isPlacementComplete(track) &&
    (track.origin === 'new' ? usesShortPlacement(track) || track.samples.length > 0 :
      !isShortRescreen(track) && track.samples.some(independent)))
  if (!routeTrack) return
  if (usesShortPlacement(routeTrack)) {
    const skills = shortSkillEvidence(routeTrack, shortFamiliar(state, routeTrack))
    const matched = skills.every(({ band }) => band !== null)
    const index = (level: CEFRLevel) => levelSchema.options.indexOf(level)
    const supported = matched ? Math.min(...skills.map(({ band }) => index(band!))) : -1
    const band = levelSchema.options[Math.min(supported, index(routeTrack.targetAtStart))]
    const reason = matched
      ? 'Dil bilgisi, kelime ve okuma örnekleri bu derse giriş için birbiriyle uyumlu.'
      : 'Bazı becerilerde kanıt sınırlı. İlk çalışma için geçici bir başlangıç dersi önerildi.'
    const routes = state.profile.language === 'ru'
      ? { A2: 'ru.weekend', B1: 'ru.service', B2: 'ru.handover' }
      : state.profile.language === 'es' ? { A2: 'es.direcciones', B1: undefined, B2: undefined, C1: undefined }
        : { A2: 'en.rebook', B1: 'en.experience', B2: 'en.uncertainty', C1: 'en.evidence' }
    const id = band === 'A2' || band === 'B1' || band === 'B2' || band === 'C1' ? routes[band] : undefined
    if (id) return { id, guidedEntry: id !== 'en.experience', reason }
    const cyrillic = skills.some(({ skill, band }) => skill === 'reading' && band)
    return { id: state.profile.language === 'ru' ? cyrillic ? 'ru.intro' : 'ru.cyrillic' : state.profile.language === 'es' ? 'es.saludos' : 'en.identity', reason }
  }
  const rows = paired({ ...state, placementTrack: routeTrack }).filter(({ sample }) =>
    routeTrack.origin === 'new' ? sample.stage === 'mini' || sample.stage === 'followup' : sample.stage === 'followup')
  const correct = (id: string) => rows.some(({ item, sample }) => item.id === id && independent(sample) && sample.result === 'correct')
  const weak = (skill: Skill) => rows.some(({ item, sample }) => item.skill === skill &&
    (sample.result === 'incorrect' || sample.status === 'unknown'))
  const skillReady = (skill: Skill) => {
    const evidence = rows.filter(({ item, sample }) => item.skill === skill && independent(sample))
    if (skill === 'reading') return new Set(evidence.filter(({ sample }) => sample.result === 'correct').map(({ item }) => item.id)).size >= 2
    const recognition = evidence.some(({ item, sample }) => item.exercise?.kind === 'single' && sample.result === 'correct')
    const production = evidence.some(({ item, sample }) => ['short', 'fill'].includes(item.exercise?.kind ?? '') && sample.result === 'correct')
    return recognition && production
  }
  const coreReady = skillReady('reading') && skillReady('grammar') && skillReady('vocabulary')
  const coreReadyAt = (band: CEFRLevel) => (['grammar', 'reading', 'vocabulary'] as const).every((skill) =>
    enoughTextEvidence(skill, rows.filter(({ item, sample }) => item.band === band && item.skill === skill &&
      independent(sample) && sample.timing === 'before_teaching')))
  const targetReaches = (band: CEFRLevel) => levelSchema.options.indexOf(routeTrack.targetAtStart) >= levelSchema.options.indexOf(band)
  const harderSkills = new Set(rows.filter(({ item, sample }) => item.route !== routeTrack.route && independent(sample) && sample.result === 'correct')
    .map(({ item }) => item.skill))
  const harderCoreReady = ['grammar', 'vocabulary', 'reading'].filter((skill) => harderSkills.has(skill as Skill)).length >= 2
  const starterReason = 'Bağımsız örnekler henüz tanışma rotasını değiştirecek kadar uyuşmuyor. Temel derslerle başla.'
  switch (routeTrack.route) {
    case 'ru-start':
      if (routeTrack.bankVersion === 2 && coreReadyAt('A2') && targetReaches('A2')) {
        return { id: 'ru.weekend', guidedEntry: true, reason: 'A2 kısa metin ve dil örnekleri tutarlı. Geçen hafta sonunu anlatan derse rehberli giriş yap.' }
      }
      return coreReady || correct('ru.assess.a1.r1') ? { id: 'ru.intro', reason: 'Kiril tabelasını ve kısa cümle yapılarını örneklerle gösterdin. Tanışmayı rehberli çalış.' }
        : { id: 'ru.cyrillic', reason: 'Kiril okuması henüz doğrulanmadı. Tanışmadan önce kısa harf ve ses çalışmasıyla başla.' }
    case 'ru-a2':
      if (routeTrack.bankVersion === 2 && coreReadyAt('A2')) {
        return { id: 'ru.weekend', guidedEntry: true, reason: 'Yön, gündelik kelimeler ve kısa metin örnekleri tutarlı. Geçen hafta sonunu anlatan derse rehberli giriş yap.' }
      }
      return weak('grammar') || weak('vocabulary') || weak('reading')
        ? { id: 'ru.cyrillic', reason: 'Bağımsız Kiril ve dil örnekleri uyuşmuyor. Kısa temel çalışmayla başla.' }
        : { id: 'ru.intro', reason: 'Kısa metin ve cümle görevleri başlangıç rotasına giriş için tutarlı.' }
    case 'ru-advanced': {
      if (coreReadyAt('B2') && targetReaches('B2')) {
        return { id: 'ru.handover', guidedEntry: true, reason: 'B2 düzeyindeki kısa metin, dil bilgisi ve kelime örnekleri tutarlı. Vardiya devri dersine rehberli giriş yap.' }
      }
      if (coreReadyAt('B1')) return { id: 'ru.service', guidedEntry: true, reason: 'B1 düzeyindeki kısa metin, dil bilgisi ve kelime örnekleri tutarlı. Hizmet aksaklığı dersine rehberli giriş yap.' }
      return { id: 'ru.intro', reason: 'Orta düzeyde rehberli giriş için örnekler henüz yeterli değil. Tanışma dersiyle başla.' }
    }
    case 'es-start': return coreReady && harderCoreReady
      ? { id: 'es.perfect', reason: 'Tanıma, hatırlama ve iki okuma örneği aynı başlangıç bandında tutarlı. Bugüne bağlı geçmiş dersine geç.' }
      : { id: 'es.saludos', reason: starterReason }
    case 'es-medium': return weak('grammar') || weak('vocabulary') || weak('reading')
      ? { id: 'es.saludos', reason: 'Örnekler geçmiş zaman veya okuma desteği gerektiğini gösterdi. Selamlaşma ve temel yapıdan başla.' }
      : { id: 'es.perfect', reason: 'İspanyolca geçmiş zaman örneklerine göre bugüne bağlı geçmiş dersinden başla.' }
    case 'en-start':
      if (routeTrack.bankVersion === 2) {
        return coreReadyAt('A2') && targetReaches('A2')
          ? { id: 'en.rebook', guidedEntry: true, reason: 'A2 kısa metin ve dil örnekleri tutarlı. Yolculuğu yeniden planlama dersine rehberli giriş yap.' }
          : { id: 'en.identity', reason: starterReason }
      }
      return coreReady && harderCoreReady
        ? { id: 'en.experience', reason: 'Tanıma, hatırlama ve iki okuma örneği aynı başlangıç bandında tutarlı. Deneyim anlatımına geç.' }
        : { id: 'en.identity', reason: starterReason }
    case 'en-a2': return coreReadyAt('A2')
      ? { id: 'en.rebook', guidedEntry: true, reason: 'A2 kısa metin ve dil örnekleri tutarlı. Yolculuğu yeniden planlama dersine rehberli giriş yap.' }
      : { id: 'en.identity', reason: starterReason }
    case 'en-advanced':
      if (routeTrack.bankVersion === 2) {
        if (coreReadyAt('C1') && targetReaches('C1')) return { id: 'en.evidence', guidedEntry: true, reason: 'C1 düzeyindeki metin ve dil örnekleri tutarlı. Kaynakları tartan derse rehberli giriş yap.' }
        if (coreReadyAt('B2')) return { id: 'en.uncertainty', guidedEntry: true, reason: 'B2 düzeyindeki kısa metin, dil bilgisi ve kelime örnekleri tutarlı. Belirsizlik dersine rehberli giriş yap.' }
        return { id: 'en.experience', reason: 'İleri rota için henüz yeterli bağımsız örnek yok. Deneyim anlatımına rehberli giriş yap.' }
      }
      return correct('en.assess.adv.r1') && correct('en.assess.adv.g1')
        ? { id: ['B2', 'B2+'].includes(routeTrack.targetAtStart) ? 'en.uncertainty' : 'en.evidence', guidedEntry: true, reason: 'Kaynak sınırını ve belirsizliği ayırdın. İleri bir kaynak dersine rehberli giriş yap; ön koşullar tamamlanmış sayılmaz.' }
        : { id: 'en.experience', reason: 'İleri kaynak ve kip kanıtı henüz uyuşmuyor. Deneyimi zamanıyla anlatan rehberli bir dersten başla.' }
    default:
      if (routeTrack.bankVersion === 2 && coreReadyAt('B1')) {
        return coreReadyAt('B2') && targetReaches('B2')
          ? { id: 'en.uncertainty', guidedEntry: true, reason: 'B2 düzeyindeki kısa metin, dil bilgisi ve kelime örnekleri tutarlı. Belirsizlik dersine rehberli giriş yap.' }
          : { id: 'en.experience', reason: 'B1 düzeyindeki dil bilgisi, kelime ve okuma örnekleri tutarlı. Deneyim anlatımıyla başla.' }
      }
      return { id: weak('grammar') || weak('vocabulary') || weak('reading') ? 'en.identity' : 'en.experience', reason: weak('grammar') || weak('vocabulary') || weak('reading')
        ? 'Zaman ayrımı, iş kalıpları veya okuma örneklerinde destek gerekiyor. Temel derslerden başla; dinlemeyi ayrı örneklerle izle.'
        : 'Deneyim anlatımına kısa rehberli giriş. İlk örnekler yazı ve konuşmayı henüz doğrulamıyor.' }
  }
}

export type ProfileEvidenceUpdate = {
  id: string
  at: string
  skill: Skill
  label: string
  outcome: string
  observation: string
  source: string
}

export function placementProfileEvidence(state: LearningState, includeUpdates = true): {
  proposal: CEFRLevel | null
  profiles: { skill: Skill; band: CEFRLevel | null; confidence: 'low' | 'medium' | null; asOf: string | null; evidenceIds: string[] }[]
  evidenceIds: string[]
  updates: ProfileEvidenceUpdate[]
  resultAt: string | null
  retained: boolean
} {
  const runs = placementRuns(state)
  const latestRun = latestSupportedPlacement(state) ?? runs.filter((run) => isPlacementComplete(run) && run.samples.some(independent)).at(-1)
  const bands = latestRun ? placementBands(state, latestRun) : []
  const profiles = skillSchema.options.map((skill) => {
    const best = bands.find((row) => row.skill === skill)
    const evidence = best?.rows ?? []
    return { skill, band: best?.band ?? null,
      confidence: evidence.length ? !usesShortPlacement(latestRun) && evidence.length >= 3 ? 'medium' as const : 'low' as const : null,
      asOf: evidence.map(({ sample }) => sample.at).sort().at(-1) ?? null,
      evidenceIds: evidence.map(({ item }) => `${latestRun?.startedAt}:${item.id}`) }
  })
  const core = profiles.filter(({ skill }) => ['reading', 'grammar', 'vocabulary'].includes(skill))
  const proposal = core.every(({ band }) => band !== null)
    ? core.map(({ band }) => levelSchema.options.indexOf(band!)).sort((a, b) => a - b).map((index) => levelSchema.options[index])[0]
    : null
  const evidenceIds = proposal ? core.flatMap(({ evidenceIds: ids }) => ids) : []
  const updates: ProfileEvidenceUpdate[] = includeUpdates ? runs.flatMap((run) => {
    const familiar = familiarPlacementItems(state, run)
    return run.samples.flatMap((sample) => {
      const item = items.get(sample.itemId)
      if (!item?.exercise) return []
      return [{ id: `${run.startedAt}:${sample.itemId}`, at: sample.at, skill: item.skill, label: item.focus, outcome: sample.result ?? sample.status,
        observation: item.exercise.kind === 'single' ? 'recognition' : item.exercise.kind === 'open' ? 'free_production' : 'controlled_production',
        source: sample.mode === 'transcript' ? 'transcript_assisted' : sample.mode === 'audio' ? 'audio_sample' :
          sample.guessed ? 'declared_guess' : sample.mode === 'text' ? familiar.has(item.id) ? 'familiar_sample' : 'independent_adaptive_sample' :
            sample.status === 'practiced' ? 'unscored_practice' : 'no_answer' }]
    })
  }) : []
  for (const attempt of includeUpdates ? state.attempts.filter(({ context }) => context === 'transfer' || context === 'delayed') : []) {
    if (attempt.study?.supports.some((support) => support !== 'instruction' && support !== 'wordInstruction')) continue
    updates.push({ id: attempt.id, at: attempt.at, skill: attempt.evidence.skill, label: attempt.conceptId,
      outcome: attempt.evidence.outcome, observation: attempt.evidence.observation,
      source: attempt.study ? 'independent_daily_transfer' : 'support_source_unknown' })
  }
  return { proposal, profiles, evidenceIds, updates: updates.sort((a, b) => a.at.localeCompare(b.at)),
    resultAt: latestRun?.completedAt ?? latestRun?.finishedAt ?? null,
    retained: proposal !== null && latestRun !== state.placementTrack }
}

export function placementSkills(state: LearningState) {
  const evidence = paired(state)
  const remaining = state.placementTrack?.completedAt || usesShortPlacement(state.placementTrack) ? [] : unused(state)
  return skillSchema.options.map((skill) => ({
    skill, rows: evidence.filter(({ item }) => item.skill === skill),
    pending: remaining.some((item) => item.skill === skill),
  }))
}

export function validPlacementTrack(state: LearningState) {
  const track = state.placementTrack
  if (!track) return true
  if (routeLanguage(track.route) !== state.profile.language ||
    !assessmentItems(track.bankVersion).some(({ route }) => route === track.route) ||
    (track.bankVersion === 2 && state.profile.language === 'es' && track.policy !== 'adaptive-v3') ||
    (track.origin === 'new' && ((track.finishedAt ?? null) !== state.placementAt || state.attempts.some(({ context }) => context === 'placement'))) ||
    (track.origin === 'existing' && (!state.placementAt || (track.finishedAt && track.finishedAt < track.startedAt))) ||
    (track.completedAt && track.completedAt < track.startedAt)) return false
  const activeSeconds = track.samples.reduce((total, sample) => total + (sample.elapsedSeconds ?? 0), 0)
  if (activeSeconds >= PLACEMENT_ACTIVE_BUDGET_SECONDS && !track.completedAt) return false
  if (usesShortPlacement(track) && (track.bankVersion !== 2 ||
    track.samples.length > SHORT_PLACEMENT_LIMIT ||
    (track.origin === 'new' ? track.completedAt !== track.finishedAt : Boolean(track.finishedAt)) ||
    track.samples.some(({ stage }) => stage !== 'mini'))) return false
  return track.samples.every((sample) => {
    const item = items.get(sample.itemId)
    const routeAllowed = item && placementRouteAllowed(track, item, state.profile.language)
    if (!routeAllowed || !item) return false
    return sample.at >= track.startedAt &&
      (sample.stage !== 'mini' || ((usesShortPlacement(track) || (track.origin === 'new' && item.stage === 'mini')) &&
        (!track.finishedAt || sample.at <= track.finishedAt))) &&
      (sample.stage !== 'followup' || Boolean(state.placementAt && sample.at >= state.placementAt)) &&
      (!track.completedAt || sample.at <= track.completedAt) &&
      (sample.status !== 'unavailable' || Boolean(item.transcript)) &&
      (sample.status !== 'practiced' || item.skill === 'speaking') &&
      (!sample.guessed || (track.policy === 'adaptive-v3' && sample.status === 'answered' && item.exercise?.kind === 'single')) &&
      (sample.status !== 'answered' || Boolean(sample.answer &&
        (item.transcript ? sample.mode === 'audio' || sample.mode === 'transcript' : sample.mode === 'text') &&
        [item.exercise, previousAssessmentItems.get(item.id)?.exercise].some((exercise) =>
          exercise && validAnswer(exercise, sample.answer!) &&
          assess(exercise, sample.answer!, state.profile.language).outcome === sample.result)))
  })
}
