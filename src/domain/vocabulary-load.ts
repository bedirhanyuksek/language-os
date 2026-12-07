import { usesShortPlacement } from './placement-state'
import { canonicalVocabularySense, supersededVocabularySuccess, vocabularyIndex, vocabularyPool } from '../content/vocabulary'
import type { Course } from '../content/schema'
import { levelSchema } from './model'
import { placementEntry } from './adaptive-placement'
import { dayMs, reviewDueAt } from './review'
import type { LearningState } from './state'
import { workingPlacement } from './working-placement'
export function vocabularyLoad(state: LearningState, course: Course, now: string, timeZone: string, remaining: number, extra = false) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' })
  const today = day.format(new Date(now))
  const seen = new Set<string>()
  const introducedToday = new Set<string>()
  for (const { context, conceptId, at } of state.attempts) {
    if (context !== 'vocabulary' || at > now) continue
    const senseId = canonicalVocabularySense(course, conceptId)
    if (!senseId || seen.has(senseId)) continue
    seen.add(senseId)
    if (day.format(new Date(at)) === today) introducedToday.add(senseId)
  }

  const cutoff = new Date(Date.parse(now) - 14 * dayMs).toISOString()
  const schedules = new Map(state.reviews.map((review) => [review.cardId, review]))
  const recent = new Map<string, 'remembered' | 'again'>()
  for (let indexInHistory = state.reviewHistory.length - 1; indexInHistory >= 0 && recent.size < 12; indexInHistory--) {
    const { cardId, mode, at, result, answer } = state.reviewHistory[indexInHistory]
    const senseId = canonicalVocabularySense(course, cardId)
    const schedule = schedules.get(cardId)
    if (mode !== 'typed' || !senseId || recent.has(senseId) || at < cutoff || at > now || !schedule ||
        Date.parse(at) - Date.parse(schedule.introducedAt) < dayMs ||
        (result === 'remembered' && supersededVocabularySuccess(course, cardId, answer))) continue
    recent.set(senseId, result)
  }
  const recalled = [...recent.values()].filter((result) => result === 'remembered').length
  const due = state.reviews.filter((card) => reviewDueAt(card) <= now)
  const failed = due.filter(({ lastResult }) => lastResult === 'again').length
  const baseline = Math.max(1, Math.floor(((extra ? remaining : state.profile.minutes) - 2) / 4))
  const performance = recent.size >= 3 && recalled / recent.size >= 0.8 ? 1
    : recent.size >= 3 && recalled / recent.size < 0.6 ? -1 : 0
  const pressure = due.length + failed
  const allowance = pressure >= Math.max(4, remaining) ? 1
    : pressure >= Math.max(3, Math.ceil(remaining / 2)) ? Math.max(1, Math.floor((baseline + performance) / 2))
      : Math.max(1, baseline + performance)
  // Within a day, reuse the schedule as feedback without ever counting exposure as recall.
  const batchSize = Math.min(Math.max(0, remaining - 2), Math.max(1, Math.floor(remaining / 4) + Math.max(0, performance)))
  // Continuation sizes one batch at a time while retaining due-date pressure and seen senses.
  const availableNew = Math.min(Math.max(0, allowance - (extra ? 0 : introducedToday.size)), batchSize)
  return { capacity: allowance, availableNew, introducedToday: introducedToday.size, remaining, batchSize, seen, performance }
}

export type VocabularyLoad = ReturnType<typeof vocabularyLoad>
export function vocabularyMinutes(cardCount: number) {
  return 2 + cardCount
}

