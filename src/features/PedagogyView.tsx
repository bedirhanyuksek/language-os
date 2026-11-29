import { coachingForAnswer } from '../domain/lesson-coaching'
import { InlineCoaching } from './TutorPanel'
import { receptionExercises, type Course, type Lesson, type VocabularyItem } from '../content/schema'
import type { Answer, ExerciseAttempt, Language, PedagogyPhase } from '../domain/model'
import { receptionTask, type ExerciseTask } from '../domain/pedagogy'
import { pendingSpeakingCorrections } from '../domain/speaking'
import type { LearningState } from '../domain/state'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'
import { TextAnswer } from './TextAnswer'
import { pedagogyLabel } from './labels'
import { useStudySession } from './study-session-context'
import { audioLocales } from '../content/teaching'

export function PedagogyView({ course, lesson, phase, tasks, busy, submit, state }: {
  course: Course; lesson: Lesson; phase: PedagogyPhase; state: LearningState; tasks: ExerciseTask[]; busy: boolean
  submit: (answers: Record<string, Answer>, listening?: 'played' | 'unavailable') => Promise<boolean>
}) {
  const session = useStudySession()
  const { step, plays, answers: collected, supports } = session.draft
  const unavailable = supports.audioUnavailable
  const p = lesson.pedagogy!
  const reception = phase === 'reading' || phase === 'listening' ? receptionTask(state, lesson, phase) : undefined
  const reading = reception && 'text' in reception.material ? reception.material : p.reading
  const listening = reception && 'audio' in reception.material ? reception.material : p.listening
  const scriptPractice = phase === 'listening' && lesson.teaching?.audioMode === 'script-practice'
  const transferCorrections = phase === 'transfer' ? pendingSpeakingCorrections(state, lesson).filter((item, index, all) =>
    tasks.some(({ conceptId }) => conceptId === item.conceptId) &&
    all.findIndex(({ conceptId }) => conceptId === item.conceptId) === index) : []
  const draft = state.attempts.find(({ exerciseId }) => exerciseId === lesson.production.id)
  const activeCardId = tasks[Math.floor(step / 4) * 3]?.conceptId
  const card = phase === 'vocabulary' ? lesson.vocabulary.find(({ id }) => id === activeCardId) : undefined
  const entry = p.vocabulary.find(({ cardId }) => cardId === card?.id)
  const audio = { kind: 'synthesis' as const, locale: audioLocales[p.language], rate: .85 }

  async function next(answers: Record<string, Answer>) {
    const all = { ...collected, ...answers }
    if (Object.keys(all).length === tasks.length) return submit(all, phase === 'listening' ? 'played' : undefined)
    session.change({ answers: all, step: step + 1 })
    return true
  }

  return <>
    <header className="page-heading"><div><p className="eyebrow">{lesson.title}</p><h1>{pedagogyLabel(phase, scriptPractice)}</h1></div></header>
    {!!reception?.previous.length && <section className="surface">
      <h2>Farklı bir yolla dene</h2>
      {reception.previous.map(({ id, answer }, index) => <div key={id}>
        <p>Önceki yanıtın: {String(answer)}</p><p>{reception.coaching[index]}</p>
      </div>)}
    </section>}
    {transferCorrections.length > 0 && <details className="surface section" open={supports.correction ?? false} onToggle={(event) => {
      if (event.currentTarget.open !== (supports.correction ?? false)) session.change({ supports: { correction: event.currentTarget.open } })
    }}>
      <summary>Konuşma hatalarını gözden geçir</summary>
      {transferCorrections.map(({ conceptId, quote, description, explanation, correction }) => {
        const check = p.checks.find((item) => item.conceptId === conceptId)
        return <article key={conceptId} className="section">
          <blockquote lang={p.language}>{quote}</blockquote>
          <p>{description}</p><p>{explanation ?? check?.correction}</p>
          <p lang={p.language}>{correction ?? check?.correctExample}</p>
        </article>
      })}
    </details>}
    {phase === 'revision' && draft && <section className="surface">
      <h2>İlk yazın</h2><blockquote>{String(draft.answer)}</blockquote>
      <h3>Yazını gözden geçir</h3><ul>{p.rubric.map(({ criterion }) => <li key={criterion}>{criterion}</li>)}</ul>
    </section>}
    {phase === 'reading' && <section className="surface section">
      <h2>Okumadan önce</h2><p>{lesson.teaching?.readingPurpose ?? 'Metni oku ve bağlamı anlamak için ayrıntıları karşılaştır.'}</p>
      {!reception?.previous.length && lesson.teaching?.receptive && <details open={supports.glossary ?? false} onToggle={(event) => {
        if (event.currentTarget.open !== (supports.glossary ?? false)) session.change({ supports: { glossary: event.currentTarget.open } })
      }}>
        <summary>Metinde tanıman yeterli olan ifadeler</summary>
        <dl>{lesson.teaching.receptive.map(({ term, cue }) => <div key={term}><dt lang={p.language}>{term}</dt><dd>{cue}</dd></div>)}</dl>
      </details>}
      <p lang={p.language} className="passage">{reading.text}</p>
    </section>}
    {phase === 'listening' && <section className="surface section">
      <h2>{scriptPractice ? 'Okumadan önce' : 'Dinlemeden önce'}</h2><p>{listening.preparation}</p>
      {scriptPractice ? <>
        <p lang={p.language} className="passage">{listening.transcript}</p>
        {[listening.main, listening.detail].map((exercise) => <details key={exercise.id}>
          <summary>{exercise.prompt}</summary>
          <p>{exercise.explanation}</p>
        </details>)}
        <p>Bu materyalin incelenmiş ses kaydı bekleniyor. Bu çalışmadan dinleme kanıtı kaydedilmez.</p>
        <button className="primary" disabled={busy} onClick={() => void submit({}, 'unavailable')}>Metin çalışmasını bitir</button>
      </> : <>
        {lesson.teaching?.audioMode === 'device-synthesis' && listening.audio.kind === 'synthesis' &&
          <p><small>Yerel cihaz sesi · tüm replikler aynı sesle okunur</small></p>}
        <AudioPlayer audio={listening.audio} text={listening.transcript}
          label={plays ? 'Tekrar dinle' : 'Kaydı dinle'} onEnd={() => session.change({ plays: plays + 1, supports: { audioUnavailable: false } })}
          onUnavailable={() => session.change({ supports: { audioUnavailable: true } })} />
        {unavailable && <><blockquote lang={p.language}>{listening.transcript}</blockquote><p>Metinli inceleme · sesli dinleme sonucu kaydedilmez.</p><button className="link-button" disabled={busy} onClick={() => void submit({}, 'unavailable')}>Metinle çalış ve dinlemeyi atla</button></>}
        {plays > 0 && tasks.length > 1 && <p className="section">İlk dinlemede ana fikre, tekrar dinlerken ayrıntıya odaklan.</p>}
      </>}
    </section>}
    {phase === 'vocabulary' && card && entry && <VocabularyPractice language={p.language} card={card} learning={entry}
      usage={lesson.teaching?.vocabulary.find(({ cardId }) => cardId === card.id)?.usage}
      audio={entry.audio ?? audio} tasks={tasks} busy={busy} submit={submit} />}
    {phase === 'listening' && !scriptPractice && plays > step && step < tasks.length && <section className="section">
      <ExerciseForm key={step} tasks={[tasks[step]]} language={p.language} busy={busy} submitLabel={step === tasks.length - 1 ? 'Yanıtları değerlendir' : 'Ana fikri kaydet'} onSubmit={next} />
    </section>}
    {phase === 'listening' && !scriptPractice && step === 1 && plays === 1 && <p className="section" role="status">Ayrıntı sorusuna geçmek için bir kez daha dinle.</p>}
    {phase !== 'listening' && phase !== 'vocabulary' && <section className="section">
      {phase === 'foundation' && <div className="surface">
        <p>Önceki kazanımdaki kısa alıştırmayı çöz. Sonra yeni konuya farklı bir örnekle dön.</p>
        {tasks.map(({ conceptId }) => {
          const check = p.checks.find((item) => item.conceptId === conceptId)
          const prerequisite = check?.foundation?.conceptId
          const prior = course.unit.lessons.find((item) => item.concepts.some(({ id }) => id === prerequisite))
          const example = prior?.pedagogy?.checks.find(({ conceptId }) => conceptId === prerequisite)
          return example && <div key={conceptId}><p>{example.misconception}</p>
            <blockquote lang={p.language}>{example.correctExample}</blockquote></div>
        })}
      </div>}
      <ExerciseForm tasks={tasks} language={p.language} busy={busy} onSubmit={submit}
        initialAnswers={phase === 'revision' && draft && p.revision ? { [p.revision.id]: draft.answer } : undefined} />
    </section>}
  </>
}

