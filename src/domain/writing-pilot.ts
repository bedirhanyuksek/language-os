import { z } from 'zod'
import { writingPilotFor } from '../content/assessment/writing-pilot'
import { assess } from './assessment'
import { dateSchema, idSchema } from './model'
import type { LearningState } from './state'
import { studyContentRevision, type StudyDraft } from './study-session'
import { buildWritingFeedbackRequest, validateWritingFeedback, writingFeedbackRecordSchema } from './writing-feedback'
import { isCopiedTransfer, writingAssistance, writingRevisionSchema, writingTextEvidenceSchema, writingTransferSchema } from './writing-followup'
import { buildRevisionFeedbackRequest, validateRevisionFeedback } from './writing-revision-feedback'

export const writingPilotResultSchema = z.strictObject({
  pilotId: idSchema,
  at: dateSchema,
  answer: z.string().trim().min(1).max(2000),
  assistance: z.enum(['independent', 'assisted']),
  evidence: writingTextEvidenceSchema,
  feedback: writingFeedbackRecordSchema.optional(),
  revisions: z.array(writingRevisionSchema).optional(),
  transfer: writingTransferSchema.optional(),
})

export type WritingPilotResult = z.infer<typeof writingPilotResultSchema>

export const writingAssistanceLabel = {
  independent: 'Bağımsız yazma beyanı',
  assisted: 'Yardım alındığı beyan edildi',
} satisfies Record<WritingPilotResult['assistance'], string>

export { writingAssistance } from './writing-followup'

export function finishWritingPilot(state: LearningState, draft: StudyDraft, now: string): LearningState {
  const pilot = writingPilotFor(state.profile.language)
  if (!state.placementAt || state.writingPilot || !pilot || draft.task.kind !== 'writing-pilot' ||
    draft.task.pilotId !== pilot.id || draft.contentRevision !== studyContentRevision(pilot) ||
    draft.itemIds.length !== 1 || draft.itemIds[0] !== pilot.exercise.id) {
    throw new Error('Yazma değerlendirmesi değişti veya tamamlandı.')
  }
  const assistance = writingAssistance(draft.supports)
  if (!assistance) throw new Error('Yazarken yardım alıp almadığını belirt.')
  const answer = draft.answers[pilot.exercise.id]
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('Önce yazma yanıtını tamamla.')
  const writingPilot = writingPilotResultSchema.parse({ pilotId: pilot.id, at: now, answer, assistance,
    evidence: assess(pilot.exercise, answer, pilot.language) })
  return { ...state, writingPilot }
}

export function validWritingPilot(state: LearningState) {
  const result = state.writingPilot
  if (!result) return true
  const language = state.profile.language
  if (language === 'es' || !state.placementAt || result.at < state.placementAt ||
    result.pilotId !== writingPilotFor(language)?.id) return false
  if (result.feedback) {
    try { validateWritingFeedback(result.feedback.report, buildWritingFeedbackRequest(language, result)) } catch { return false }
  }
  const revisions = result.revisions ?? []
  const ids = new Set(revisions.map(({ id }) => id))
  if (ids.size !== revisions.length || (revisions.length && !result.feedback)) return false
  for (const [index, revision] of revisions.entries()) {
    const previous = revisions[index - 1]
    if (revision.at < (previous?.at ?? result.at) || (previous && !previous.feedback)) return false
    if (revision.feedback) {
      try { validateRevisionFeedback(revision.feedback, buildRevisionFeedbackRequest(language, result, revision)) } catch { return false }
    }
  }
  if (result.transfer) {
    const parent = revisions.find(({ id }) => id === result.transfer?.revisionId)
    if (!parent?.feedback || result.transfer.at < (revisions.at(-1)?.at ?? result.at) ||
      ids.has(result.transfer.id) || isCopiedTransfer(result, result.transfer.answer)) return false
  }
  return true
}
