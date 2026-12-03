import { z } from 'zod'
import { answerSchema, dateSchema, idSchema, levelSchema } from './model'

export const responseStatus = z.enum(['answered', 'unknown', 'skipped', 'unavailable', 'practiced'])
export const placementSampleSchema = z.strictObject({
  itemId: idSchema,
  at: dateSchema,
  elapsedSeconds: z.number().int().min(0).max(3600).optional(),
  stage: z.enum(['mini', 'followup']),
  status: responseStatus,
  guessed: z.literal(true).optional(),
  answer: answerSchema.optional(),
  result: z.enum(['correct', 'incorrect', 'review_required']).optional(),
  mode: z.enum(['text', 'audio', 'transcript', 'none']),
  timing: z.enum(['before_teaching', 'after_teaching']),
}).refine((sample) => sample.status === 'answered'
  ? Boolean(sample.answer && sample.result && sample.mode !== 'none')
  : !sample.answer && !sample.result && sample.mode === 'none')

export const placementTrackSchema = z.strictObject({
  bankVersion: z.union([z.literal(1), z.literal(2)]),
  policy: z.enum(['adaptive-v1', 'adaptive-v2', 'adaptive-v3']).optional(),
  route: z.enum(['en-start', 'en-a2', 'en-b1', 'en-advanced', 'ru-start', 'ru-a2', 'ru-advanced', 'es-start', 'es-medium']),
  origin: z.enum(['new', 'existing']),
  startedAt: dateSchema,
  targetAtStart: levelSchema,
  finishedAt: dateSchema.optional(),
  completedAt: dateSchema.optional(),
  samples: z.array(placementSampleSchema),
}).refine(({ samples }) => new Set(samples.map(({ itemId }) => itemId)).size === samples.length)

export type PlacementTrack = z.infer<typeof placementTrackSchema>
export type PlacementSample = z.infer<typeof placementSampleSchema>
export type PlacementResponse = z.infer<typeof responseStatus>

export function usesShortPlacement(track: PlacementTrack | undefined) {
  return track?.policy === 'adaptive-v2' || track?.policy === 'adaptive-v3'
}