type WordLearning = NonNullable<Lesson['pedagogy']>['vocabulary'][number]

export function VocabularyPractice({ language, card, learning, usage, audio, tasks, busy, submit }: {
  language: Language; card: VocabularyItem; learning: WordLearning; usage?: string; audio?: WordLearning['audio']
  tasks: ExerciseTask[]; busy: boolean; submit: (answers: Record<string, Answer>) => Promise<boolean>
}) {
  const { draft, change } = useStudySession()
  const { step, answers: collected } = draft
  const stepInCard = step % 4
  if (!stepInCard) return <article className="surface section word-card">
    <h2 lang={language}>{card.term}</h2><p>{card.meaning} · {card.partOfSpeech}</p>
    <p lang={language}>{learning.pronunciation}</p><blockquote lang={language}>{card.example}</blockquote>
    <p>{card.context}</p><ul>{learning.collocations.map((value) => <li key={value} lang={language}>{value}</li>)}</ul>
    {usage && <p>{usage}</p>}
    {audio && <AudioPlayer key={card.id} audio={audio} text={card.example} label="Örneği dinle" />}
    <div className="button-row"><button className="primary" onClick={() =>
      change({ step: step + 1, supports: { wordInstruction: true } })}>Kelimeyi çalış</button></div>
  </article>

  const task = tasks[Math.floor(step / 4) * 3 + stepInCard - 1]
  if (!task) return null
  return <section className="section">
    <ExerciseForm key={step} tasks={[task]} language={language} busy={busy} submitLabel="Yanıtı kaydet" onSubmit={async (answers) => {
      const all = { ...collected, ...answers }
      if (Object.keys(all).length === tasks.length) return submit(all)
      change({ answers: all, step: step + 1 })
      return true
    }} />
  </section>
}

