import { reviewStatus } from '../domain/review-contract'
import type { WritingPilot } from '../content/assessment/writing-pilot'
import { writingAssistance, writingAssistanceLabel, type WritingPilotResult } from '../domain/writing-pilot'
import { ExerciseForm } from './ExerciseForm'
import { useStudySession } from './study-session-context'
import { WritingTutor, type WritingFeedbackSource } from './WritingTutor'
import type { WritingFeedback } from '../domain/writing-feedback'
import type { ReactNode } from 'react'

function WritingCriteria({ rubric }: { rubric: WritingPilot['rubric'] }) {
  return <details className="surface section">
    <summary>Yazma değerlendirme ölçütleri</summary>
    <ul>{rubric.map(({ criterion, example }) => <li key={criterion}><strong>{criterion}</strong> · {example}</li>)}</ul>
  </details>
}

export function WritingPilotView({ pilot, busy, submit, leave }: {
  pilot: WritingPilot
  busy: boolean
  submit: () => Promise<boolean>
  leave: () => void
}) {
  const { draft } = useStudySession()
  const assistance = writingAssistance(draft.supports)
  return <>
    <header className="page-heading"><div>
      <p className="eyebrow">{pilot.band} görev · Yazma</p>
      <h1>Yazma değerlendirmesi</h1>
    </div></header>
    <WritingCriteria rubric={pilot.rubric} />
    <ExerciseForm tasks={[{ exercise: pilot.exercise, conceptId: pilot.id, label: pilot.title }]}
      language={pilot.language} busy={busy || !assistance} submitLabel="Metni gönder" onSubmit={submit}
      beforeSubmit={<WritingAssistanceChoice busy={busy} />} />
    <div className="button-row">
      <button type="button" className="secondary" disabled={busy} onClick={leave}>Daha sonra devam et</button>
    </div>
  </>
}

export function WritingAssistanceChoice({ busy }: { busy: boolean }) {
  const { draft, change } = useStudySession()
  const assistance = writingAssistance(draft.supports)
  return <fieldset className="exercise">
    <legend>Yazarken yardım aldın mı?</legend>
    <p>Çeviri, yazım düzeltmesi, örnek metin veya bir kişiden destek kullandıysan belirt. Bu bilgi kendi beyanına dayanır.</p>
    <div className="options">
      <label><input type="radio" name="writing-assistance" checked={assistance === 'independent'} disabled={busy}
        onChange={() => change({ supports: { writingIndependent: true, writingAssisted: false } })} />Yardım almadım</label>
      <label><input type="radio" name="writing-assistance" checked={assistance === 'assisted'} disabled={busy}
        onChange={() => change({ supports: { writingIndependent: false, writingAssisted: true } })} />Yardım aldım</label>
    </div>
  </fieldset>
}

export function WritingPilotResults({ pilot, result, back, onDaily, dailyLabel, saveFeedback, onSettings, followups }: {
  pilot: WritingPilot
  result: WritingPilotResult
  back: () => void
  onDaily: () => void
  dailyLabel: string
  saveFeedback: (report: WritingFeedback, source: WritingFeedbackSource) => Promise<boolean>
  onSettings: () => void
  followups?: ReactNode
}) {
  return <>
    <header className="page-heading"><div>
      <p className="eyebrow">{writingAssistanceLabel[result.assistance]}</p>
      <h1>{reviewStatus(result.feedback)}</h1>
      <p>{result.feedback ? 'Metnin ve revizyon önerin bu cihazda saklandı. Geri bildirim beceri puanı üretmez.' :
        'Metnin bu cihazda saklandı. İncelemeyi daha sonra isteyebilirsin.'}</p>
    </div></header>
    <section className="surface section">
      <h2>{pilot.title}</h2>
      <blockquote className="passage" lang={pilot.language}>{result.answer}</blockquote>
    </section>
    <WritingCriteria rubric={pilot.rubric} />
    <details className="surface section">
      <summary>Örnek metni göster</summary>
      <blockquote lang={pilot.language}>{pilot.exercise.sample}</blockquote>
      <p>{pilot.exercise.explanation}</p>
    </details>
    <WritingTutor pilot={pilot} result={result} save={saveFeedback} onSettings={onSettings} />
    {followups}
    <div className="button-row">
      <button type="button" className="primary" onClick={onDaily}>{dailyLabel}</button>
      <button type="button" className="secondary" onClick={back}>Gelişimime dön</button>
    </div>
  </>
}
