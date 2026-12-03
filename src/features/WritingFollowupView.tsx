import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import type { WritingPilot } from '../content/assessment/writing-pilot'
import { transferContext, writingAssistance, type writingFollowupMaterial } from '../domain/writing-followup'
import type { WritingPilotResult } from '../domain/writing-pilot'
import { writingAssistanceLabel } from '../domain/writing-pilot'
import { buildRevisionFeedbackRequest, validateRevisionFeedback, type RevisionFeedback } from '../domain/writing-revision-feedback'
import { ExerciseForm } from './ExerciseForm'
import { useStudySession } from './study-session-context'
import { chatGPTUsageUrl, useConnection } from './TutorPanel'
import { WritingAssistanceChoice } from './WritingPilotView'
import { WritingFeedbackReport } from './WritingTutor'

type Request = ReturnType<typeof buildRevisionFeedbackRequest>
type Save = (request: Request, report: RevisionFeedback) => Promise<boolean>

export function WritingFollowupView({ pilot, result, material, transfer, busy, submit, leave }: {
  pilot: WritingPilot; result: WritingPilotResult; material: NonNullable<ReturnType<typeof writingFollowupMaterial>>
  transfer: boolean; busy: boolean; submit: () => Promise<boolean>; leave: () => void
}) {
  const { draft } = useStudySession()
  return <>
    <header className="page-heading"><div><h1>{transfer ? 'Yeni bağlamda yazma' : 'Yazımı geliştir'}</h1>
      <p>{transfer ? 'Yeni duruma kendi cümlelerinle yanıt ver.' : 'İlk geri bildirimi kullanarak yeni metnini kendin yaz.'}</p>
    </div></header>
    {!transfer && <>
      <details className="surface section"><summary>İlk yazım ve geri bildirim</summary>
        <blockquote className="passage" lang={pilot.language}>{result.answer}</blockquote>
        {result.feedback && <WritingFeedbackReport pilot={pilot} feedback={result.feedback} />}
      </details>
      {(result.revisions?.length ?? 0) > 0 && <details className="surface section"><summary>Son revizyonum</summary>
        <blockquote className="passage" lang={pilot.language}>{result.revisions?.at(-1)?.answer}</blockquote>
      </details>}
    </>}
    <ExerciseForm tasks={[{ exercise: material.exercise, conceptId: pilot.id, label: material.title }]}
      language={pilot.language} busy={busy || (transfer && !writingAssistance(draft.supports))}
      submitLabel={transfer ? 'Kontrol yanıtını gönder' : 'Revizyonu gönder'} onSubmit={submit}
      beforeSubmit={transfer ? <WritingAssistanceChoice busy={busy} /> : undefined} />
    <button type="button" className="secondary" disabled={busy} onClick={leave}>Daha sonra devam et</button>
  </>
}

function RevisionTutor({ request, save, onSettings }: { request: Request; save: Save; onSettings: () => void }) {
  const { connection, unavailable, call } = useConnection()
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function review() {
    if (pending.current || !confirmed || connection?.status !== 'connected' || connection.blocked) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const { result } = z.object({ result: z.unknown() }).parse(await call(
        'suggest', { request, confirmPlanOnly: true }, controller.signal))
      if (!controller.signal.aborted) await save(request, validateRevisionFeedback(result, request))
    } catch {
      if (!controller.signal.aborted) setError('Revizyon geri bildirimi alınamadı. Metnin saklandı, bağlantıyı kontrol edip yeniden deneyebilirsin.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="section">
    {connection?.status === 'connected' && !connection.blocked ? <>
      <p>İlk yazın, geri bildirimin ve revizyonun ChatGPT’ye gönderilir. <a href={chatGPTUsageUrl} target="_blank" rel="noreferrer">ChatGPT kullanım ayarları</a></p>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
        Limit sonrası ücretli kredi kullanımını kapattım.</label>
      <div className="button-row"><button type="button" className="primary" disabled={!confirmed || busy} onClick={() => void review()}>
        {busy ? 'Revizyon değerlendiriliyor…' : 'Revizyonu AI ile değerlendir'}
      </button></div>
    </> : connection?.blocked ? <p>ChatGPT kullanım sınırına ulaşıldı. <a href={chatGPTUsageUrl} target="_blank" rel="noreferrer">Kullanımı yönet</a></p>
      : <><p>Revizyonu değerlendirmek için yerel ChatGPT bağlantısı gerekir.</p>
        <button type="button" className="secondary" onClick={onSettings}>ChatGPT bağlantı ayarlarını aç</button>
        {unavailable && <p>Bağlantıya erişilemiyor. Revizyonun cihazda saklandı.</p>}</>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function WritingFollowupHistory({ pilot, result, save, onSettings, revise, transfer, resumePhase }: {
  pilot: WritingPilot; result: WritingPilotResult; save: Save; onSettings: () => void
  revise?: () => void; transfer?: () => void; resumePhase?: 'revision' | 'transfer'
}) {
  if (!result.feedback) return null
  const control = result.transfer
  const reviewed = result.revisions?.find(({ id }) => id === control?.revisionId)?.feedback
  return <section className="section">
    <h2>Yazma revizyonu</h2>
    {result.revisions?.map((item, index) => <article className="surface section" key={item.id}>
      <h3>{index + 1}. revizyon</h3>
      <p>Yardımlı revizyon · İnceleme bekliyor</p>
      <blockquote className="passage" lang={pilot.language}>{item.answer}</blockquote>
      {item.feedback ? <>
        <h4>AI karşılaştırması</h4>
        <ul>{item.feedback.previous.map(({ index, status, quote, explanation }) => <li key={index}>
          <span lang={pilot.language}>{result.feedback!.report.corrections[index].quote}</span> · {
            { resolved: 'AI düzelmiş olarak yorumladı', persists: 'AI sorunun sürdüğünü belirtti', unclear: 'AI değişikliği doğrulayamadı' }[status]
          }{quote && <> · <span lang={pilot.language}>{quote}</span></>}<p>{explanation}</p>
        </li>)}</ul>
        {item.feedback.newIssues.length > 0 && <><h4>AI’nın işaretlediği yeni sorunlar</h4>
          <ul>{item.feedback.newIssues.map(({ quote, explanation }, i) => <li key={i}><span lang={pilot.language}>{quote}</span> · {explanation}</li>)}</ul></>}
        <h4>İletişim amacı</h4><p>{item.feedback.purpose}</p>
        <h4>Sonraki çalışma adımı</h4><p>{item.feedback.nextStep}</p>
      </> : <RevisionTutor request={buildRevisionFeedbackRequest(pilot.language, result, item)} save={save} onSettings={onSettings} />}
    </article>)}
    {control && reviewed && <article className="surface section">
      <h3>Yeni bağlamda kontrol</h3>
      <p>{transferContext(reviewed.focus).title} · {writingAssistanceLabel[control.assistance]} · İnceleme bekliyor</p>
      <blockquote className="passage" lang={pilot.language}>{control.answer}</blockquote>
    </article>}
    <div className="button-row">
      {revise && <button type="button" className="primary" onClick={revise}>
        {resumePhase === 'revision' ? 'Revizyona devam et' : 'Yazımı geliştir'}
      </button>}
      {transfer && <button type="button" className="secondary" onClick={transfer}>
        {resumePhase === 'transfer' ? 'Kontrole devam et' : 'Yeni bağlamda yaz'}
      </button>}
    </div>
  </section>
}
