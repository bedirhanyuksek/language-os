import type { ListeningPilot } from '../content/assessment/listening-pilot'
import { listeningPilotModeLabel, type ListeningPilotResult } from '../domain/listening-pilot'
import type { Answer } from '../domain/model'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'
import { useStudySession } from './study-session-context'

export function ListeningPilotView({ pilot, familiar, busy, submit, leave }: {
  pilot: ListeningPilot
  familiar: boolean
  busy: boolean
  submit: (answers: Record<string, Answer>) => Promise<boolean>
  leave: () => void
}) {
  const { draft, change, snapshot } = useStudySession()
  const transcript = draft.supports.transcript || draft.supports['opened:transcript']
  const ready = transcript || draft.plays > 0
  return <>
    <header className="page-heading"><div>
      <p className="eyebrow">{pilot.band} görev · Dinleme</p>
      <h1>Dinleme değerlendirmesi</h1>
      <p>Kayıt bitince iki soru açılır. Kaydı istediğin kadar yeniden dinleyebilirsin.</p>
    </div></header>
    <section className="surface section">
      <h2>{pilot.title}</h2>
      <AudioPlayer audio={pilot.audio} text={pilot.transcript} label="Pilot ses kaydını dinle" requireFullPlayback
        onEnd={() => change({ plays: snapshot().plays + 1, supports: { audioUnavailable: false } })}
        onUnavailable={() => change({ supports: { audioUnavailable: true } })} />
      {draft.plays > 0 && <p>Tamamlanan dinleme: {draft.plays}</p>}
      {familiar && !transcript && <p>Bu kayıt önceki taramanda yer aldı. Sonuç, daha önce karşılaşılan bir kayıt olarak saklanacak.</p>}
      {transcript ? <>
        <p>Yanıtların transkript yardımıyla verilen çalışma olarak kaydedilecek.</p>
        <blockquote lang={pilot.language}>{pilot.transcript}</blockquote>
      </> : <button type="button" className="link-button" disabled={busy}
        onClick={() => change({ supports: { transcript: true } })}>Transkriptle çalışmaya geç</button>}
    </section>
    {ready && <ExerciseForm language={pilot.language} busy={busy} submitLabel="Yanıtları değerlendir"
      tasks={pilot.questions.map(({ label, exercise }) => ({ label, exercise, conceptId: pilot.id }))}
      onSubmit={submit} />}
    <div className="button-row">
      <button type="button" className="secondary" disabled={busy} onClick={leave}>Şimdilik geç</button>
    </div>
  </>
}

export function ListeningPilotResults({ pilot, result, back }: {
  pilot: ListeningPilot; result: ListeningPilotResult; back: () => void
}) {
  const correct = result.answers.filter(({ outcome }) => outcome === 'correct').length
  return <>
    <header className="page-heading"><div>
      <p className="eyebrow">{listeningPilotModeLabel[result.mode]} · Sentetik ses</p>
      <h1>Dinleme sonucu</h1>
      <p>1 kayıt · {correct}/{result.answers.length} doğru · {result.plays} tamamlanan dinleme</p>
      <p>Seviye tahmini için farklı kayıtlardan daha fazla örnek gerekiyor.</p>
    </div></header>
    <details className="surface section">
      <summary>Transkripti ve açıklamaları göster</summary>
      <blockquote lang={pilot.language}>{pilot.transcript}</blockquote>
      {pilot.questions.map(({ label, exercise }, index) => <article className="feedback" key={exercise.id}>
        <h2>{label}</h2>
        <p>{result.answers[index].outcome === 'correct' ? 'Yanıt doğru' : 'Ek pratik gerekiyor'}</p>
        <p><strong>Yanıtın</strong> · {result.answers[index].answer}</p>
        <p><strong>Beklenen yanıt</strong> · {exercise.accepted}</p>
        <p>{exercise.explanation}</p>
      </article>)}
    </details>
    <button type="button" className="secondary" onClick={back}>Gelişimime dön</button>
  </>
}
