import { expect, test } from 'vitest'
import { scheduleReview } from '../src/domain/review'

const start = Date.parse('2026-11-16T10:00:00Z')
const dayLength = 86_400_000
const date = (offset: number) => new Date(start + offset * dayLength).toISOString()

test('failure spacing preserves the failed result and a later correct recall restarts at step one', () => {
  let review = { cardId: 'en.test.word', step: 3, dueAt: date(0), introducedAt: date(-60) }
  for (const [previousMisses, delay] of [600_000, dayLength, 2 * dayLength, 4 * dayLength].entries()) {
    const now = review.dueAt
    review = scheduleReview(review, 'again', now, previousMisses)
    expect(review).toMatchObject({ step: 0, lastResult: 'again', dueAt: new Date(Date.parse(now) + delay).toISOString() })
  }
  const recovered = scheduleReview(review, 'remembered', date(10))
  expect(recovered).toMatchObject({ step: 1, lastResult: 'remembered', dueAt: date(11) })
})
