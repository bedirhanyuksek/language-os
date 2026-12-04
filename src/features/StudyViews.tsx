import { russianBeginnerGuides } from '../content/russian-beginner-guides'
import { teachingPaths } from '../content/teaching-path'
import { contextActivityOf } from '../content/exercise-schema'
import { ContextSources } from './ContextExercise'
import { assessmentMode, usedAnswerSupport } from '../domain/assessment'
import type { ReactNode } from 'react'
import { activityLabel, dailyProgram } from '../domain/daily-program'
import { productionRequirements } from '../domain/instruction'
import { useStudySession } from './study-session-context'
import { coachingForAnswer } from '../domain/lesson-coaching'
import { InlineCoaching, LessonHelp } from './TutorPanel'
import type { Course, Lesson, VocabularyItem } from '../content/schema'
import { pilotAudioReviewSamplesForLesson, pilotModelForLesson } from '../content/pilot-audio'
import { modelAudio } from '../content/teaching'
import { grammarDepth } from '../content/grammar-depth'
import { type Answer, type ExerciseAttempt, type StudyPlan } from '../domain/model'
import type { ExerciseTask } from '../domain/pedagogy'
import type { LearningState } from '../domain/state'
import { languageLabels } from './labels'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'
import { LearningIcon } from './LearningIcon'

