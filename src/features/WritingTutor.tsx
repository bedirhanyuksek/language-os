import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import type { WritingPilot } from '../content/assessment/writing-pilot'
import { chatGPT } from '../domain/speaking'
import {
  buildWritingFeedbackRequest, validateWritingFeedback, writingFeedbackInput, type WritingFeedback,
} from '../domain/writing-feedback'
import { parseReviewFeedback, type ReviewFeedbackRecord } from '../domain/review-contract'
import type { Language } from '../domain/model'
import type { WritingPilotResult } from '../domain/writing-pilot'
import { isLocalTutorAvailable } from '../runtime'
import { chatGPTUsageUrl, useConnection } from './TutorPanel'

export type WritingFeedbackSource = NonNullable<WritingPilotResult['feedback']>['source']

export function WritingFeedbackReport({ pilot, feedback }: {
  pilot: WritingPilot; feedback: NonNullable<WritingPilotResult['feedback']>
}) {
  return <SavedReviewFeedback language={pilot.language} feedback={feedback} />
}

function SavedReviewFeedback({ language, feedback }: { language: Language; feedback: ReviewFeedbackRecord }) {
  const { source, report } = feedback
  return <section className="surface section" aria-label="Yazma geri bildirimi">
    <h2>Yazma geri bildirimi</h2>
    <p>{source === 'connected_chatgpt' ? 'ChatGPT planı üzerinden alındı' : 'Öğrencinin içe aktardığı rapor'}</p>
    <dl>{report.rubric.map(({ criterion, observation }) => <div key={criterion}><dt>{criterion}</dt><dd>{observation}</dd></div>)}</dl>
    {report.corrections.map(({ quote, correction, explanation }, index) => <p key={index}>
      <span lang={language}>{quote} → {correction}</span> · {explanation}
    </p>)}
    <h3>Revizyon adımı</h3><p>{report.revision}</p>
  </section>
}

export function WritingTutor({ pilot, result, save, onSettings }: {
  pilot: WritingPilot
  result: WritingPilotResult
  save: (report: WritingFeedback, source: WritingFeedbackSource) => Promise<boolean>
  onSettings: () => void
}) {
  const request = buildWritingFeedbackRequest(pilot.language, result)
  return <ReviewTutor language={pilot.language} feedback={result.feedback} request={request}
    prompt={writingFeedbackInput(request)} validate={(raw) => validateWritingFeedback(raw, request)} save={save} onSettings={onSettings} />
}

export function ReviewTutor({ language, request, prompt: input, validate, feedback, save, onSettings, connected = true }: {
  language: Language; request: object; prompt: object; validate: (raw: unknown) => WritingFeedback
  feedback?: ReviewFeedbackRecord; save: (report: WritingFeedback, source: WritingFeedbackSource) => Promise<boolean>
  onSettings: () => void; connected?: boolean
}) {
  const local = isLocalTutorAvailable()
  const { connection, unavailable, call } = useConnection(connected && !feedback)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const pending = useRef<AbortController>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const prompt = JSON.stringify(input, null, 2)

  async function runConnected() {
    if (!connected || !confirmed || pending.current || connection?.status !== 'connected' || connection.blocked) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const { result: raw } = z.object({ result: z.unknown() }).parse(
        await call('suggest', { request, confirmPlanOnly: true }, controller.signal),
      )
      if (!controller.signal.aborted) await save(validate(raw), 'connected_chatgpt')
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Geri bildirim alınamadı.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  async function importFeedback() {
    setError('')
    setBusy(true)
    try { await save(validate(parseReviewFeedback(imported)), 'user_imported') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Rapor kaydedilemedi.') }
    finally { setBusy(false) }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      setNotice('İstem kopyalandı. ChatGPT’de yeni bir sohbete yapıştır.')
    } catch { setNotice('Kopyalama kullanılamadı. Aşağıdaki istemi seçip kopyalayabilirsin.') }
  }

  if (feedback) return <SavedReviewFeedback language={language} feedback={feedback} />

  return <section className="surface section" aria-label="AI yazma öğretmeni">
    <h2>AI yazma öğretmeni</h2>
    <p>Gönderilecek bilgiler görev, ölçütler ve yazdığın metindir. Geri bildirim revizyon içindir.</p>
    {connected && local && !unavailable && !connection && <p role="status">ChatGPT bağlantısı kontrol ediliyor…</p>}
    {connected && local && !unavailable && connection && connection.status !== 'connected' &&
      <button type="button" className="secondary" onClick={onSettings}>ChatGPT bağlantı ayarlarını aç</button>}
    {connected && connection?.status === 'connected' && !connection.blocked && <>
      <p>Bu istek ChatGPT planını kullanır. <a href={chatGPTUsageUrl} target="_blank" rel="noreferrer">ChatGPT kullanım ayarları</a></p>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
        Limit sonrası ücretli kredi kullanımını kapattım.</label>
      <div className="button-row"><button type="button" className="primary" disabled={busy || !confirmed} onClick={() => void runConnected()}>
        {busy ? 'Geri bildirim bekleniyor…' : 'Metnimi gönder ve geri bildirimi kaydet'}
      </button></div>
    </>}
    {connection?.blocked && <p>Kullanım sınırına ulaşıldı. <a href={chatGPTUsageUrl} target="_blank" rel="noreferrer">Kullanımı yönet</a></p>}
    <details>
      <summary>ChatGPT’de aç ve raporu içe aktar</summary>
      <p>İstemi kopyala, ChatGPT’ye yapıştır ve dönen JSON raporunu buraya ekle.</p>
      <div className="button-row">
        <button type="button" className="secondary" onClick={() => void copyPrompt()}>İstemi kopyala</button>
        <a className="link-button" href={chatGPT.url} target="_blank" rel="noopener noreferrer">ChatGPT’yi aç</a>
      </div>
      {notice && <p role="status">{notice}</p>}
      <details><summary>Gönderilecek istemi göster</summary><textarea aria-label="Gönderilecek istem" value={prompt} readOnly rows={5} /></details>
      <label>JSON geri bildirim raporu<textarea rows={5} maxLength={16_000} value={imported}
        onChange={(event) => setImported(event.target.value)} /></label>
      <button type="button" className="secondary" disabled={busy || !imported.trim()} onClick={() => void importFeedback()}>Raporu doğrula ve kaydet</button>
    </details>
    {error && <p role="alert">{error}</p>}
  </section>
}
