import { routeLanguage, shortAssessmentBank, shortAssessmentBankV3, type AssessmentItem } from '../content/assessment/bank'
import type { Language } from './model'
import type { PlacementSample, PlacementTrack } from './placement-state'

const coreSkills = ['grammar', 'reading', 'vocabulary'] as const
type CoreSkill = (typeof coreSkills)[number]
type Band = AssessmentItem['band']
type Evidence = { item: AssessmentItem; sample: PlacementSample }

const anchors: Partial<Record<PlacementTrack['route'], Band>> = {
  'en-start': 'A1', 'en-a2': 'A2', 'en-b1': 'B1', 'en-advanced': 'B2',
  'ru-start': 'A1', 'ru-a2': 'A2', 'ru-advanced': 'B1', 'es-start': 'A1', 'es-medium': 'A2',
}
const bands: readonly Band[] = ['A1', 'A2', 'B1', 'B2', 'C1']
export const SHORT_PLACEMENT_LIMIT = 18
export const PLACEMENT_ACTIVE_BUDGET_SECONDS = 10 * 60

export function shortPlacementItemAllowed(item: AssessmentItem, language: Language, policy?: PlacementTrack['policy']) {
  const enhanced = policy === 'adaptive-v3'
  const bank = enhanced ? shortAssessmentBankV3 : shortAssessmentBank
  return (enhanced || language !== 'es') && routeLanguage(item.route) === language && bank.includes(item) &&
    coreSkills.some((skill) => skill === item.skill) && !item.transcript && Boolean(item.exercise && item.exercise.kind !== 'open')
}

const items = new Map(shortAssessmentBankV3.map((item) => [item.id, item]))
const recognition = (item: AssessmentItem) => item.exercise?.kind === 'single'

function topic(item: AssessmentItem) {
  // This lexical verb inflection and the A1 copula question share the old family label.
  return item.id === 'en.assess.start.gp1' ? 'present-lexical-agreement' : item.family
}

function evidence(track: PlacementTrack, skill: CoreSkill, band: Band, familiar?: ReadonlySet<string>) {
  const topics = new Set<string>()
  return track.samples.flatMap((sample): Evidence[] => {
    const item = items.get(sample.itemId)
    if (!item || item.skill !== skill || item.band !== band || familiar?.has(item.id) ||
      (track.origin === 'new' && sample.timing !== 'before_teaching') ||
      (sample.status !== 'unknown' && (sample.status !== 'answered' || sample.mode !== 'text')) ||
      sample.guessed || topics.has(topic(item))) return []
    topics.add(topic(item))
    return [{ item, sample }]
  })
}

function needsTwoFormats(track: PlacementTrack, skill: CoreSkill, band: Band) {
  return skill !== 'reading' || track.policy === 'adaptive-v3' && bands.indexOf(band) >= bands.indexOf('B1')
}

function hasFormats(required: boolean, rows: Evidence[]) {
  return !required || (rows.some(({ item }) => recognition(item)) && rows.some(({ item }) => !recognition(item)))
}

function supports(required: boolean, rows: Evidence[]) {
  const scored = rows.filter(({ sample }) => sample.status === 'answered')
  return scored.length >= 2 && scored.every(({ sample }) => sample.result === 'correct') &&
    hasFormats(required, scored)
}

export function shortSkillEvidence(track: PlacementTrack, familiar?: ReadonlySet<string>) {
  return coreSkills.map((skill) => {
    const samples = bands.map((band) => ({ band, rows: evidence(track, skill, band, familiar) }))
    const qualified = samples.filter(({ band, rows }) => supports(needsTwoFormats(track, skill, band), rows)).at(-1)
    const conflicts = samples.filter(({ rows }) => rows.some(({ sample }) => sample.result === 'correct') &&
      rows.some(({ sample }) => sample.result === 'incorrect' || sample.status === 'unknown')).map(({ band }) => band)
    return { skill, band: qualified?.band ?? null, rows: qualified?.rows.filter(({ sample }) => sample.result === 'correct') ?? [], conflicts }
  })
}