export function PedagogyResults({ lesson, phase, attempts, onContinue, state, retryListening }: {
  lesson: Lesson; phase: PedagogyPhase; state: LearningState; attempts: ExerciseAttempt[]; onContinue: () => void; retryListening?: boolean
}) {
  const p = lesson.pedagogy!
  const retry = p.receptionRetry?.listening
  const listening = retry && retryListening ? retry : p.listening
  const alternate = p.receptionRetry
  const alternateIds = [alternate?.reading.question.id, alternate?.listening.main.id, alternate?.listening.detail.id]
  const finalFailure = attempts.some(({ exerciseId, evidence }) =>
    evidence.outcome === 'incorrect' && alternateIds.includes(exerciseId))
  const draft = phase === 'revision' && state.attempts.find(({ exerciseId }) => exerciseId === lesson.production.id)
  const exercises = [...receptionExercises(p), ...(p.revision ? [p.revision] : []),
    ...p.checks.flatMap(({ transfer, delayed, foundation }) => [...transfer, ...delayed, ...(foundation ? [foundation.exercise] : [])]),
    ...p.vocabulary.flatMap(({ recognize, recall, use }) => [recognize, recall, use])]
  return <>
    <header className="page-heading"><div><p className="eyebrow">{pedagogyLabel(phase, lesson.teaching?.audioMode === 'script-practice')}</p><h1>Çalışma sonucu</h1></div></header>
    {phase === 'listening' && <article className="surface">
      <h2>Transkript</h2><p lang={p.language}>{listening.transcript}</p>
      {lesson.teaching?.audioMode !== 'script-practice' &&
        <AudioPlayer audio={listening.audio} text={listening.transcript} label="Transkriptle dinle" />}
      {!attempts.length && <p>Bu çalışma için dinleme kanıtı kaydedilmedi.</p>}
    </article>}
    {finalFailure && <p className="notice">Yeni örnekte de zorlandın. Bu beceride kanıt henüz eksik; mevcut iki görev kullanıldı. Diğer becerilere çalışmaya devam edebilirsin.</p>}
    {draft && <article className="surface section"><h2>İlk yazın</h2><p>{String(draft.answer)}</p></article>}
    {attempts.map((attempt) => {
      const exercise = exercises.find(({ id }) => id === attempt.exerciseId)
      if (!exercise) return null
      const check = p.checks.find(({ conceptId }) => conceptId === attempt.conceptId)
      const wrong = attempt.evidence.outcome === 'incorrect'
      const coaching = coachingForAnswer(state, lesson, exercise, attempt)
      return <article key={attempt.id} className="surface feedback section">
        <p className={`status ${attempt.evidence.outcome}`}>{wrong ? (finalFailure ? 'Kanıt eksik' : 'Tekrar çalışılacak') :
          attempt.evidence.outcome === 'correct' ? 'Doğru' : 'İnceleme bekliyor'}</p>
        <h2>{exercise.prompt}</h2><p className="yours" lang={state.profile.language}><strong>Yanıtın</strong> {Array.isArray(attempt.answer) ? attempt.answer.join(' · ') : attempt.answer}</p>
        {wrong && exercise.kind !== 'open' && <p className="expected"><strong>Beklenen yanıt</strong> {Array.isArray(exercise.accepted) ? exercise.accepted.join(' / ') : exercise.accepted}</p>}
        {exercise.kind === 'open' && <p className="expected"><strong>Örnek</strong> {exercise.sample}</p>}
        <p>{exercise.explanation}</p>
        {wrong && check && phase !== 'foundation' && <>
          <p>{check.misconception} · <s>{check.incorrectExample}</s> → {check.correctExample}</p>
          <p>{check.correction}</p>
        </>}
        {coaching && <InlineCoaching {...coaching} />}
      </article>
    })}
    {lesson.teaching && (phase === 'reading' || (phase === 'listening' && attempts.length > 0)) &&
      <article className="surface section">
        <h2>{phase === 'reading' ? 'Okuduğunu kullan' : 'Duyduğunu kullan'}</h2>
        <p>{phase === 'reading' ? lesson.teaching.readingUse : lesson.teaching.listeningUse}</p>
        <p>Bu kısa sözlü prova puanlanmaz.</p>
      </article>}
    <button className="primary" onClick={onContinue}>Günlük plana dön</button>
  </>
}

