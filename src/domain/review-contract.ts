import { z } from 'zod'

const line = z.string().trim().min(1).max(1200)
export const reviewReferenceSchema = z.string().regex(/^[a-f0-9]{1,8}$/)
export const reviewFeedbackSchema = z.strictObject({
  version: z.literal(1),
  reference: reviewReferenceSchema,
  rubric: z.array(z.strictObject({ criterion: line, observation: line })).min(4).max(5),
  corrections: z.array(z.strictObject({ quote: z.string().min(1).max(1200), correction: line, explanation: line })).max(5),
  revision: line,
})
export const reviewFeedbackRecordSchema = z.strictObject({
  source: z.enum(['connected_chatgpt', 'user_imported']),
  report: reviewFeedbackSchema,
})
export type ReviewFeedback = z.infer<typeof reviewFeedbackSchema>
export type ReviewFeedbackRecord = z.infer<typeof reviewFeedbackRecordSchema>

export function reviewStatus(feedback?: ReviewFeedbackRecord) {
  return feedback ? 'İncelendi · Geri bildirim hazır' : 'İnceleme bekliyor'
}

export function validateReviewFeedback(raw: unknown, request: { reference: string; sentence: string }, rubric: { criterion: string }[]) {
  const report = reviewFeedbackSchema.parse(raw)
  if (report.reference !== request.reference) throw new Error('Rapor bu yazma kaydıyla eşleşmiyor.')
  const criteria = new Set(report.rubric.map(({ criterion }) => criterion))
  if (report.rubric.length !== rubric.length || !rubric.every(({ criterion }) => criteria.has(criterion))) {
    throw new Error('Rapor bu görevin rubriğinin tamamını içermiyor.')
  }
  if (report.corrections.some(({ quote }) => !quote.trim() || !request.sentence.includes(quote))) {
    throw new Error('Rapordaki bir alıntı gönderilen metinde bulunmuyor.')
  }
  return report
}

export function parseReviewFeedback(text: string) {
  if (text.length > 16_000) throw new Error('Geri bildirim raporu çok uzun.')
  const input = text.trim()
  const json = /^\x60{3}(?:json)?\r?\n([\s\S]*?)\r?\n\x60{3}$/i.exec(input)?.[1] ?? input
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('ChatGPT’nin verdiği JSON raporunun tamamını yapıştır.') }
  if (!reviewFeedbackSchema.safeParse(raw).success) throw new Error('Raporun biçimi geçersiz. ChatGPT’den istenen JSON biçimini kullanmasını iste.')
  return raw
}
