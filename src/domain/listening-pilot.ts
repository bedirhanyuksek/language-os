import { z } from 'zod'
import { listeningPilotFor, type ListeningPilot } from '../content/assessment/listening-pilot'
import { assess } from './assessment'
import { dateSchema, idSchema, type Answer } from './model'
import type { LearningState } from './state'
import { studyContentRevision, type StudyDraft } from './study-session'

export const listeningPilotResultSchema = z.strictObject({
  pilotId: idSchema,
  at: dateSchema,
  mode: z.enum(['audio', 'transcript', 'familiar']),
  plays: z.number().int().nonnegative(),
  answers: z.array(z.strictObject({
    itemId: idSchema, answer: z.string().min(1), outcome: z.enum(['correct', 'incorrect']),
  })).length(2),
}).refine(({ mode, plays }) => mode === 'transcript' || plays > 0)

export type ListeningPilotResult = z.infer<typeof listeningPilotResultSchema>

export function listeningPilotMode(pilot: ListeningPilot, state: LearningState, draft: StudyDraft) {
  if (draft.supports['opened:transcript'] || draft.supports.transcript) return 'transcript'
  if ([...(state.placementHistory ?? []), state.placementTrack].some((run) =>
    run?.samples.some(({ itemId }) => itemId === pilot.sourceId)) ||
    state.studyDrafts?.some(({ task, plays, supports }) => task.kind === 'assessment' &&
      task.itemId === pilot.sourceId && (plays > 0 || supports.transcript || supports['opened:transcript']))) return 'familiar'
  return 'audio'
}

export function finishListeningPilot(state: LearningState, draft: StudyDraft, answers: Record<string, Answer>, now: string): LearningState {
  const pilot = listeningPilotFor(state.profile.language)
  if (!state.placementAt || state.listeningPilot || !pilot || draft.task.kind !== 'listening-pilot' ||
    draft.task.pilotId !== pilot.id || draft.contentRevision !== studyContentRevision(pilot)) {
    throw new Error('Dinleme değerlendirmesi değişti veya tamamlandı.')
  }
  const mode = listeningPilotMode(pilot, state, draft)
  if (mode !== 'transcript' && draft.plays < 1) throw new Error('Önce kaydın tamamını dinle.')
  const results = pilot.questions.map(({ exercise }) => {
    const answer = answers[exercise.id]
    if (typeof answer !== 'string' || !exercise.options.includes(answer)) throw new Error('Her soru için bir seçenek işaretle.')
    return { itemId: exercise.id, answer, outcome: assess(exercise, answer, pilot.language).outcome }
  })
  const listeningPilot = listeningPilotResultSchema.parse({ pilotId: pilot.id, mode, plays: draft.plays, answers: results, at: now })
  return { ...state, listeningPilot }
}

export function validListeningPilot(state: LearningState) {
  const result = state.listeningPilot
  if (!result) return true
  const pilot = listeningPilotFor(state.profile.language)
  return Boolean(state.placementAt && result.at >= state.placementAt && pilot && result.pilotId === pilot.id &&
    pilot.questions.every(({ exercise }, index) => {
      const row = result.answers[index]
      return row.itemId === exercise.id && exercise.options.includes(row.answer) &&
        assess(exercise, row.answer, pilot.language).outcome === row.outcome
    }))
}

export const listeningPilotModeLabel = {
  audio: 'Bağımsız dinleme', transcript: 'Transkript yardımıyla', familiar: 'Daha önce karşılaşılan kayıt',
} satisfies Record<ListeningPilotResult['mode'], string>
