import { z } from 'zod'
import { dateSchema, idSchema } from './model'

export const dayMs = 86_400_000
export const reviewScheduleSchema = z.strictObject({
  cardId: idSchema, step: z.number().int().min(0).max(4), dueAt: dateSchema, introducedAt: dateSchema,
  lastAt: dateSchema.optional(), lastResult: z.enum(['again', 'remembered']).optional(),
})
export type ReviewSchedule = z.infer<typeof reviewScheduleSchema>

export function firstReviewAt(introducedAt: string) {
  return new Date(Date.parse(introducedAt) + dayMs).toISOString()
}

/** Old untouched cards can have a same-day due date. Keep existing review outcomes and retries. */
export function reviewDueAt(card: ReviewSchedule) {
  if (card.lastAt || card.lastResult || card.step !== 0) return card.dueAt
  const earliest = firstReviewAt(card.introducedAt)
  return card.dueAt < earliest ? earliest : card.dueAt
}

const intervals = [1, 3, 7, 14, 30]

export function scheduleReview(card: ReviewSchedule, result: 'again' | 'remembered', now: string, previousMisses = 0): ReviewSchedule {
  // After repeated unsuccessful attempts, leave space to relearn the item.
  const retryInterval = [10 * 60_000, dayMs, 2 * dayMs, 4 * dayMs][Math.min(previousMisses, 3)]
  const interval = result === 'again' ? retryInterval : intervals[card.step] * dayMs
  return {
    ...card, step: result === 'again' ? 0 : Math.min(card.step + 1, intervals.length - 1),
    dueAt: new Date(Date.parse(now) + interval).toISOString(), lastAt: now, lastResult: result,
  }
}
