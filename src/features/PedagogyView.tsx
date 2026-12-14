import { teachingPaths } from '../content/teaching-path'
import { contextActivityOf } from '../content/exercise-schema'
import { ContextSources } from './ContextExercise'
import { assessmentMode, usedAnswerSupport } from '../domain/assessment'
import type { ReactNode } from 'react'
import { assess, independentCorrect } from '../domain/assessment'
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
import type { ListeningActivity } from '../content/pedagogy-schema'
import { lessonClip } from '../content/local-tts'
import { audioLocales } from '../content/teaching'
import { vocabularyFeedback, vocabularyTeachingNote } from '../domain/vocabulary-feedback'

export function PedagogyView({ course, lesson, phase, tasks, busy, submit, state, focusedVocabulary, onDefer }: {
  course: Course; lesson: Lesson; phase: PedagogyPhase; state: LearningState; tasks: ExerciseTask[]; busy: boolean
  focusedVocabulary?: boolean
  onDefer?: () => Promise<boolean>
  submit: (answers: Record<string, Answer>, listening?: 'played' | 'unavailable') => Promise<boolean>
}) {
  const session = useStudySession()
  const { step, plays, answers: collected, supports } = session.draft
  const path = teachingPaths[lesson.id]
  const stagePurpose = phase === 'transfer' ? path?.transfer : phase === 'delayed' ? path?.delayed : undefined
  const transcriptOpened = supports['opened:transcript']
  const unavailable = supports.audioUnavailable || transcriptOpened
  const p = lesson.pedagogy!
  const reception = phase === 'reading' || phase === 'listening' ? receptionTask(state, lesson, phase) : undefined
  const reading = reception && 'text' in reception.material ? reception.material : p.reading
  const listening = reception && 'audio' in reception.material ? reception.material : p.listening
  const materialId = `${lesson.id}.${listening === p.listening ? 'input' : 'retry'}`
  const bundled = phase === 'listening' && listening.audio.kind === 'synthesis' && lessonClip(materialId, listening.transcript)
  const scriptPractice = phase === 'listening' && lesson.teaching?.audioMode === 'script-practice'
  const transferCorrections = phase === 'transfer' ? pendingSpeakingCorrections(state, lesson).filter((item, index, all) =>
    tasks.some(({ conceptId }) => conceptId === item.conceptId) &&
    all.findIndex(({ conceptId }) => conceptId === item.conceptId) === index) : []
  const draft = state.attempts.find(({ exerciseId }) => exerciseId === lesson.production.id)
  const audio = { kind: 'synthesis' as const, locale: audioLocales[p.language], rate: .85 }

  const repairNotes = Object.fromEntries(tasks.flatMap(({ exercise, conceptId }) => {
    if (phase !== 'transfer' && phase !== 'delayed') return []
    const previous = state.attempts.filter((attempt) => attempt.lessonId === lesson.id &&
      attempt.conceptId === conceptId && attempt.context === phase).at(-1)
    const check = p.checks.find((entry) => entry.conceptId === conceptId)
    return previous && !independentCorrect(previous) && check ? [[exercise.id, check.correction]] : []
  }))

  async function next(answers: Record<string, Answer>) {
    const all = { ...collected, ...answers }
    if (Object.keys(all).length === tasks.length) return submit(all, phase === 'listening' ? 'played' : undefined)
    session.change({ answers: all, step: step + 1 })
    return true
  }

  return <>
    <header className="page-heading"><div><p className="eyebrow">{lesson.title}</p><h1>{pedagogyLabel(phase, scriptPractice)}</h1>{stagePurpose && <p>{stagePurpose}</p>}</div></header>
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
        <ScriptPractice activity={listening} id={materialId} language={p.language} />
        {p.receptionRetry && lessonClip(`${lesson.id}.retry`, p.receptionRetry.listening.transcript) &&
          <details><summary>İkinci örneği dinle</summary>
            <ScriptPractice activity={p.receptionRetry.listening} id={`${lesson.id}.retry`} language={p.language} />
          </details>}
        <p>Bu çalışmadan dinleme kanıtı kaydedilmez.</p>
        <button className="primary" disabled={busy} onClick={() => void submit({}, 'unavailable')}>Metin çalışmasını bitir</button>
      </> : <>
        {!bundled && lesson.teaching?.audioMode === 'device-synthesis' && listening.audio.kind === 'synthesis' &&
          <p><small>Yerel cihaz sesi · tüm replikler aynı sesle okunur</small></p>}
        <AudioPlayer key={materialId} materialId={materialId} audio={listening.audio} text={listening.transcript} requireFullPlayback
          onStart={() => session.change({ supports: { audioStarted: true } })}
          label={plays ? 'Tekrar dinle' : 'Kaydı dinle'} onEnd={() => session.change({ plays: session.snapshot().plays + 1, supports: { audioUnavailable: false } })}
          onUnavailable={() => session.change({ supports: { audioUnavailable: true } })} />
        {unavailable && <p>Bu çalışmadan dinleme kanıtı kaydedilmez.</p>}
        {transcriptOpened ? <blockquote lang={p.language}>{listening.transcript}</blockquote> :
          unavailable && <button className="link-button" disabled={busy}
            onClick={() => session.change({ supports: { 'opened:transcript': true } })}>
            Puan almadan metni incele
          </button>}
        {onDefer && <button className="link-button" disabled={busy} onClick={() => void onDefer()}>Bugünlük ertele ve sessiz çalışmaya dön</button>}
        {unavailable && !onDefer && <button className="link-button" disabled={busy} onClick={() => void submit({}, 'unavailable')}>Dinlemeyi atla</button>}
        {!unavailable && plays > 0 && tasks.length > 1 && <p className="section">İlk dinlemede ana fikre, tekrar dinlerken ayrıntıya odaklan.</p>}
      </>}
    </section>}
    {phase === 'vocabulary' && <VocabularyPractice language={p.language} focused={focusedVocabulary}
      getEntry={(id) => {
        const card = lesson.vocabulary.find((item) => item.id === id)
        const learning = p.vocabulary.find(({ cardId }) => cardId === id)
        return card && learning ? { card, learning, usage: lesson.teaching?.vocabulary.find(({ cardId }) => cardId === id)?.usage,
          audio: learning.audio ?? audio } : undefined
      }} tasks={tasks} busy={busy} submit={submit} />}
    {phase === 'listening' && !scriptPractice && !unavailable && plays > step && step < tasks.length && <section className="section">
      <ExerciseForm key={step} tasks={[tasks[step]]} language={p.language} busy={busy} submitLabel={step === tasks.length - 1 ? 'Yanıtları değerlendir' : 'Ana fikri kaydet'} onSubmit={next} />
    </section>}
    {phase === 'listening' && !scriptPractice && !unavailable && step === 1 && plays === 1 && <p className="section" role="status">Ayrıntı sorusuna geçmek için bir kez daha dinle.</p>}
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
      <ExerciseForm tasks={tasks} language={p.language} busy={busy} onSubmit={submit} repairNotes={repairNotes}
        initialAnswers={phase === 'revision' && draft && p.revision ? { [p.revision.id]: draft.answer } : undefined} />
    </section>}
  </>
}

