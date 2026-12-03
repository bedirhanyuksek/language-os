import { usesShortPlacement } from './placement-state'
import { independentCorrect } from './assessment'
import { assessmentItem, familiarPlacementItems, independent, placementProfileEvidence } from './adaptive-placement'
import type { AssessmentItem } from '../content/assessment/bank'
import type { CEFRLevel, Skill } from './model'
import { shortSkillEvidence } from './short-placement'
import type { LearningState } from './state'

const levels = ['A1', 'A2', 'B1', 'B2', 'C1'] as const
type WorkingLevel = (typeof levels)[number]
export const workingLevelIndex = (level: CEFRLevel) => level === 'B2+' ? 3 : level === 'C2' ? 4 : levels.indexOf(level)
const core = new Set<Skill>(['grammar', 'vocabulary', 'reading'])

export function latestShortPlacement(state: LearningState) {
  return [state.placementTrack, ...(state.placementHistory ?? []).slice().reverse()].find((track) =>
    usesShortPlacement(track) && Boolean(track?.completedAt))
}

export function workingPlacement(state: LearningState) {
  const measured = placementProfileEvidence(state, false)
  const track = latestShortPlacement(state)
  const familiar = track && familiarPlacementItems(state, track)
  const rows = track?.samples.flatMap((sample) => {
    const item = assessmentItem(sample.itemId)
    if (!item || !core.has(item.skill) || familiar?.has(item.id) || !independent(sample) ||
      (track.origin === 'new' && sample.timing !== 'before_teaching')) return []
    return [{ item, result: sample.result }]
  }) ?? []
  const max = state.profile.language === 'es' && track?.policy === 'adaptive-v3' ? 1 : state.profile.language === 'ru' ? 3 : 4
  const estimate = state.profile.selfEstimateUnknown ? 0 : Math.min(max, workingLevelIndex(state.profile.estimate))
  const anchor = track ? { 'en-start': 0, 'en-a2': 1, 'en-b1': 2, 'en-advanced': 3,
    'ru-start': 0, 'ru-a2': 1, 'ru-advanced': 2, 'es-start': 0, 'es-medium': 1 }[track.route] : estimate
  const fresh = track ? shortSkillEvidence(track, familiar) : []
  const skills = measured.profiles.map((profile) => {
    const current = fresh.find((row) => row.skill === profile.skill)
    if (!track || !current?.band || (profile.band && workingLevelIndex(current.band) < workingLevelIndex(profile.band))) return profile
    return { ...profile, band: current.band, confidence: 'low' as const, asOf: current.rows.at(-1)?.sample.at ?? null,
      evidenceIds: current.rows.map(({ item }) => `${track.startedAt}:${item.id}`) }
  })
  const signals = levels.map((band, index) => {
    const atBand = rows.filter(({ item }) => item.band === band)
    const tested = new Set(atBand.map(({ item }) => item.skill))
    const strong = [...tested].filter((skill) => {
      const skillRows = atBand.filter(({ item }) => item.skill === skill)
      const correctRows = skillRows.filter(({ result }) => result === 'correct')
      if (track?.policy === 'adaptive-v3' && skill === 'reading' && index >= 2 &&
        !correctRows.some(({ item }) => item.exercise?.kind === 'short')) return false
      const successes = new Set(correctRows.map(({ item }) => item.family))
      return successes.size >= 2 && successes.size > skillRows.length / 2
    })
    const weak = [...tested].filter((skill) => {
      const skillRows = atBand.filter(({ item }) => item.skill === skill)
      const misses = new Set(skillRows.filter(({ result }) => result === 'incorrect').map(({ item }) => item.family))
      return misses.size >= 2 && misses.size > skillRows.filter(({ result }) => result === 'correct').length
    })
    const confirmed = fresh.filter(({ band: level }) => level && workingLevelIndex(level) >= index).length
    return { index, tested: tested.size, strong: strong.length, weak: weak.length, confirmed }
  })
  const anchorSignal = signals[anchor]
  const higher = anchorSignal.weak === 0
    ? signals.filter(({ index, confirmed }) => index > anchor && index <= max && confirmed >= 2).at(-1) : undefined
  const lower = anchorSignal.weak >= 2 && anchorSignal.strong < 2
    ? signals.filter(({ index, tested, strong }) => index < anchor && tested >= 2 && strong >= 2).at(-1) ??
      signals.find(({ index, tested }) => index < anchor && tested >= 2)
    : undefined
  const hasNewEvidence = new Set(rows.map(({ item }) => item.skill)).size >= 2
  const retained = measured.retained && measured.proposal
  const confidentAt = higher?.index ?? (anchorSignal.strong >= 2 ? anchor : 0)
  const keepPrevious = retained && workingLevelIndex(retained) >= confidentAt
  const previous = keepPrevious ? retained : !track && measured.proposal
  const level: WorkingLevel = levels[previous ? workingLevelIndex(previous) : higher?.index ?? lower?.index ?? anchor]
  const source = measured.proposal === level ? 'supported' : hasNewEvidence ? 'samples' :
    state.profile.selfEstimateUnknown ? 'foundation' : 'estimate'
  const reason = keepPrevious ? 'Önceki değerlendirmede desteklenen çalışma düzeyini şimdilik koruyoruz.' :
    higher ? 'Daha zor sorularda en az iki beceride bağımsız örnekler bu düzeyde çalışmayı destekliyor.' :
      lower ? 'Başlangıç düzeyinde birden fazla beceride zorlandın. Daha temel sorulardaki yanıtların bu başlangıca yönlendiriyor.' :
        source === 'supported' ? 'Dil bilgisi, kelime ve okuma örnekleri bu çalışma düzeyini destekliyor.' :
          source === 'samples' ? 'Bu düzeyde çalışmaya devam et. Zorlandığın konuları ayrı bir çalışmayla pekiştir.' :
            source === 'foundation' ? 'Seviyeni tanımak için kısa bir temel çalışmayla başla.' :
              'Bu geçici öneri seçtiğin seviyeye dayanıyor. İlk çalışmada yeni bir örnekle doğrula.'
  const gaps: AssessmentItem[] = (hasNewEvidence ? rows : []).filter(({ result }) => result === 'incorrect').map(({ item }) => item)
    .filter((item) => !state.attempts.some((attempt) => attempt.lessonId === item.lesson &&
      attempt.evidence.skill === item.skill && (attempt.context === 'transfer' || attempt.context === 'delayed') &&
      independentCorrect(attempt) && attempt.at > (track?.completedAt ?? '')))
  return { level, source, reason, measured, skills, track, gaps, hasNewEvidence }
}
