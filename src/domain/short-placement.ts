import { routeLanguage, shortAssessmentBank, type AssessmentItem } from '../content/assessment/bank'
import type { Language } from './model'
import type { PlacementSample, PlacementTrack } from './placement-state'

const coreSkills = ['grammar', 'reading', 'vocabulary'] as const
type CoreSkill = (typeof coreSkills)[number]
type Band = AssessmentItem['band']
type Evidence = { item: AssessmentItem; sample: PlacementSample }

const anchors: Partial<Record<PlacementTrack['route'], Band>> = {
  'en-start': 'A1', 'en-a2': 'A2', 'en-b1': 'B1', 'en-advanced': 'B2',
  'ru-start': 'A1', 'ru-a2': 'A2', 'ru-advanced': 'B1',
}
const bands: readonly Band[] = ['A1', 'A2', 'B1', 'B2', 'C1']
export const SHORT_PLACEMENT_LIMIT = 15
const EARLY_STOP_COUNT = 12
export const PLACEMENT_ACTIVE_BUDGET_SECONDS = 10 * 60

export function shortPlacementItemAllowed(item: AssessmentItem, language: Language) {
  return language !== 'es' && routeLanguage(item.route) === language && shortAssessmentBank.includes(item) &&
    coreSkills.some((skill) => skill === item.skill) && !item.transcript && Boolean(item.exercise && item.exercise.kind !== 'open')
}

const items = new Map(shortAssessmentBank.map((item) => [item.id, item]))
const recognition = (item: AssessmentItem) => item.exercise?.kind === 'single'

function topic(item: AssessmentItem) {
  // This lexical verb inflection and the A1 copula question share the old family label.
  return item.id === 'en.assess.start.gp1' ? 'present-lexical-agreement' : item.family
}

function evidence(track: PlacementTrack, skill: CoreSkill, band: Band) {
  const topics = new Set<string>()
  return track.samples.flatMap((sample): Evidence[] => {
    const item = items.get(sample.itemId)
    if (!item || item.skill !== skill || item.band !== band || sample.timing !== 'before_teaching' ||
      (sample.status !== 'unknown' && (sample.status !== 'answered' || sample.mode !== 'text')) ||
      topics.has(topic(item))) return []
    topics.add(topic(item))
    return [{ item, sample }]
  })
}

function supports(skill: CoreSkill, rows: Evidence[]) {
  const scored = rows.filter(({ sample }) => sample.status === 'answered')
  return scored.length >= 2 && scored.every(({ sample }) => sample.result === 'correct') &&
    (skill === 'reading' || (scored.some(({ item }) => recognition(item)) && scored.some(({ item }) => !recognition(item))))
}

export function shortSkillEvidence(track: PlacementTrack) {
  return coreSkills.map((skill) => {
    const samples = bands.map((band) => ({ band, rows: evidence(track, skill, band) }))
    const qualified = samples.filter(({ rows }) => supports(skill, rows)).at(-1)
    const conflicts = samples.filter(({ rows }) => rows.some(({ sample }) => sample.result === 'correct') &&
      rows.some(({ sample }) => sample.result === 'incorrect' || sample.status === 'unknown')).map(({ band }) => band)
    return { skill, band: qualified?.band ?? null, rows: qualified?.rows.filter(({ sample }) => sample.result === 'correct') ?? [], conflicts }
  })
}

function skillProbe(track: PlacementTrack, skill: CoreSkill, bank: readonly AssessmentItem[]) {
  const anchor = anchors[track.route]
  if (!anchor) return
  const start = bands.indexOf(anchor)
  const seen = track.samples.flatMap(({ itemId }) => items.get(itemId) ?? [])
  let index = start
  while (bands[index]) {
    const band = bands[index]
    const rows = evidence(track, skill, band)
    if (supports(skill, rows)) {
      if (index < start) return
      index++
      continue
    }
    const negatives = rows.filter(({ sample }) => sample.status === 'unknown' || sample.result === 'incorrect').length
    if (negatives >= 2) {
      if (index > start) return
      index--
      continue
    }
    // After a contradiction only a different topic that could justify a lower probe adds useful evidence.
    if (rows.length >= 3 || (rows.length >= 2 && negatives > 0 && (index === 0 || index > start))) return
    const candidates = bank.filter((item) => item.skill === skill && item.band === band &&
      !seen.some((previous) => previous.skill === skill && ((previous.band === band && topic(previous) === topic(item)) ||
        previous.exercise?.prompt === item.exercise?.prompt ||
        Boolean(item.passage && previous.passage === item.passage))))
    const correct = rows.filter(({ sample }) => sample.result === 'correct')
    const preferredRecognition = !(correct.length ? correct : rows).some(({ item }) => recognition(item))
    const preferred = candidates.filter((candidate) => skill === 'reading' || recognition(candidate) === preferredRecognition)
    // Start with a probe whose other format is available under a different topic.
    const item = (!rows.length && skill !== 'reading' ? preferred.find((candidate) => candidates.some((other) =>
      recognition(other) !== recognition(candidate) && topic(other) !== topic(candidate))) : undefined) ??
      preferred[0] ?? candidates[0]
    if (item) return { item, finishingProbe: correct.length === 1 && negatives === 0 }
    return
  }
}

export function shortPlacementStatus(track: PlacementTrack) {
  const count = track.samples.length
  if (track.samples.reduce((total, sample) => total + (sample.elapsedSeconds ?? 0), 0) >= PLACEMENT_ACTIVE_BUDGET_SECONDS) {
    return { count, reason: 'time' as const }
  }
  if (count >= SHORT_PLACEMENT_LIMIT) return { count, reason: 'limit' as const }
  const language = routeLanguage(track.route)
  const bank = shortAssessmentBank.filter((item) => shortPlacementItemAllowed(item, language))
  const order: readonly CoreSkill[] = language === 'ru' ? ['reading', 'grammar', 'vocabulary'] : coreSkills
  const last = items.get(track.samples.at(-1)?.itemId ?? '')
  const proposals = order.flatMap((skill) => {
    const probe = skillProbe(track, skill, bank)
    if (!probe) return []
    const exposures = track.samples.filter(({ itemId }) => items.get(itemId)?.skill === skill).length
    return [{ ...probe, exposures, skill }]
  })
  const unconfirmed = new Set(shortSkillEvidence(track).filter(({ band }) => band === null).map(({ skill }) => skill))
  // Reserve the last slots for unconfirmed skills or a higher band that needs just one more sample.
  const eligible = count >= EARLY_STOP_COUNT
    ? proposals.filter(({ skill, finishingProbe }) => finishingProbe || unconfirmed.has(skill))
    : proposals
  const balanced = unconfirmed.size === 0
  if (!eligible.length) return { count, reason: balanced ? 'balanced' as const : 'insufficient' as const }
  if (track.finishedAt) return { count, reason: 'manual' as const }
  const choices = eligible.filter(({ item }) => item.skill !== last?.skill && (!last || topic(item) !== topic(last)))
  const next = (choices.length ? choices : eligible).sort((a, b) => a.exposures - b.exposures)[0]
  return { count, item: next.item }
}