type WordLearning = NonNullable<Lesson['pedagogy']>['vocabulary'][number]

function ScriptPractice({ activity, id, language }: { activity: ListeningActivity; id: string; language: Language }) {
  const clip = lessonClip(id, activity.transcript)
  return <>
    {clip && <AudioPlayer key={id} materialId={id} audio={activity.audio} text={activity.transcript} />}
    <details open={!clip}>
      <summary>Diyalog metni ve açıklamalar</summary>
      <p lang={language} className="passage">{activity.transcript}</p>
      {[activity.main, activity.detail].map((exercise) => <details key={exercise.id}>
        <summary>{exercise.prompt}</summary>
        <p>{exercise.explanation}</p>
      </details>)}
    </details>
  </>
}

type VocabularyEntry = { card: VocabularyItem; learning: WordLearning; usage?: string; audio?: WordLearning['audio'] }

export function VocabularyPractice({ language, getEntry, focused, tasks, busy, submit }: {
  language: Language; getEntry: (id: string) => VocabularyEntry | undefined; focused?: boolean
  tasks: ExerciseTask[]; busy: boolean; submit: (answers: Record<string, Answer>) => Promise<boolean>
}) {
  const { draft, change } = useStudySession()
  const { step, answers: collected, supports } = draft
  const steps = tasks.flatMap((task, index) => {
    if (!focused) return index % 3 === 0 ? [{ kind: 'intro', task }, { kind: 'question', task }] : [{ kind: 'question', task }]
    const question = { kind: 'question', task }
    if (task.exercise.kind === 'single') return [question, { kind: 'feedback', task }]
    return index > 0 && tasks[index - 1].conceptId === task.conceptId ? [question] : [{ kind: 'intro', task }, question]
  })
  const current = steps[step]
  const entry = current && getEntry(current.task.conceptId)
  if (!entry) return null
  const { card, learning, usage = card.grammar, audio } = entry
  const teachingNote = vocabularyTeachingNote(card, usage)
  const { task, kind } = current
  const collocations = learning.collocations.filter((value) => value !== card.term && value !== card.example)
  const recognized = kind === 'feedback' && assess(task.exercise, collected[task.exercise.id], language).outcome === 'correct'
  const unknownKey = `wordUnknown:${task.exercise.id}`
  const hintKey = `wordHint:${task.exercise.id}`
  const unknown = Boolean(supports[unknownKey])
  const feedback = vocabularyFeedback({
    stage: task.exercise.kind === 'single' ? 'recognition' : 'recall',
    card, exercise: task.exercise, language, answer: collected[task.exercise.id], correct: recognized,
    supported: Boolean(supports[`opened:${hintKey}`]), unknown,
  })
  const allSaved = () => ({ ...collected, ...draft.answers })
  async function moveTo(nextStep: number, answers: Record<string, Answer>) {
    if (nextStep >= steps.length) return submit(answers)
    change({ answers, step: nextStep })
    return true
  }
  async function next(answers: Record<string, Answer>, instruction = false) {
    const all = { ...allSaved(), ...answers }
    if (instruction) change({ supports: { wordInstruction: true } })
    return moveTo(step + 1, all)
  }
  async function skipWord() {
    const all = allSaved()
    for (const related of tasks.filter(({ conceptId }) => conceptId === task.conceptId)) all[related.exercise.id] = 'Şimdilik geç'
    const nextStep = steps.findIndex((item, index) => index > step && item.task.conceptId !== task.conceptId)
    return moveTo(nextStep === -1 ? steps.length : nextStep, all)
  }
  async function continueAfterUnknown() {
    const all = allSaved()
    const nextStep = steps.findIndex((item, index) => index > step && item.task.exercise.id !== task.exercise.id)
    return moveTo(nextStep === -1 ? steps.length : nextStep, all)
  }
  const notes = <>
    <p>{card.meaning} · {card.partOfSpeech}</p>
    {learning.pronunciation !== card.term && <p lang={language}>{learning.pronunciation}</p>}<blockquote lang={language}>{card.example}</blockquote>
    <p>{card.context}</p>{collocations.length > 0 && <ul>{collocations.map((value) => <li key={value} lang={language}>{value}</li>)}</ul>}
    {teachingNote && <p>{teachingNote}</p>}
    {!audio && <AudioPlayer key={card.id} audio={{ kind: 'synthesis', locale: audioLocales[language], rate: .85 }}
      text={language === 'ru' && learning.pronunciation.replace(/\u0301/gu, '') === card.term
        ? learning.pronunciation : card.term} label="Kelimeyi cihaz sesiyle dinle" />}
    {audio && <AudioPlayer key={card.id} audio={audio} text={card.example} label="Örneği dinle" />}
  </>
  if (unknown) return <article className="surface section word-card">
    <p className="notice">{feedback.text}</p>
    <p>{feedback.next}</p>
    <h2 lang={language}>{card.term}</h2>{notes}
    <button className="primary" disabled={busy} onClick={() => void continueAfterUnknown()}>
      {step + 1 === steps.length ? 'Çalışmayı bitir' : 'Devam et'}</button>
  </article>
  if (kind !== 'question') return <article className="surface section word-card">
    {kind === 'feedback' && <>
      <p>{feedback.text}</p>
      <p>{feedback.next}</p>
    </>}
    <h2 lang={language}>{card.term}</h2>
    {recognized ? <details onToggle={(event) => {
      if (event.currentTarget.open && !draft.supports.wordInstruction) change({ supports: { wordInstruction: true } })
    }}><summary>Kullanım örneğini gör</summary>{notes}</details> : notes}
    <button className="primary" disabled={busy} onClick={() => void next({}, !recognized)}>
      {step + 1 === steps.length ? 'Çalışmayı bitir' : kind === 'feedback' ? 'Devam et' : 'Kelimeyi çalış'}</button>
  </article>
  return <section className="section">
    <ExerciseForm key={step} tasks={[task]} language={language} busy={busy} submitLabel="Yanıtı kaydet" onSubmit={next} />
    <div className="button-row word-help-actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => change({ answers: { [task.exercise.id]: 'Bilmiyorum' }, supports: { [unknownKey]: true } })}>
        Bilmiyorum
      </button>
      <button type="button" className="link-button" disabled={busy} onClick={() => void skipWord()}>
        Şimdilik geç
      </button>
    </div>
    <details className="word-hint" open={supports[hintKey] ?? false} onToggle={(event) => {
      if (event.currentTarget.open !== Boolean(supports[hintKey])) change({ supports: { [hintKey]: event.currentTarget.open } })
    }}>
      <summary>İpucu göster</summary>
      <p>{card.context}</p>
      {collocations[0] && <p lang={language}>Birlikte kullanım: {collocations[0]}</p>}
    </details>
  </section>
}

