import { vocabularyIndex, vocabularyPool } from '../content/vocabulary'
import type { Course } from '../content/schema'
import { levelSchema } from './model'
import { placementEntry } from './adaptive-placement'
import { dayMs } from './review'
import type { LearningState } from './state'
export function vocabularyLoad(state: LearningState, course: Course, now: string, timeZone: string, remaining: number, extra = false) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' })
  const today = day.format(new Date(now))
  const index = vocabularyIndex(course)
  const seen = new Set<string>()
  const introducedToday = new Set<string>()
  for (const { context, conceptId, at } of state.attempts) {
    if (context !== 'vocabulary' || at > now) continue
    const senseId = index.get(conceptId)?.senseId
    if (!senseId || seen.has(senseId)) continue
    seen.add(senseId)
    if (day.format(new Date(at)) === today) introducedToday.add(senseId)
  }

  const cutoff = new Date(Date.parse(now) - 14 * dayMs).toISOString()
  const schedules = new Map(state.reviews.map((review) => [review.cardId, review]))
  const recent = new Map<string, 'remembered' | 'again'>()
  for (let indexInHistory = state.reviewHistory.length - 1; indexInHistory >= 0 && recent.size < 12; indexInHistory--) {
    const { cardId, mode, at, result } = state.reviewHistory[indexInHistory]
    const senseId = index.get(cardId)?.senseId
    const schedule = schedules.get(cardId)
    if (mode !== 'typed' || !senseId || recent.has(senseId) || at < cutoff || at > now || !schedule ||
        Date.parse(at) - Date.parse(schedule.introducedAt) < dayMs) continue
    recent.set(senseId, result)
  }
  const recalled = [...recent.values()].filter((result) => result === 'remembered').length
  const due = state.reviews.filter(({ dueAt }) => dueAt <= now)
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
      encountered.add(entry.senseId)
      if (pool.has(cardId)) knownMeanings.add(key(entry.card.term, entry.card.meaning))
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
    encountered.add(entry.senseId)
    knownMeanings.add(key(entry.card.term, entry.card.meaning))
    if (entry.sense) demonstratedBand = Math.max(demonstratedBand, bands.indexOf(entry.sense.band))
  }
  const placement = placementEntry(state)
  const entryBand = course.unit.lessons.find(({ id }) => id === placement?.id)?.objective.level
  const estimate = entryBand ?? (state.profile.selfEstimateUnknown ? 'A1' : state.profile.estimate)
  const level = Math.min(bands.indexOf(state.profile.target),
    Math.max(0, Math.max(bands.indexOf(estimate), demonstratedBand) + Math.min(0, load.performance)))
  const related = (values: readonly string[], priority: readonly string[]) => values.filter((value) => priority.includes(value)).length
  const goals = state.profile.goals
  const skills = state.profile.prioritySkills ?? []
  const choices = requested ? requested.flatMap((id) => pool.get(id) ?? []) : [...pool.values()]
  const candidates = choices.filter(({ card, sense }) =>
    bands.indexOf(sense.band) <= level && !encountered.has(sense.id) && !knownMeanings.has(key(card.term, card.meaning)))
  if (!requested) candidates.sort((a, b) => bands.indexOf(b.sense.band) - bands.indexOf(a.sense.band) ||
    related(b.sense.useSkills, skills) - related(a.sense.useSkills, skills) ||
    related(b.sense.goals, goals) - related(a.sense.goals, goals) || a.card.id.localeCompare(b.card.id))
  const selected: string[] = []
  for (const { card } of candidates) {
    if (selected.length >= load.availableNew) break
    const meaning = key(card.term, card.meaning)
    if (knownMeanings.has(meaning)) continue
    knownMeanings.add(meaning)
    selected.push(card.id)
  }
  return selected
}