export function TypedReview({ card, learning, language, busy, grade, onRate }: {
  language: Language
  card: Lesson['vocabulary'][number]
  learning: NonNullable<Lesson['pedagogy']>['vocabulary'][number]
  busy: boolean
  grade: (answer: string) => 'remembered' | 'again'
  onRate: (answer: string) => Promise<boolean>
}) {
  const { draft, change } = useStudySession()
  const answer = String(draft.answers[card.id] ?? '')
  const feedback = draft.supports.feedback
  return <article className="surface review-card">
    <h2>İfadeyi hatırla</h2><p>{learning.recall.prompt}</p>
    {!feedback ? <form onSubmit={(event) => { event.preventDefault(); change({ supports: { feedback: true } }) }}>
      <TextAnswer language={language} label="Hatırladığın ifade" value={answer}
        onChange={(value) => change({ answers: { [card.id]: value } })} required />
      <div className="button-row"><button className="primary" disabled={!answer.trim()}>Yanıtı karşılaştır</button></div>
    </form> : <>
      <p>{grade(answer) === 'remembered' ? 'Doğru hatırladın.' : 'Bu ifade için kısa bir tekrar planlanacak.'}</p>
      <p className="yours" lang={language}><strong>Yanıtın</strong> {answer}</p><p className="expected"><strong>Hedef ifade</strong> {card.term}</p>
      <blockquote>{card.example}</blockquote>
      <p><strong>Birlikte kullanılan ifadeler</strong> {learning.collocations.join(' · ')}</p>
      <button className="primary" disabled={busy} onClick={() => void onRate(answer)}>Tekrarı kaydet</button>
    </>}
  </article>
}