function skillProbe(track: PlacementTrack, skill: CoreSkill, bank: readonly AssessmentItem[], familiar: ReadonlySet<string>) {
  const anchor = anchors[track.route]
  if (!anchor) return
  const start = bands.indexOf(anchor)
  const seen = track.samples.flatMap(({ itemId }) => items.get(itemId) ?? [])
  let index = start
  let direction = 0
  while (bands[index]) {
    const band = bands[index]
    const rows = evidence(track, skill, band, familiar)
    const correct = rows.filter(({ sample }) => sample.result === 'correct')
    const negatives = rows.length - correct.length
    const required = needsTwoFormats(track, skill, band)
    if (correct.length >= 2 && correct.length > negatives && hasFormats(required, correct)) {
      if (direction < 0) return
      direction = 1
      index++
      continue
    }
    const negativesNeeded = track.policy === 'adaptive-v3' && band === 'A1' && skill !== 'reading' ? 3 : 2
    if (negatives >= negativesNeeded && negatives > correct.length) {
      if (direction > 0) return
      direction = -1
      index--
      continue
    }
    const candidates = bank.filter((item) => item.skill === skill && item.band === band &&
      !familiar.has(item.id) && !seen.some((previous) => previous.id === item.id ||
        previous.exercise?.prompt === item.exercise?.prompt || Boolean(item.passage && previous.passage === item.passage) ||
        (previous.skill === skill && previous.band === band && topic(previous) === topic(item))))
    if (!candidates.length) {
      // If the opening band is exhausted or remains mixed, check the nearest lower band.
      // This probe alone cannot lower the recommended working band.
      if (index === start && direction === 0) {
        direction = -1
        index--
        continue
      }
      return
    }
    const preferred = candidates.filter((item) => !required ||
      recognition(item) !== correct.some(({ item: previous }) => recognition(previous)))
    const item = (!rows.length && required ? preferred.find((candidate) => candidates.some((other) =>
      recognition(other) !== recognition(candidate) && topic(other) !== topic(candidate))) : undefined) ??
      preferred[0] ?? candidates[0]
    return { item, confirming: correct.length === 1 }
  }
}

export function shortPlacementStatus(track: PlacementTrack, familiar: ReadonlySet<string> = new Set()) {
  const count = track.samples.length
  if (track.samples.reduce((total, sample) => total + (sample.elapsedSeconds ?? 0), 0) >= PLACEMENT_ACTIVE_BUDGET_SECONDS) {
    return { count, reason: 'time' as const }
  }
  if (count >= SHORT_PLACEMENT_LIMIT) return { count, reason: 'limit' as const }
  const language = routeLanguage(track.route)
  const enhanced = track.policy === 'adaptive-v3'
  const bank = (enhanced ? shortAssessmentBankV3 : shortAssessmentBank)
    .filter((item) => shortPlacementItemAllowed(item, language, track.policy))
  const unconfirmed = new Set(shortSkillEvidence(track, familiar).filter(({ band }) => band === null).map(({ skill }) => skill))
  const order: readonly CoreSkill[] = language === 'ru' ? ['reading', 'grammar', 'vocabulary'] : coreSkills
  const last = items.get(track.samples.at(-1)?.itemId ?? '')
  const proposals = order.flatMap((skill) => {
    const probe = skillProbe(track, skill, bank, familiar)
    if (!probe) return []
    const exposures = track.samples.filter(({ itemId }) => items.get(itemId)?.skill === skill).length
    // Limit a long upward probe when the other two skills still lack a band.
    if (enhanced && exposures >= 6 && [...unconfirmed].filter((pending) => pending !== skill).length === 2) return []
    return [{ ...probe, exposures, skill }]
  })
  if (!proposals.length) return { count, reason: unconfirmed.size ? 'insufficient' as const : 'balanced' as const }
  if (track.finishedAt) return { count, reason: 'manual' as const }
  const choices = proposals.filter(({ item }) => item.skill !== last?.skill && (!last || topic(item) !== topic(last)))
  const next = (choices.length ? choices : proposals).sort((a, b) => a.exposures - b.exposures ||
    Number(unconfirmed.has(b.skill)) - Number(unconfirmed.has(a.skill)) ||
    Number(b.confirming) - Number(a.confirming))[0]
  return { count, item: next.item }
}
