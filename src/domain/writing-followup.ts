import { z } from 'zod'
import { writingPilotFor, type WritingPilot } from '../content/assessment/writing-pilot'
import { assess } from './assessment'
import { dateSchema, evidenceSchema } from './model'
import type { LearningState } from './state'
import { studyContentRevision, type StudyDraft, type StudyTask } from './study-session'
import { revisionFeedbackSchema, type RevisionFocus } from './writing-revision-feedback'
import type { WritingPilotResult } from './writing-pilot'

export const writingTextEvidenceSchema = evidenceSchema.extend({
  skill: z.literal('writing'), observation: z.literal('free_production'), source: z.literal('learner_text'),
  outcome: z.literal('review_required'), confidence: z.literal('low'),
})
const writingSample = z.strictObject({
  id: z.uuid(), at: dateSchema, answer: z.string().trim().min(1).max(2000), evidence: writingTextEvidenceSchema,
})
export const writingRevisionSchema = writingSample.extend({
  assistance: z.literal('assisted'), feedback: revisionFeedbackSchema.optional(),
})
export const writingTransferSchema = writingSample.extend({
  revisionId: z.uuid(), assistance: z.enum(['independent', 'assisted']),
})
export type WritingFollowupTask = Extract<StudyTask, { kind: 'writing-followup' }>

export function writingAssistance(supports: StudyDraft['supports']): 'independent' | 'assisted' | undefined {
  const independent = Boolean(supports.writingIndependent)
  const assisted = Boolean(supports.writingAssisted)
  if (independent === assisted) return
  return independent ? 'independent' : 'assisted'
}

const contexts: Record<RevisionFocus, { title: string; prompt: string }> = {
  'en-alternative': { title: 'Kulüp odası için seçenek', prompt:
    'Okul kulübünün çalışma odası salı günü bakımda. Kulüp grubuna İngilizce kısa bir not yaz. Toplantı için başka bir yer ve belirli bir saat öner.' },
  'en-reason': { title: 'Kütüphaneye teslim notu', prompt:
    'Bir kütüphane kitabını bugün teslim etmek üzereydin, ancak iade kutusu kapalı. Kütüphane görevlisine İngilizce kısa bir mesaj yaz. Gecikmenin nedenini ve kitabı ne zaman getireceğini açıkla.' },
  'ru-details': { title: 'Kurs buluşması için not', prompt:
    'Sınıf arkadaşına Rusça kısa bir mesaj yaz. Kurs buluşmasının gününü, saatini ve yerini bildir. İki veya üç kısa cümle kullan.' },
  'ru-sentences': { title: 'Kısa durum mesajı', prompt:
    'Ev arkadaşına Rusça iki kısa cümle yaz. Şu anda kütüphanede olduğunu ve saat altıda evde olacağını bildir.' },
}

export function transferContext(focus: RevisionFocus) {
  return contexts[focus]
}

export function nextWritingFollowup(record: WritingPilotResult, phase: WritingFollowupTask['phase']): WritingFollowupTask | undefined {
  if (!record.feedback || record.transfer) return
  const last = record.revisions?.at(-1)
  if (phase === 'transfer' ? !last?.feedback : last && !last.feedback) return
  return { kind: 'writing-followup', phase, pilotId: record.pilotId, anchor: last?.id ?? record.pilotId }
}

export function writingFollowupMaterial(pilot: WritingPilot, record: WritingPilotResult, task: WritingFollowupTask) {
  if (!record.feedback || record.pilotId !== pilot.id || task.pilotId !== pilot.id) return
  const revision = record.revisions?.find(({ id }) => id === task.anchor)
  const focus = revision?.feedback?.focus
  if (task.phase === 'revision' ? nextWritingFollowup(record, 'revision')?.anchor !== task.anchor : record.transfer || !focus) return
  const context = task.phase === 'transfer' && focus ? transferContext(focus) : { title: 'Yazını yeniden yaz', prompt: pilot.exercise.prompt }
  const exercise = { ...pilot.exercise, id: `${pilot.id}.${task.phase}`, prompt: context.prompt, sample: '', explanation: '' }
  const revisionKey = studyContentRevision([task.pilotId, task.phase, task.anchor, record.at, record.answer,
    task.phase === 'revision' ? record.feedback.report : focus, exercise, pilot.rubric])
  return { title: context.title, exercise, revision: revisionKey }
}

function normalizeCopy(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function isCopiedTransfer(record: WritingPilotResult, answer: string) {
  const used = [record.answer, ...(record.revisions ?? []).map((item) => item.answer)]
  const candidate = normalizeCopy(answer)
  return Boolean(candidate && used.some((prior) => {
    const earlier = normalizeCopy(prior)
    return earlier && (earlier.includes(candidate) || candidate.includes(earlier))
  }))
}

export function finishWritingFollowup(state: LearningState, draft: StudyDraft, now: string): LearningState {
  const record = state.writingPilot
  const pilot = writingPilotFor(state.profile.language)
  const task = draft.task
  if (!record || !pilot || task.kind !== 'writing-followup') throw new Error('Yazma görevi bulunamadı.')
  const material = writingFollowupMaterial(pilot, record, task)
  if (!material || material.revision !== draft.contentRevision || draft.itemIds.length !== 1 || draft.itemIds[0] !== material.exercise.id) {
    throw new Error('Yazma görevi değişti veya tamamlandı.')
  }
  const answer = draft.answers[material.exercise.id]
  if (typeof answer !== 'string' || !answer.trim()) throw new Error('Önce yazma yanıtını tamamla.')
  const sample = { id: draft.id, at: now, answer, evidence: assess(material.exercise, answer, pilot.language) }
  if (task.phase === 'revision') {
    if (answer.trim() === (record.revisions?.at(-1)?.answer ?? record.answer)) throw new Error('Revizyonunu göndermek için metninde bir değişiklik yap.')
    const revision = writingRevisionSchema.parse({ ...sample, assistance: 'assisted' })
    return { ...state, writingPilot: { ...record, revisions: [...(record.revisions ?? []), revision] } }
  }
  if (isCopiedTransfer(record, answer)) throw new Error('Yeni duruma uygun kendi metnini yaz. Önceki yanıtı tekrar gönderemezsin.')
  const assistance = writingAssistance(draft.supports)
  if (!assistance) throw new Error('Yazarken yardım alıp almadığını belirt.')
  const transfer = writingTransferSchema.parse({ ...sample, revisionId: task.anchor, assistance })
  return { ...state, writingPilot: { ...record, transfer } }
}