export function PedagogyResults({ lesson, phase, attempts, actions, state, renderOpenReview, retryListening }: {
  lesson: Lesson; phase: PedagogyPhase; state: LearningState; attempts: ExerciseAttempt[]; actions: ReactNode; renderOpenReview: (attempt: ExerciseAttempt) => ReactNode; retryListening?: boolean
}) {
  const p = lesson.pedagogy!
  const retry = p.receptionRetry?.listening
  const listening = retry && retryListening ? retry : p.listening
  const materialId = `${lesson.id}.${listening === p.listening ? 'input' : 'retry'}`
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
        <AudioPlayer key={materialId} materialId={materialId} audio={listening.audio} text={listening.transcript} label="Transkriptle dinle" />}
      {!attempts.length && <p>Bu çalışma için dinleme kanıtı kaydedilmedi.</p>}
    </article>}
    {finalFailure && <p className="notice">Yeni örnekte de zorlandın. Bu beceride kanıt henüz eksik; mevcut iki görev kullanıldı. Diğer becerilere çalışmaya devam edebilirsin.</p>}
    {draft && <article className="surface section"><h2>İlk yazın</h2><p>{String(draft.answer)}</p></article>}
    {attempts.map((attempt) => {
      const exercise = exercises.find(({ id }) => id === attempt.exerciseId)
      if (!exercise) return null
      if (exercise.kind === 'open' && attempt.response !== 'unknown') return renderOpenReview(attempt)
      const check = p.checks.find(({ conceptId }) => conceptId === attempt.conceptId)
      const wrong = attempt.evidence.outcome === 'incorrect'
      const activity = contextActivityOf(exercise)
      const coaching = coachingForAnswer(state, lesson, exercise, attempt)
      const card = phase === 'vocabulary' ? lesson.vocabulary.find(({ id }) => id === attempt.conceptId) : undefined
      const word = card && vocabularyFeedback({ stage: exercise.kind === 'single' ? 'recognition' : 'recall',
        card, exercise, language: p.language, answer: attempt.answer, correct: attempt.evidence.outcome === 'correct',
        supported: attempt.study && usedAnswerSupport(attempt), unknown: attempt.response === 'unknown' })
      return <article key={attempt.id} className="surface feedback section">
        <p className={`status ${attempt.evidence.outcome}`}>{wrong ? (finalFailure ? 'Kanıt eksik' : 'Tekrar çalışılacak') :
          attempt.evidence.outcome === 'correct' ? 'Doğru' : 'İnceleme bekliyor'}</p>
        <h2>{exercise.prompt}</h2>{activity && <ContextSources activity={activity} />}<p className="yours" lang={state.profile.language}><strong>Yanıtın</strong> {Array.isArray(attempt.answer) ? attempt.answer.join(' · ') : attempt.answer}</p>
        {wrong && exercise.kind !== 'open' && <p className="expected"><strong>Beklenen yanıt</strong> {Array.isArray(exercise.accepted) ? exercise.accepted.join(' / ') : exercise.accepted}</p>}
        {word ? <><p>{word.text}</p><p>{word.next}</p></> : <p>{exercise.explanation}</p>}
        {card && wrong && exercise.kind !== 'single' && <blockquote lang={p.language}>{card.example}</blockquote>}
        {activity && wrong && <p><strong>Bakılacak ipucu</strong> {activity.cue}</p>}
        {!word && attempt.evidence.outcome === 'correct' && <p>{usedAnswerSupport(attempt) ? 'Destekli uygulama' :
          attempt.context === 'transfer' ? 'Yeni bağlamda doğru kullanım' :
          attempt.context === 'delayed' ? 'Gecikmeli kontrolde doğru yanıt' :
          assessmentMode(exercise) === 'controlled_production' ? 'Kontrollü uygulama' : 'Kesin yanıtlı görev'}</p>}
        {wrong && check && phase !== 'foundation' && <details>
          <summary>Aynı kural için başka örnek</summary>
          <p>{check.misconception} · <s>{check.incorrectExample}</s> → {check.correctExample}</p>
          {check.correction !== exercise.explanation && <p>{check.correction}</p>}
        </details>}
        {coaching && <InlineCoaching {...coaching} />}
      </article>
    })}
    {lesson.teaching && (phase === 'reading' || (phase === 'listening' && attempts.length > 0)) &&
      <article className="surface section">
        <h2>{phase === 'reading' ? 'Okuduğunu kullan' : 'Duyduğunu kullan'}</h2>
        <p>{phase === 'reading' ? lesson.teaching.readingUse : lesson.teaching.listeningUse}</p>
        <p>Bu kısa sözlü prova puanlanmaz.</p>
      </article>}
    {actions}
  </>
}

