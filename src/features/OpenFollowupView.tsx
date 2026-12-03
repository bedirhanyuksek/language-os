import type { Language } from '../domain/model'
import { phaseTitles, type OpenFollowupTask } from '../domain/open-review'
import { useStudySession } from './study-session-context'

export function OpenFollowupView({ language, phase, prompt, itemId, busy, save, back, previous }: {
  language: Language; phase: OpenFollowupTask['phase']; prompt: string; itemId: string;
  previous?: { answer: string; sample: string; guidance?: string };
  busy: boolean; save: () => Promise<boolean>; back: () => void
}) {
  const { draft, change } = useStudySession()
  const answer = String(draft.answers[itemId] ?? '')
  const revision = phase === 'revision'
  const ready = answer.trim() && (revision || draft.supports.writingIndependent || draft.supports.writingAssisted)
  return <>
    <header className="page-heading"><div><h1>{phaseTitles[phase]}</h1><p>{prompt}</p></div></header>
    {revision && previous && <details className="surface section"><summary>İlk yanıtım, örnek ve düzeltme önerisi</summary>
      <p lang={language}>{previous.answer}</p><p lang={language}>{previous.sample}</p>{previous.guidance && <p>{previous.guidance}</p>}
    </details>}
    <form className="surface section" onSubmit={(event) => { event.preventDefault(); if (ready && !busy) void save() }}>
      <label>Yeni yanıtın<textarea lang={language} value={answer} maxLength={2000} rows={5}
        onChange={(event) => change({ answers: { [itemId]: event.target.value } })} /></label>
      {revision ? <p>Daha önceki örnek veya geri bildirimden yararlanabilirsin. Bu metin destekli revizyon olarak saklanır.</p> :
        <fieldset><legend>Yazarken yardım kullandın mı?</legend>
          <label><input type="radio" name="open-followup-support" checked={Boolean(draft.supports.writingIndependent)}
            onChange={() => change({ supports: { writingIndependent: true, writingAssisted: false } })} /> Kendi başıma yazdım</label>
          <label><input type="radio" name="open-followup-support" checked={Boolean(draft.supports.writingAssisted)}
            onChange={() => change({ supports: { writingIndependent: false, writingAssisted: true } })} /> Yardım kullandım</label>
        </fieldset>}
      <div className="button-row"><button className="primary" disabled={!ready || busy}>Yeni yanıtı kaydet</button>
        <button type="button" className="secondary" disabled={busy} onClick={back}>Yanıtıma dön</button></div>
    </form>
  </>
}
