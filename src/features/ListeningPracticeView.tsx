import { localTtsClip, localTtsLabel } from '../content/local-tts'
import type { ListeningSource } from '../content/assessment/listening-practice'
import { listeningResultLabel, listeningStageLabel, type ListeningPracticeResult } from '../domain/listening-practice'
import type { Answer } from '../domain/model'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'
import { useStudySession } from './study-session-context'

function attribution(source: ListeningSource) {
  const local = localTtsClip(source.audio, source.transcript)
  if (local) return <p><small>Yeniden oynatma kaydı · Yerel sentetik ses · {' '}
    <a href={local.model.source} target="_blank" rel="noreferrer">{localTtsLabel(local.model.id)}</a> · Model lisansı {local.model.license}
  </small></p>
  if (!source.recording) return null
  if (source.audio.synthetic) return <p><small>{source.recording.credit} · {source.audio.license}</small></p>
  return <p><small>İnsan sesi · Canlandırılmış diyalog · ABD İngilizcesi · {' '}
    <a href={source.audio.source} target="_blank" rel="noreferrer">{source.recording.credit}</a> · {' '}
    {source.recording.permission && <a href={source.recording.permission} target="_blank" rel="noreferrer">Kullanım izni</a>}
  </small></p>
}

const focusName = { main: 'Ana fikir', detail: 'Ayrıntı', inference: 'Çıkarım' }

export function ListeningPracticeView({ source, stage, familiar, busy, submit, defer }: {
  source: ListeningSource; stage: ListeningPracticeResult['stage']; familiar: boolean; busy: boolean
  submit: (answers: Record<string, Answer>) => Promise<boolean>; defer: () => void
}) {
  const { draft, change, snapshot } = useStudySession()
  const first = source.items[0].exercise.id
  const index = draft.answers[first] === undefined || draft.step === 0 ? 0 : source.decision && draft.step === 2 ? 2 : 1
  const decisionStep = index === 2 && source.decision
  const item = source.items[Math.min(1, index)]
  const exercise = decisionStep || item.exercise
  const final = source.decision ? index === 2 : index === 1
  const hintKey = `listeningHint:${item.exercise.id}`
  const transcript = draft.supports.transcript
  return <>
    <header className="page-heading"><div><p className="eyebrow">{source.band} görev · Dinleme</p>
      <h1>{listeningStageLabel[stage]}</h1><p>{source.scene}</p></div></header>
    <section className="surface section">
      <AudioPlayer audio={source.audio} text={source.transcript} label="Dinleme kaydı" requireFullPlayback
        onStart={() => { if (!snapshot().supports.audioStarted) change({ supports: { audioStarted: true } }) }}
        onEnd={() => change({ plays: snapshot().plays + 1, supports: { audioUnavailable: false } })}
        onUnavailable={() => change({ supports: { audioUnavailable: true } })} />
      {source.recording && !source.audio.synthetic && <p><small>İnsan sesi · Canlandırılmış diyalog · ABD İngilizcesi</small></p>}
      {draft.plays > 0 && <p>Tamamlanan dinleme: {draft.plays}. İstersen kaydı yeniden dinle.</p>}
      {familiar && <p>Bu kayıtla daha önce karşılaştın. Bu çalışma yeni kaynak kanıtı olarak sayılmayacak.</p>}
      {transcript ? <><p>Yanıtların metin desteğiyle saklanacak.</p><blockquote lang={source.language}>{source.transcript.split('\n').map((line) => <p key={line}>{line}</p>)}</blockquote></>
        : <button className="link-button" disabled={busy} onClick={() => change({ supports: { transcript: true } })}>Metinle çalışmaya geç</button>}
    </section>
    {(draft.plays > 0 || transcript) && <section className="section">
      <p>Soru {index + 1} / {source.decision ? 3 : 2}</p>
      {!decisionStep && (draft.supports[hintKey] ? <p className="notice">{item.cue}</p>
        : <button className="link-button" disabled={busy} onClick={() => change({ supports: { [hintKey]: true } })}>Dinleme ipucu al</button>)}
      <ExerciseForm key={exercise.id} tasks={[{ conceptId: source.id, label: decisionStep ? 'İletişim kararı' : focusName[item.focus], exercise }]}
        language={source.language} busy={busy} submitLabel={final ? 'Dinlemeyi değerlendir' : 'Sonraki soruya geç'}
        onSubmit={async (answers) => {
          const all = { ...snapshot().answers, ...answers }
          if (!final) {
            change({ answers: all, step: index + 1 })
            return true
          }
          return submit(all)
        }} />
    </section>}
    <button className="secondary" disabled={busy} onClick={defer}>Dinlemeyi bugünlük ertele</button>
  </>
}

export function ListeningPracticeResults({ source, result }: { source: ListeningSource; result: ListeningPracticeResult }) {
  const missed = result.answers.findIndex(({ outcome }) => outcome === 'incorrect')
  return <>
    <header className="page-heading"><div><p className="eyebrow">{listeningStageLabel[result.stage]}</p>
      <h1>Dinleme sonucu</h1>
      <p>{listeningResultLabel(result)} · {result.answers.filter(({ outcome }) => outcome === 'correct').length}/2 doğru · {result.plays} tamamlanan dinleme</p>
    </div></header>
    {source.items.map(({ exercise, focus, feedback, cue }, index) => <article className="surface feedback section" key={exercise.id}>
      <h2>{focusName[focus]} · {result.answers[index].outcome === 'correct' ? 'Doğru' : 'Tekrar dinle'}</h2>
      <p>{feedback}</p>
      {result.answers[index].outcome === 'incorrect' && <p>{cue}</p>}
    </article>)}
    {source.decision && result.decision && <article className="surface feedback section">
      <h2>İletişim kararı · {result.decision.outcome === 'correct' ? 'Uygun' : 'Yeniden düşün'}</h2>
      <p>{source.decision.explanation}</p>
    </article>}
    {missed >= 0 && <section className="surface section">
      <h2>İpucunu kullanarak yeniden dinle</h2>
      <AudioPlayer audio={source.audio} text={source.transcript} label="Onarım için kaydı yeniden dinle" startAt={source.recording?.replayFrom[missed]} replaySegment={missed} />
    </section>}
    <details className="surface section">
      <summary>Transkripti göster</summary>
      {attribution(source)}
      <blockquote lang={source.language}>{source.transcript.split('\n').map((line) => <p key={line}>{line}</p>)}</blockquote>
    </details>
  </>
}