export function TypedReview({ card, learning, language, busy, grade, onRate, delayedContext, contextual }: {
  language: Language
  card: Lesson['vocabulary'][number]
  learning: NonNullable<Lesson['pedagogy']>['vocabulary'][number]
  busy: boolean
  delayedContext?: string
  contextual?: boolean
  grade: (answer: string) => 'remembered' | 'again'
  onRate: (answer: string) => Promise<boolean>
}) {
  const { draft, change } = useStudySession()
  const answer = String(draft.answers[card.id] ?? '')
  const feedback = draft.supports.feedback
  const response = feedback ? vocabularyFeedback({
    stage: 'delayed', card, exercise: learning.recall, language, answer, correct: grade(answer) === 'remembered',
  }) : undefined
  const example = contextual && learning.recall.kind === 'fill'
    ? learning.recall.prompt.replace('___', learning.recall.accepted[0]) : card.example
  return <article className="surface review-card">
    <h2>İfadeyi hatırla</h2>{delayedContext && <p>{delayedContext}</p>}<p>{learning.recall.prompt}</p>
    {!response ? <form onSubmit={(event) => { event.preventDefault(); change({ supports: { feedback: true } }) }}>
      <TextAnswer language={language} label="Hatırladığın ifade" value={answer}
        onChange={(value) => change({ answers: { [card.id]: value } })} required />
      <div className="button-row"><button className="primary" disabled={!answer.trim()}>Yanıtı karşılaştır</button></div>
    </form> : <>
      <p>{response.text}</p>
      <p className="yours" lang={language}><strong>Yanıtın</strong> {answer}</p><p className="expected"><strong>Hedef ifade</strong> {card.term}</p>
      <blockquote lang={language}>{example}</blockquote>
      {contextual && <p>{learning.recall.explanation}</p>}
      <p>{response.next}</p>
      <p><strong>Birlikte kullanılan ifadeler</strong> {learning.collocations.join(' · ')}</p>
      <button className="primary" disabled={busy} onClick={() => void onRate(answer)}>Tekrarı kaydet</button>
    </>}
  </article>
}