function formatActiveTime(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)} dk ${seconds % 60} sn` : `${seconds} sn`
}

export function Dashboard({ state, course, program, start, choose, continueLearning, startExtra, resume, onCenter, onStop, onDefer, onQuiet }: {
  state: LearningState; course: Course; program: ReturnType<typeof dailyProgram>; start: () => void; choose: (task: StudyPlan) => void
  continueLearning: (task: StudyPlan) => void
  startExtra: (task: StudyPlan) => void
  resume?: { title: string; description: string; action: () => void }
  onCenter: () => void
  onStop?: () => void
  onDefer?: () => void
  onQuiet?: () => void
}) {
  const { current: plan, progress, targetReached, planComplete, continuation, continuationReason, continuationChoices, stopped, finishedTasks, remainingActiveSeconds } = program
  const lesson = 'lessonId' in plan ? course.unit.lessons.find(({ id }) => id === plan.lessonId) : undefined
  const phaseTitles = { foundation: 'Önceki konuyu çalış', vocabulary: 'Kelimeleri öğren', reading: 'Okuma',
    listening: lesson?.teaching?.audioMode === 'script-practice' ? 'Diyalog metni' : 'Dinleme',
    transfer: 'Yeni bir örnek dene', delayed: 'Öğrendiklerini hatırla', revision: 'Yazını gözden geçir' }
  const headline = plan.kind === 'pedagogy' ? phaseTitles[plan.phase] : {
    lesson: lesson?.title, practice: 'Alıştırma', speaking: 'Konuşma', 'listening-practice': 'Kayıttan anlama çalışması', review: 'Kelime tekrarı', vocabulary: 'Yeni kelimeler',
    out_of_scope: 'Hedef seviyende ders yok', rest: 'Dinlenme günü', budget: 'Günlük çalışma sırası',
    complete: 'Rotayı tamamladın', assessment_gap: 'Bu konuya tekrar bak',
    prerequisite_wait: 'Önceki konu bekliyor', review_wait: 'Tekrar zamanı gelmedi',
  }[plan.kind]
  const action = { lesson: 'Derse başla', practice: 'Pratiğe başla', speaking: 'Konuşmayı hazırla',
    'listening-practice': 'Dinlemeyi aç', review: 'Kelimeleri tekrar et', vocabulary: 'Kelimeleri çalış', pedagogy: 'Çalışmayı aç' }
  const primaryContinuation = continuation && 'minutes' in continuation ? continuation :
    (targetReached || stopped ? continuationChoices[0]?.task : undefined)
  const canContinue = primaryContinuation && 'minutes' in primaryContinuation
  const title = resume?.title ?? (stopped ? 'Bugünlük bitti' : targetReached ? 'Süre hedefi tamamlandı' : planComplete ? 'Günlük plan tamamlandı' : headline)
  const continuationTitle = targetReached || stopped ? 'Ek çalışmaya devam et' : `${state.profile.minutes} dakikalık hedefime devam et`
  const continuationLabel = (label: string, task: StudyPlan) => {
    const activity = activityLabel(task)
    return activity.toLocaleLowerCase('tr').startsWith(label.toLocaleLowerCase('tr')) ? activity : `${label} · ${activity}`
  }
  const reason = plan.kind === 'pedagogy' && plan.phase === 'listening' && lesson?.teaching?.audioMode === 'script-practice'
    ? 'Konuşmacıların görüşlerini metinden karşılaştır ve cevaplarını kontrol et.' : plan.reason

  return <>
    <header className="page-heading learning-heading today-heading"><div><h1>Bugünkü plan</h1><p>{languageLabels[course.language]} · Hedef {state.profile.target}</p></div></header>
    <div className="today-grid">
      <section className="plan-cover">
        <div>
          <p className="today-kicker">{resume ? 'Taslak' : planComplete ? 'Günlük plan' : 'Sıradaki çalışma'}</p>
          <h2>{title}</h2>
          {resume ? <p className="today-context">{resume.description}</p> : !planComplete && lesson && plan.kind !== 'lesson' &&
            <p className="today-context">{lesson.title}</p>}
          {resume ? <button className="light-button" onClick={resume.action}><LearningIcon name="play" />Kaldığın yerden devam et</button> :
            canContinue ? <button className="light-button" onClick={() => continueLearning(primaryContinuation)}><LearningIcon name="play" />{continuationTitle}</button> :
              'minutes' in plan ? <button className="light-button" onClick={start}><LearningIcon name="play" />{action[plan.kind]}</button> :
                plan.kind === 'assessment_gap' && <button className="light-button" onClick={start}>Açıklamayı yeniden aç</button>}
          {targetReached && planComplete && <p>Günlük plan da tamamlandı.</p>}
          {targetReached && !planComplete && <p>Planında açık çalışma var. İstersen ek olarak devam edebilirsin.</p>}
          {stopped && <p>{canContinue ? 'Bugünlük durdurdun. İstersen yeni bir çalışmayla devam edebilirsin.' :
            continuationChoices.length ? 'Bugünlük durdurdun. İstersen ek çalışma seçebilirsin.' : 'Bugün için yeni uygun çalışma kalmadı.'}</p>}
          {!targetReached && (planComplete || stopped) && <p>Süre hedefinden {formatActiveTime(remainingActiveSeconds)} kaldı.</p>}
          {!resume && onDefer && <button className="light-button" onClick={onDefer}>{onQuiet ? 'Konuşmayı bugünlük ertele' : 'Bugünlük ertele ve sessiz çalışmaya dön'}</button>}
          {!resume && onQuiet && <button className="light-button" onClick={onQuiet}>Sessiz çalışmayla devam et</button>}
          {!stopped && !targetReached && finishedTasks > 0 && onStop && <button className="light-button" onClick={onStop}>Bugünlük bitir</button>}
          {!resume && canContinue && <p className="today-context">Sırada {activityLabel(primaryContinuation).toLocaleLowerCase('tr')} · Yaklaşık {primaryContinuation.minutes} dk</p>}
          {!resume && !canContinue && 'minutes' in plan && <p className="today-context">Yaklaşık {plan.minutes} dk</p>}
        </div>
      </section>
      <section className="surface today-goal" aria-label="Günlük çalışma özeti">
        <div className="today-goal-title"><LearningIcon name="target" /><h2>Günlük hedef</h2></div>
        <p className="plan-budget"><strong>{progress.targetElapsedSeconds === undefined ? 'Henüz ölçülmedi' :
          formatActiveTime(progress.targetElapsedSeconds)} / {state.profile.minutes} dk</strong></p>
        {!targetReached && <p className="today-context">Hedefe {formatActiveTime(remainingActiveSeconds)} etkin çalışma kaldı.</p>}
        <progress aria-label="Ölçülen etkin süre hedefi" value={Math.min(progress.targetElapsedSeconds ?? 0, state.profile.minutes * 60)} max={state.profile.minutes * 60} />
        <dl className="today-summary">
          <div><dt><LearningIcon name="center" />Vadesi gelen tekrar</dt><dd>{program.due}</dd></div>
          <div><dt>Tamamlanan günlük etkinlik</dt><dd>{finishedTasks}</dd></div>
          {finishedTasks > 0 && <div><dt>Tamamlanan görevlerin süre tahmini</dt><dd>{progress.targetMinutes} dk</dd></div>}
          {progress.extraMinutes > 0 && <div><dt>Ek çalışma</dt><dd>{progress.extraElapsedSeconds === undefined ? 'Etkin süre ölçülmedi' : formatActiveTime(progress.extraElapsedSeconds)} · {progress.extraMinutes} dk tahmini</dd></div>}
        </dl>
        <button className="link-button" onClick={onCenter}>Çalışma Merkezi’ne git <LearningIcon name="arrow" /></button>
      </section>
    </div>
    {!resume && continuationChoices.length > 0 && <div className="button-row section">
      {continuationChoices.filter(({ task }) => task !== primaryContinuation).map(({ label, task }) => <button className="secondary" key={label} onClick={() => startExtra(task)}>
        {continuationLabel(label, task)}</button>)}
    </div>}
    {!resume && program.reinforcementToday && !planComplete && !targetReached && !stopped &&
      <button className="secondary" onClick={() => choose(program.reinforcementToday!)}>
        {program.reinforcementToday.kind === 'review' ? 'Vadesi gelen kelimeleri pekiştir' : 'Hedefli pekiştirmeyi aç'}
      </button>}
    {!resume && continuationReason && <p className="notice">{continuationReason}</p>}
    <details className="today-details">
      <summary>Neden bu çalışma?</summary>
      <p className="plan-reason">{resume && `Günlük öneri · ${lesson?.title ?? headline}. `}{reason}</p>
      {!planComplete && !stopped && !targetReached && <details aria-label="Günlük çalışma sırası">
        <summary>Bugünkü çalışma sırası</summary>
        <ul>{program.sequence.filter((item) => 'minutes' in item).map((item, index) =>
          <li key={index}>{activityLabel(item)} · {item.minutes} dk</li>)}
        {program.conditional.map(({ label, minutes }) => <li key={label}>{label} · {minutes} dk · Yanıtına bağlı</li>)}</ul>
      </details>}
      {!resume && program.alternatives.length > 0 && <div className="button-row">
        {program.alternatives.map((alternative, index) => <button className="link-button" key={index}
          onClick={() => choose(alternative)}>{activityLabel(alternative)} ile devam et</button>)}

      </div>}
    </details>
  </>
}

export function LessonStudy({ lesson, state, tasks, busy, onSubmit }: {
  lesson: Lesson; state: LearningState; tasks: ExerciseTask[]; busy: boolean
  onSubmit: (answers: Record<string, Answer>) => Promise<boolean>
}) {
  const writing = tasks.length === 1 && tasks[0].exercise.kind === 'open'
  const teaching = lesson.teaching
  const learningPath = teachingPaths[lesson.id]
  const beginnerGuide = russianBeginnerGuides[lesson.id]
  const repairs = lesson.pedagogy?.checks.filter(({ conceptId }) => tasks.some((task) => task.conceptId === conceptId) &&
    state.attempts.filter((attempt) => attempt.lessonId === lesson.id && attempt.conceptId === conceptId &&
      attempt.context === 'lesson').at(-1)?.evidence.outcome === 'incorrect') ?? []
  const session = useStudySession()
  const { step, supports } = session.draft
  const contextual = Boolean(learningPath || beginnerGuide) || tasks.some(({ exercise }) => contextActivityOf(exercise))
  const priorGuided = contextual && state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && context === 'lesson')
  const shortCheck = contextual && !supports.instruction && (priorGuided || step >= (teaching?.models.length ?? 0))
  const guided = shortCheck || !teaching || repairs.length > 0 || step >= teaching.models.length
  const chooseInstruction = contextual && !writing && !guided && step === 0 && !supports.instruction
  const language = state.profile.language
  const model = teaching?.models[step]
  const grammar = grammarDepth[lesson.id]
  const grammarNote = grammar?.notes[step]
  const pilotModel = step === 0 ? pilotModelForLesson(lesson.id) : undefined
  const localPilotReview = import.meta.env.DEV && import.meta.env.VITE_PILOT_AUDIO_REVIEW === '1'
    ? pilotAudioReviewSamplesForLesson(lesson.id) : []
  return <>
    {teaching && chooseInstruction && <section className="surface section">
      <h2>Önce kısa kontrol</h2>
      <p>{teaching.situation} Bu kullanıma aşinaysan örnekleri açmadan deneyebilirsin.</p>
      {(beginnerGuide || learningPath) && <><p><strong>Bu dersin hedefi</strong> · {beginnerGuide?.goal ?? learningPath?.focus}</p>
        <p>Bilmiyorsan örnekle başla. Kısa kontrolde takılırsan aynı ekrandan yardım açabilirsin.</p></>}
      <div className="button-row">
        <button type="button" className="primary" onClick={() => session.change({ step: teaching.models.length })}>Örnekleri atla ve dene</button>
        <button type="button" className="secondary" onClick={() => session.change({ supports: { instruction: true } })}>Örneklerle başla</button>
      </div>
    </section>}
    {teaching && !chooseInstruction && !writing && !guided && model && <article className="surface notes">
      {step === 0 && <><h2>Bu yapı ne işe yarar?</h2><p>{teaching.situation}</p><p>{lesson.recall}</p></>}
      <h2>{{ contrast: 'Anlam farkını gör', dialogue: 'Diyalogda nasıl kullanılır?', decoding: 'Harf ile sesi eşleştir',
        sequence: 'Olayları sıraya koy' }[teaching.approach]}</h2>
      <blockquote lang={language}>{model.phrase}</blockquote><p>{model.explanation}</p>
      {beginnerGuide && step === 0 && <section className="section">
        <h3>Kısa Türkçe açıklama</h3><p>{beginnerGuide.note}</p>
        {beginnerGuide.examples.length > 0 && <details className="russian-reading-help">
          <summary>Vurgu ve yaklaşık okunuşu göster</summary>
          <p>Önce Kiril örneğini oku. Okunuş yaklaşık bir yardımcıdır. Akut işareti vurgulu ünlüyü gösterir.</p>
          <dl>{beginnerGuide.examples.map(([cyrillic, reading]) => <div key={cyrillic}>
            <dt lang="ru">{cyrillic}</dt><dd>{reading}</dd>
          </div>)}</dl>
        </details>}
      </section>}
      <AudioPlayer key={step} audio={modelAudio(lesson.id, step, language, teaching.audioMode)}
        text={model.phrase} label="Cümleyi dinle" />
      {grammarNote && <section className="section">
        <h3>Yapı ve kullanım</h3>
        <p>{grammarNote.explanation}</p>
        <blockquote lang={language}>{grammarNote.example}</blockquote>
        <h3>Sık hata</h3>
        <p>{grammarNote.mistake}</p>
      </section>}
      {pilotModel && <details>
        <summary>{pilotModel.audio.kind === 'recording' && pilotModel.audio.synthetic
          ? 'Sentetik TTS örneği · puanlanmaz' : 'Telaffuz örneği'}</summary>
        <AudioPlayer audio={pilotModel.audio} text={pilotModel.transcript} label="Telaffuz örneğini dinle" />
        <blockquote lang={language}>{pilotModel.transcript}</blockquote>
        <small>{pilotModel.attribution}</small>
      </details>}
      {localPilotReview.length > 0 && <details className="section">
        <summary>Yerel Paket 2B TTS önizlemesi · puanlanmaz ({localPilotReview.length})</summary>
        <p>Yalnızca geliştirme önizlemesi. Bu sentetik sesler telaffuz veya dinleme değerlendirmesi değildir ve öğrenme kanıtı oluşturmaz.</p>
        {localPilotReview.map((sample) => <section className="surface section" key={sample.id}>
          <h3>{sample.id}</h3>
          <AudioPlayer audio={sample.audio} text={sample.transcript} label={`Yerel TTS kaydını dinle: ${sample.id}`} />
          <blockquote lang={language}>{sample.transcript}</blockquote>
          <small>{sample.attribution} · {sample.modelVersion} · Kullanıcı dinleme kabulü; uzman onayı değildir.</small>
        </section>)}
      </details>}
      <div className="button-row">
        {step > 0 && <button className="secondary" onClick={() => session.change({ step: step - 1 })}>Önceki örnek</button>}
        <button className="primary" onClick={() => session.change({ step: step + 1, supports: { instruction: true } })}>
          {step === teaching.models.length - 1 ? 'Rehberli pratiğe geç' : 'Sonraki örnek'}
        </button>
      </div>
      <LessonHelp state={state} lesson={lesson} />
    </article>}
    {teaching && (writing || guided) && (!shortCheck || repairs.length > 0) && <article className="surface notes">
      <h2>{writing ? 'Yazmadan önce' : repairs.length ? 'Hatanı farklı bir örnekle incele' : 'Cümleyi kurmaya hazırlan'}</h2>
      <p>{teaching.bridge}</p>
      {repairs.map((check) => <section key={check.conceptId}>
        <h3>{check.misconception}</h3>
        <p lang={language}><s>{check.incorrectExample}</s> → {check.correctExample}</p><p>{check.correction}</p>
        {grammar?.useInGuidedRepair && <p>{grammar.notes[lesson.concepts.findIndex(({ id }) => id === check.conceptId)]?.mistake}</p>}
      </section>)}
      {writing && <><p>Önceki kontrollü pratik tamamlandı. Bu yeni metin inceleme bekleyecek.</p><details open={supports.vocabulary ?? false} onToggle={(event) => {
        if (event.currentTarget.open !== Boolean(supports.vocabulary)) session.change({ supports: { vocabulary: event.currentTarget.open } })
      }}><summary>Kullanabileceğin ifadeler</summary><ul>{teaching.vocabulary.map(({ cardId, usage }) =>
        <li key={cardId}>{usage}</li>)}</ul></details></>}
      {writing && <p>{productionRequirements(state, lesson).vocabulary.filter(({ recalled }) => !recalled).length > 0
        ? 'Bazı ifadelerin yardımsız hatırlanması henüz doğrulanmadı. İfadelerden yararlanırsan bunu destek kullanımı olarak kaydet.'
        : 'İfadeleri kontrollü olarak hatırladın. Yeni metindeki kullanımın ayrıca incelenecek.'}</p>}
      {!writing && !repairs.length && <button className="secondary" onClick={() => session.change({ step: 0 })}>Örneklere dön</button>}
      <LessonHelp state={state} lesson={lesson} />
    </article>}
    {!teaching && !writing && <LessonNotes lesson={lesson} state={state} />}
    {(writing || guided) && <section className="section"><h2>{writing ? 'Kendi mesajını yaz' : shortCheck && !repairs.length ? 'Kısa kontrol' : 'Rehberli pratik'}</h2>
      {shortCheck && repairs.length === 0 && <button type="button" className="link-button"
        onClick={() => session.change({ step: 0, supports: { instruction: true } })}>{learningPath || beginnerGuide ? 'Örneklerle yardım al' : 'Kullanım örneklerini aç'}</button>}
      {writing && grammar && <p>{grammar.writingFocus}</p>}
      {writing && lesson.pedagogy && <details open={supports.rubric ?? false} onToggle={(event) => {
        if (event.currentTarget.open !== (supports.rubric ?? false)) session.change({ supports: { rubric: event.currentTarget.open } })
      }}><summary>Yazını kontrol etmek için ölçütler</summary>
        <ul>{lesson.pedagogy.rubric.map(({ criterion }) => <li key={criterion}>{criterion}</li>)}</ul>
      </details>}
      <ExerciseForm tasks={tasks} language={language} busy={busy} onSubmit={onSubmit} />
    </section>}
  </>
}

export function LessonNotes({ lesson, state }: { lesson: Lesson; state: LearningState }) {
  return <article className="surface notes">
    <h2>Ön bilgini yokla</h2><p>{lesson.recall}</p><p><small>Bu düşünme sorusu puanlanmaz; yanıtın öğrenme kaydı oluşturmaz.</small></p>
    <h2>Kural ve kullanım</h2>
    {lesson.pedagogy ? lesson.pedagogy.sections.map(({ title, explanation, example }) => <section className="section" key={title}>
      <h3>{title}</h3><p>{explanation}</p><blockquote lang={lesson.pedagogy?.language}>{example}</blockquote>
    </section>) : lesson.explanation.map((line) => <p key={line}>{line}</p>)}
    {lesson.examples.map((example) => <div className="example" key={example.correct}>
      <p><strong>Doğru</strong> {example.correct}</p>
      <p><strong>Düzelt</strong> <s>{example.incorrect}</s></p>
      <p>{example.note}</p>
    </div>)}
    <LessonHelp state={state} lesson={lesson} />
  </article>
}

export function LessonResults({ lesson, attempts, actions, state, renderOpenReview }: {
  lesson: Lesson; attempts: ExerciseAttempt[]; actions: ReactNode; state: LearningState; renderOpenReview: (attempt: ExerciseAttempt) => ReactNode
}) {
  const exercises = [...lesson.concepts.flatMap(({ variants }) => variants), lesson.production]
  const correct = attempts.filter(({ evidence }) => evidence.outcome === 'correct').length
  const scored = attempts.filter(({ evidence }) => evidence.source === 'deterministic').length
  return <>
    <header className="page-heading"><div><p className="eyebrow">{lesson.title}</p><h1>Ders sonucu</h1>
      <p>{scored ? `${correct} / ${scored} kesin yanıt doğru` : 'Yazın kaydedildi. Örnek ve ölçütlerle karşılaştırabilirsin.'}</p></div></header>
    <div className="feedback-list">{attempts.map((attempt) => {
      const exercise = exercises.find(({ id }) => id === attempt.exerciseId)
      if (!exercise) return null
      if (exercise.kind === 'open') return renderOpenReview(attempt)
      const { outcome } = attempt.evidence
      const activity = contextActivityOf(exercise)
      const coaching = coachingForAnswer(state, lesson, exercise, attempt)
      return <article className="surface feedback" key={attempt.id}>
        <span className={`status ${outcome}`}>{outcome === 'correct' ? 'Doğru' : outcome === 'incorrect' ? 'Tekrar çalışılacak' : 'İnceleme bekliyor'}</span>
        <h2>{exercise.prompt}</h2>
        {activity && <ContextSources activity={activity} />}
        <p className="yours" lang={state.profile.language}><strong>Yanıtın</strong> {Array.isArray(attempt.answer) ? attempt.answer.join(' · ') : attempt.answer}</p>
        {outcome === 'incorrect' && <p className="expected"><strong>Beklenen yanıt</strong> {
          Array.isArray(exercise.accepted) ? exercise.accepted.join(exercise.kind === 'fill' || exercise.kind === 'short' ? ' / ' : ' · ') : exercise.accepted}</p>}
        <p>{exercise.explanation}</p>
        {activity && outcome === 'incorrect' && <p><strong>Bakılacak ipucu</strong> {activity.cue}</p>}
        {attempt.evidence.outcome === 'correct' && <p>{usedAnswerSupport(attempt) ? 'Destekli uygulama' :
          attempt.context === 'transfer' ? 'Yeni bağlamda doğru kullanım' :
          attempt.context === 'delayed' ? 'Gecikmeli kontrolde doğru yanıt' :
          assessmentMode(exercise) === 'controlled_production' ? 'Kontrollü uygulama' : 'Kesin yanıtlı görev'}</p>}
        {outcome === 'incorrect' && lesson.pedagogy?.checks.filter(({ conceptId }) => conceptId === attempt.conceptId)
          .map((check) => <p key={check.conceptId}><strong>{check.misconception}</strong> <s>{check.incorrectExample}</s> → {check.correctExample}</p>)}
        {coaching && <InlineCoaching {...coaching} />}
      </article>
    })}</div>
    {actions}
  </>
}

export function ReviewCard({ card, index, total, busy, onRate }: {
  card: VocabularyItem; index: number; total: number; busy: boolean
  onRate: (result: 'again' | 'remembered') => Promise<void>
}) {
  const { draft, change } = useStudySession()
  const revealed = draft.supports.revealed
  return <article className="surface review-card">
    <p className="eyebrow">Kart {index + 1} / {total} · {card.partOfSpeech}</p>
    <h2>{card.term}</h2>
    {!revealed ? <button className="primary" onClick={() => change({ supports: { revealed: true } })}>Anlamı göster</button> : <>
      <p className="meaning">{card.meaning}</p>
      <blockquote>{card.example}</blockquote>
      <p>{card.context} · {card.grammar}</p>
      {card.pronunciation && <p>{card.pronunciation}</p>}
      <div className="button-row">
        <button className="secondary" disabled={busy} onClick={() => void onRate('again')}>Tekrar çalış</button>
        <button className="primary" disabled={busy} onClick={() => void onRate('remembered')}>Hatırladım</button>
      </div>
    </>}
  </article>
}

export { SkillProfile } from './ProgressView'