export function selectPoolCards(state: LearningState, course: Course, now: string, load: VocabularyLoad, requested?: readonly string[]) {
  const pool = vocabularyPool(course)
  if (!pool.size || !state.placementAt || state.profile.language !== course.language || !load.availableNew) return []
  const index = vocabularyIndex(course)
  const bands = levelSchema.options
  const key = (term: string, meaning: string) => JSON.stringify([term, meaning]
    .map((value) => value.normalize('NFC').trim().toLocaleLowerCase(course.language)))
  const encountered = new Set(load.seen)
  const knownMeanings = new Set<string>()
  let demonstratedBand = -1
  for (const { cardId, introducedAt } of state.reviews) {
    if (introducedAt > now) continue
    const entry = index.get(cardId)
    if (entry) {
      encountered.add(canonicalVocabularySense(course, cardId) ?? entry.senseId)
      knownMeanings.add(key(entry.card.term, entry.card.meaning))
    }
  }
  for (const attempt of state.attempts) {
    if (attempt.context !== 'vocabulary' || attempt.at > now || attempt.evidence.outcome !== 'correct' ||
        attempt.evidence.observation !== 'controlled_production' ||
        attempt.study?.supports.some((support) => support !== 'wordInstruction')) continue
    const entry = index.get(attempt.conceptId)
    if (!entry) continue
    knownMeanings.add(key(entry.card.term, entry.card.meaning))
  }
  for (const review of state.reviewHistory) {
    if (review.mode !== 'typed' || review.result !== 'remembered' || review.at > now) continue
    const entry = index.get(review.cardId)
    if (!entry) continue
    encountered.add(canonicalVocabularySense(course, review.cardId) ?? entry.senseId)
    knownMeanings.add(key(entry.card.term, entry.card.meaning))
    if (entry.sense && !supersededVocabularySuccess(course, review.cardId, review.answer)) {
      demonstratedBand = Math.max(demonstratedBand, bands.indexOf(entry.sense.band))
    }
  }
  const placement = placementEntry(state)
  const entryBand = course.unit.lessons.find(({ id }) => id === placement?.id)?.objective.level
  const position = usesShortPlacement(state.placementTrack) ? workingPlacement(state) : undefined
  const estimate = (position?.track ? position.level : entryBand) ?? (state.profile.selfEstimateUnknown ? 'A1' : state.profile.estimate)
  const level = Math.min(bands.indexOf(state.profile.target),
    Math.max(0, Math.max(bands.indexOf(estimate), demonstratedBand) + Math.min(0, load.performance)))
  const related = (values: readonly string[], priority: readonly string[]) => values.filter((value) => priority.includes(value)).length
  const goals = state.profile.goals
  const skills = state.profile.prioritySkills ?? []
  const choices = requested ? requested.flatMap((id) => pool.get(id) ?? []) : [...pool.values()]
  const candidates = choices.filter(({ card, sense }) =>
    bands.indexOf(sense.band) <= level && !encountered.has(canonicalVocabularySense(course, card.id) ?? sense.id) &&
    !knownMeanings.has(key(card.term, card.meaning)))
  const recentContexts = state.activity.filter(({ kind, at, minutes }) => kind === 'vocabulary' && minutes > 0 && at <= now).slice(-4)
    .map(({ itemId }) => pool.get(itemId)?.sense.context)
  const recentUse = (context: string) => recentContexts.filter((value) => value === context).length
  if (!requested) candidates.sort((a, b) => bands.indexOf(b.sense.band) - bands.indexOf(a.sense.band) ||
    recentUse(a.sense.context) - recentUse(b.sense.context) ||
    related(b.sense.useSkills, skills) - related(a.sense.useSkills, skills) ||
    related(b.sense.goals, goals) - related(a.sense.goals, goals) || a.card.id.localeCompare(b.card.id))
  const selected: string[] = []
  for (const { card, sense } of candidates) {
    if (selected.length >= load.availableNew) break
    const meaning = key(card.term, card.meaning)
    const canonical = canonicalVocabularySense(course, card.id) ?? sense.id
    if (knownMeanings.has(meaning) || encountered.has(canonical)) continue
    knownMeanings.add(meaning)
    encountered.add(canonical)
    selected.push(card.id)
  }
  return selected
}

type WordActivity = 'recognize' | 'recall' | 'use'

export function focusedWordActivities(state: LearningState, course: Course, cardId: string, at: string,
  baseline: WordActivity[], pool = false): WordActivity[] {
  const index = vocabularyIndex(course)
  const sense = index.get(cardId)?.senseId ?? cardId
  const sameSense = (id: string) => (index.get(id)?.senseId ?? id) === sense
  const introduction = new Map(state.reviews.map(({ cardId, introducedAt }) => [cardId, introducedAt]))
  const typed = state.reviewHistory.filter((event) => {
    const first = introduction.get(event.cardId)
    return first && event.at <= at && event.mode === 'typed' && Date.parse(event.at) - Date.parse(first) >= dayMs
  })
  const previous = typed.filter(({ cardId }) => sameSense(cardId)).at(-1)
  if (previous?.result === 'again') return ['recognize', 'recall']
  if (previous?.result === 'remembered' && previous.cardId !== cardId) return ['recognize', 'use']
  // A short free response can follow taught context once recent spaced practice is steady.
  // This changes a practice opportunity, not the status or familiarity of the new word.
  const cutoff = new Date(Date.parse(at) - 14 * dayMs).toISOString()
  const latest = new Map(typed.filter((event) => event.at >= cutoff)
    .map((event) => [index.get(event.cardId)?.senseId ?? event.cardId, event]))
  const recent = [...latest.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4)
  if (pool && baseline.length === 2 && recent.length >= 2 && recent.every(({ result }) => result === 'remembered')) {
    return ['recognize', 'use']
  }
  return baseline
}
