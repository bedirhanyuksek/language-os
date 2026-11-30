import type { ReactNode } from 'react'
import { skillProfile } from '../domain/skill-profile'
import { activityLabel, dailyProgram } from '../domain/daily-program'
import { productionRequirements } from '../domain/instruction'
import { assessmentItem, placementEntry, placementProfileEvidence, placementSkills, shortPlacementStatus, shortSkillEvidence } from '../domain/adaptive-placement'
import { useStudySession } from './study-session-context'
import { coachingForAnswer } from '../domain/lesson-coaching'
import { InlineCoaching, LessonHelp } from './TutorPanel'
import type { Course, Lesson, VocabularyItem } from '../content/schema'
import { vocabularyIndex } from '../content/vocabulary'
import { pilotAudioReviewSamplesForLesson, pilotModelForLesson } from '../content/pilot-audio'
import { modelAudio } from '../content/teaching'
import { grammarDepth } from '../content/grammar-depth'
import { mapPlacement } from '../domain/assessment'
import { type Answer, type ExerciseAttempt, type Skill, type StudyPlan } from '../domain/model'
import type { ExerciseTask } from '../domain/pedagogy'
import { dueCards, masteryFor } from '../domain/progress'
import { speakingSuccesses } from '../domain/speaking'
import type { LearningState } from '../domain/state'
import { goalLabels, languageLabels, skillLabels } from './labels'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'
import { LearningIcon } from './LearningIcon'

export function Dashboard({ state, course, program, start, choose, continueLearning, resume, onCenter }: {
  state: LearningState; course: Course; program: ReturnType<typeof dailyProgram>; start: () => void; choose: (task: StudyPlan) => void
  continueLearning: (task: StudyPlan) => void
  resume?: { title: string; description: string; action: () => void }
  onCenter: () => void
}) {
  const { current: plan, progress, targetReached, planComplete, continuation, continuationReason, extraAlternative } = program
  const lesson = 'lessonId' in plan ? course.unit.lessons.find(({ id }) => id === plan.lessonId) : undefined
  const phaseTitles = { foundation: 'Önceki konuyu çalış', vocabulary: 'Kelimeleri öğren', reading: 'Okuma',
    listening: lesson?.teaching?.audioMode === 'script-practice' ? 'Diyalog metni' : 'Dinleme',
    transfer: 'Yeni bir örnek dene', delayed: 'Öğrendiklerini hatırla', revision: 'Yazını gözden geçir' }
  const headline = plan.kind === 'pedagogy' ? phaseTitles[plan.phase] : {
    lesson: lesson?.title, practice: 'Alıştırma', speaking: 'Konuşma', review: 'Kelime tekrarı', vocabulary: 'Yeni kelimeler',
    out_of_scope: 'Hedef seviyende ders yok', rest: 'Dinlenme günü', budget: 'Günlük çalışma sırası',
    complete: 'Rotayı tamamladın', assessment_gap: 'Bu konuya tekrar bak',
    prerequisite_wait: 'Önceki konu bekliyor', review_wait: 'Tekrar zamanı gelmedi',
  }[plan.kind]
  const action = { lesson: 'Derse başla', practice: 'Pratiğe başla', speaking: 'Konuşmayı hazırla',
    review: 'Kelimeleri tekrar et', vocabulary: 'Kelimeleri çalış', pedagogy: 'Çalışmayı aç' }
  const canContinue = continuation && 'minutes' in continuation
  const title = resume?.title ?? (targetReached ? 'Günlük hedef tamamlandı' : planComplete ? 'Günlük plan tamamlandı' : headline)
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
            canContinue ? <button className="light-button" onClick={() => continueLearning(continuation)}><LearningIcon name="play" />Öğrenmeye devam et</button> :
              'minutes' in plan ? <button className="light-button" onClick={start}><LearningIcon name="play" />{action[plan.kind]}</button> :
                plan.kind === 'assessment_gap' && <button className="light-button" onClick={start}>Açıklamayı yeniden aç</button>}
          {resume && targetReached && <p>Günlük hedef tamamlandı</p>}
          {!resume && canContinue && <p className="today-context">Sırada {activityLabel(continuation).toLocaleLowerCase('tr')} · Yaklaşık {continuation.minutes} dk</p>}
          {!resume && !canContinue && 'minutes' in plan && <p className="today-context">Yaklaşık {plan.minutes} dk</p>}
        </div>
      </section>
      <section className="surface today-goal" aria-label="Günlük çalışma özeti">
        <div className="today-goal-title"><LearningIcon name="target" /><h2>Günlük hedef</h2></div>
        <p className="plan-budget"><span className="visually-hidden">Günlük hedef </span><strong>{progress.targetUsed} / {state.profile.minutes} dk</strong></p>
        <progress aria-label="Günlük hedef" value={Math.min(progress.targetUsed, state.profile.minutes)} max={state.profile.minutes} />
        <dl className="today-summary">
          <div><dt><LearningIcon name="center" />Vadesi gelen tekrar</dt><dd>{program.due}</dd></div>
          <div><dt><LearningIcon name="today" />Ölçülen etkin süre</dt><dd>{progress.elapsedSeconds === undefined ? 'Kayıt yok' : formatActiveTime(progress.elapsedSeconds)}</dd></div>
          {progress.extraMinutes > 0 && <div><dt><LearningIcon name="progress" />Ek çalışma</dt><dd>Yaklaşık {progress.extraMinutes} dk</dd></div>}
        </dl>
        <button className="link-button" onClick={onCenter}>Çalışma Merkezi’ne git <LearningIcon name="arrow" /></button>
      </section>
    </div>
    <details className="today-details">
      <summary>Neden bu çalışma?</summary>
      <p className="plan-reason">{resume && `Günlük öneri · ${lesson?.title ?? headline}. `}{reason}</p>
      {planComplete && !canContinue && <p>{continuationReason ?? 'Şu anda açılabilecek ek çalışma yok.'}</p>}
      {!planComplete && <details aria-label="Günlük çalışma sırası">
        <summary>Bugünkü çalışma sırası</summary>
        <ul>{program.sequence.filter((item) => 'minutes' in item).map((item, index) =>
          <li key={index}>{activityLabel(item)} · {item.minutes} dk</li>)}
        {program.conditional.map(({ label, minutes }) => <li key={label}>{label} · {minutes} dk · Yanıtına bağlı</li>)}</ul>
      </details>}
      {!resume && (program.alternatives.length > 0 || extraAlternative) && <div className="button-row">
        {program.alternatives.map((alternative, index) => <button className="link-button" key={index}
          onClick={() => choose(alternative)}>{activityLabel(alternative)} ile devam et</button>)}
        {extraAlternative && <button className="link-button" onClick={() => continueLearning(extraAlternative)}>
          {extraAlternative.kind === 'vocabulary' ? 'Ek kelime çalışması' : 'Ek öğrenme etkinliği'}
        </button>}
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
  const repairs = lesson.pedagogy?.checks.filter(({ conceptId }) => tasks.some((task) => task.conceptId === conceptId) &&
    state.attempts.filter((attempt) => attempt.lessonId === lesson.id && attempt.conceptId === conceptId &&
      attempt.context === 'lesson').at(-1)?.evidence.outcome === 'incorrect') ?? []
  const session = useStudySession()
  const { step, supports } = session.draft
  const guided = !teaching || repairs.length > 0 || step >= teaching.models.length
  const language = state.profile.language
  const model = teaching?.models[step]
  const grammar = grammarDepth[lesson.id]
  const grammarNote = grammar?.notes[step]
  const pilotModel = step === 0 ? pilotModelForLesson(lesson.id) : undefined
  const localPilotReview = import.meta.env.DEV && import.meta.env.VITE_PILOT_AUDIO_REVIEW === '1'
    ? pilotAudioReviewSamplesForLesson(lesson.id) : []
  return <>
    {teaching && !writing && !guided && model && <article className="surface notes">
      {step === 0 && <><h2>Bu yapı ne işe yarar?</h2><p>{teaching.situation}</p><p>{lesson.recall}</p></>}
      <h2>{{ contrast: 'Anlam farkını gör', dialogue: 'Diyalogda nasıl kullanılır?', decoding: 'Harf ile sesi eşleştir',
        sequence: 'Olayları sıraya koy' }[teaching.approach]}</h2>
      <blockquote lang={language}>{model.phrase}</blockquote><p>{model.explanation}</p>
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
    {teaching && (writing || guided) && <article className="surface notes">
      <h2>{writing ? 'Yazmadan önce' : repairs.length ? 'Hatanı farklı bir örnekle incele' : 'Cümleyi kurmaya hazırlan'}</h2>
      <p>{teaching.bridge}</p>
      {repairs.map((check) => <section key={check.conceptId}>
        <h3>{check.misconception}</h3>
        <p lang={language}><s>{check.incorrectExample}</s> → {check.correctExample}</p><p>{check.correction}</p>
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
    {(writing || guided) && <section className="section"><h2>{writing ? 'Kendi mesajını yaz' : 'Rehberli pratik'}</h2>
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
    <h2>Önce hatırla</h2><p>{lesson.recall}</p>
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

export function LessonResults({ lesson, attempts, actions, state }: {
  lesson: Lesson; attempts: ExerciseAttempt[]; actions: ReactNode; state: LearningState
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
      const { outcome } = attempt.evidence
      const coaching = coachingForAnswer(state, lesson, exercise, attempt)
      return <article className="surface feedback" key={attempt.id}>
        <span className={`status ${outcome}`}>{outcome === 'correct' ? 'Doğru' : outcome === 'incorrect' ? 'Tekrar çalışılacak' : 'İnceleme bekliyor'}</span>
        <h2>{exercise.prompt}</h2>
        <p className="yours" lang={state.profile.language}><strong>Yanıtın</strong> {Array.isArray(attempt.answer) ? attempt.answer.join(' · ') : attempt.answer}</p>
        {exercise.kind === 'open' && <p className="expected"><strong>Örnek yanıt</strong> {exercise.sample}</p>}
        {outcome === 'incorrect' && exercise.kind !== 'open' && <p className="expected"><strong>Beklenen yanıt</strong> {
          Array.isArray(exercise.accepted) ? exercise.accepted.join(exercise.kind === 'fill' || exercise.kind === 'short' ? ' / ' : ' · ') : exercise.accepted}</p>}
        <p>{exercise.explanation}</p>
        {outcome === 'incorrect' && lesson.pedagogy?.checks.filter(({ conceptId }) => conceptId === attempt.conceptId)
          .map((check) => <p key={check.conceptId}><strong>{check.misconception}</strong> <s>{check.incorrectExample}</s> → {check.correctExample}</p>)}
        {exercise.kind === 'open' && lesson.pedagogy && <ul>{lesson.pedagogy.rubric.map(({ criterion, example }) =>
          <li key={criterion}>{criterion} · {example}</li>)}</ul>}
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

function evidenceOutcomeLabel(value: string) {
  return ({ correct: 'Doğru örnek', incorrect: 'Destek gerekiyor', review_required: 'İnceleme bekliyor',
    observed: 'Gözlem', unknown: 'Bilmiyorum', skipped: 'Ertelendi', unavailable: 'Ses erişilemedi', practiced: 'Puanlanmayan prova' } as Record<string, string>)[value] ?? value
}

function evidenceObservationLabel(value: string) {
  return ({ recognition: 'Tanıma', controlled_production: 'Kontrollü üretim', free_production: 'Serbest üretim',
    retention: 'Hatırlama', speaking_application: 'Sözlü uygulama', speaking_independent: 'Bağımsız konuşma' } as Record<string, string>)[value] ?? value
}

function evidenceSourceLabel(value: string) {
  return ({ transcript_assisted: 'Metin yardımıyla', audio_sample: 'Sesli yanıt', independent_adaptive_sample: 'Bağımsız yazılı yanıt',
    unscored_practice: 'Puanlanmayan çalışma', no_answer: 'Yanıt kaydedilmedi', independent_daily_transfer: 'Bağımsız ders aktarımı',
    support_source_unknown: 'Yardım koşulu bilinmiyor' } as Record<string, string>)[value] ?? value
}

function learnerResultLabel(value: string) {
  return ({ Doğru: 'Yanıt doğru', 'Destek gerekiyor': 'Ek pratik gerekiyor', Hatırlandı: 'Hatırlandı',
    'Tekrar gerekiyor': 'Tekrar gerekiyor', 'İnceleme bekliyor': 'Değerlendirme bekliyor', Gözlem: 'Gözlem kaydedildi' } as Record<string, string>)[value] ?? value
}

function learnerSupportLabel(value: string) {
  return ({ 'Ek destek açılmadı': 'Ek ipucu kullanılmadı', 'Yardım bilgisi bilinmiyor': 'Destek bilgisi yok',
    'Rapor içindeki yardım koşulları': 'Raporlanan destek koşulları' } as Record<string, string>)[value] ?? value
}

function learnerEvidenceLabel(value: string, skill: Skill) {
  if (value !== 'Başlangıç örneği') return value
  return skill === 'writing' ? 'Yazılı yanıt' : skill === 'speaking' ? 'Konuşma yanıtı' : 'Başlangıç yanıtı'
}

function isStartingAssessmentStage(stage: string) {
  return stage === 'Eski başlangıç örneği' || stage.startsWith('Öğretim öncesi ·') || stage.startsWith('Öğretim sonrası ·')
}

function learnerStageLabel(stage: string) {
  if (stage === 'Eski başlangıç örneği') return 'Başlangıç değerlendirmesi'
  if (stage.startsWith('Öğretim öncesi ·')) return stage.replace('Öğretim öncesi ·', 'Başlangıç değerlendirmesi ·')
  if (stage.startsWith('Öğretim sonrası ·')) return stage.replace('Öğretim sonrası ·', 'Öğretim sonrası çalışma ·')
  if (stage === 'Rehberli kontrollü uygulama' || stage === 'Rehberli tanıma') return 'Rehberli çalışma'
  return stage
}

const skillFocus: Record<Skill, string> = {
  grammar: 'Yapıyı yeni bir bağlamda kullan.',
  vocabulary: 'İfadeyi ipucu olmadan hatırla.',
  reading: 'Farklı bir metinde aynı bilgiyi bul.',
  listening: 'Bir kaydı metinsiz anlamlandır.',
  writing: 'Metni ölçütlerle gözden geçir.',
  speaking: 'Bir konuşma örneğini gözden geçir.',
}

function formatActiveTime(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)} dk ${seconds % 60} sn` : `${seconds} sn`
}

export function SkillProfile({ state, course, plan, now, timeZone, onEdit, onSkill, availableSkills }: {
  state: LearningState; course: Course; plan: StudyPlan; now: string; timeZone: string; onEdit?: () => void
  onSkill: (skill: Skill) => void; availableSkills: ReadonlySet<Skill>
}) {
  const writing = state.attempts.filter(({ evidence }) => evidence.skill === 'writing' && evidence.outcome === 'review_required')
  const speaking = state.speakingAssessments.flatMap(({ report }) => speakingSuccesses(report))
  const due = dueCards(state, now)
  const current = 'lessonId' in plan ? course.unit.lessons.find(({ id }) => id === plan.lessonId) : undefined
  const profileEvidence = placementProfileEvidence(state)
  const shortTrack = state.placementTrack?.policy === 'adaptive-v2' && state.placementTrack.completedAt ? state.placementTrack : undefined
  const shortStatus = shortTrack && shortPlacementStatus(shortTrack)
  const conflicts = shortTrack?.samples.length ? shortSkillEvidence(shortTrack).flatMap(({ skill, conflicts }) =>
    conflicts.map((band) => `${skillLabels[skill]} ${band}`)) : []
  const missing = profileEvidence.profiles.filter(({ skill, band }) =>
    (skill === 'grammar' || skill === 'reading' || skill === 'vocabulary') && band === null)
  const difficult = [...new Set(shortTrack?.samples.flatMap(({ itemId, result, status }) => {
    const item = assessmentItem(itemId)
    return item && (result === 'incorrect' || status === 'unknown') ? [item.focus] : []
  }))].slice(0, 3)
  const suggestedEntry = placementEntry(state)
  const entryLesson = suggestedEntry && course.unit.lessons.find(({ id }) => id === suggestedEntry.id)
  const recent = state.activity.slice(-5).reverse()
  const elapsed = state.activity.reduce<number | undefined>((seconds, { elapsedSeconds }) =>
    elapsedSeconds === undefined ? seconds : (seconds ?? 0) + elapsedSeconds, undefined)
  const historyDate = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone })
  const activityNames = { lesson: 'Ders çalışması', vocabulary: 'Kelime çalışması', review: 'Kelime tekrarı', speaking: 'Konuşma provası' }
  const proposalText = profileEvidence.proposal
    ? `Bağımsız örneklerle uyumlu başlangıç önerisi · ${profileEvidence.proposal}`
    : 'Seviye önerisi için henüz yeterli bağımsız örnek yok.'

  return <>
    <header className="page-heading learning-heading"><div><h1>Gelişimim</h1>
      <p className="eyebrow progress-language">{languageLabels[state.profile.language]}</p></div></header>
    <section className="progress-level-summary" aria-label="Başlangıç tahmini ve hedef seviye">
      <article className="surface progress-level-card">
        <h2>Başlangıç tahmini</h2>
        <strong className="progress-level-value">{state.profile.selfEstimateUnknown ? 'Belirtilmedi' : state.profile.estimate}</strong>
        <p>{state.profile.selfEstimateUnknown
          ? 'Başlangıç tahmini seçilmedi.'
          : 'Profilinde seçtiğin tahmin; ölçülmüş sonuç değildir.'}</p>
      </article>
      <article className="surface progress-level-card">
        <h2>Hedef seviyesi</h2>
        <strong className="progress-level-value">{state.profile.target}</strong>
        <p>Kişisel çalışma hedefin.</p>
      </article>
      <p className="progress-level-proposal" role="status">
        <LearningIcon name="progress" />
        <span>{proposalText}</span>
        {profileEvidence.proposal && <small>Başlangıç görevleri genel yeterlilik ölçümü değildir.</small>}
      </p>
      {shortStatus?.reason && <p>
        {shortStatus.count} soru · {{ balanced: 'Üç beceride başlangıç önerisi için tutarlı örnek oluştu.',
          insufficient: 'Banka, belirsiz kalan beceriler için farklı bir örnek sunamadı.',
          limit: 'Soru sınırına ulaşıldı.', time: 'Süre sınırına ulaşıldı.', manual: 'Günlük çalışmaya geçildi.' }[shortStatus.reason]}
        {missing.length > 0 && ` Seviye için yetersiz kanıt: ${missing.map(({ skill }) => skillLabels[skill]).join(', ')}.`}
      </p>}
      {!!difficult.length && <p><strong>Çalışılabilecek konular</strong> · {difficult.join(', ')}</p>}
      {!!conflicts.length && <p><strong>Yanıtların uyuşmadığı ölçümler</strong> · {conflicts.join(', ')}</p>}
      {shortTrack && suggestedEntry && entryLesson && <p><strong>Taramanın önerdiği ilk ders</strong> · {entryLesson.title}. {suggestedEntry.reason}</p>}
    </section>
    <div className="progress-metrics">
      <div className="surface"><LearningIcon name="progress" /><span>Çalışma kaydı</span><strong>{state.activity.length}</strong></div>
      <div className="surface"><LearningIcon name="today" /><span>Ölçülen etkin süre</span><strong className={elapsed === undefined ? 'progress-no-value' : undefined}>{elapsed === undefined ? 'Kaydedilmedi' :
        formatActiveTime(elapsed)}</strong></div>
    </div>
    <section className="section progress-overview" aria-label="Becerilerdeki son çalışmalar"><h2>Beceriler</h2><div className="skill-grid">{skillProfile(state, course, now).map((summary) => {
      const proposal = profileEvidence.profiles.find(({ skill }) => skill === summary.skill)
      const latestRecorded = summary.rows.filter(({ at }) => Date.parse(at) <= Date.parse(now)).at(-1)
      const pending = latestRecorded?.result === 'İnceleme bekliyor' ? latestRecorded : undefined
      const latestWork = summary.rows.filter(({ at, stage }) => Date.parse(at) <= Date.parse(now) && !isStartingAssessmentStage(stage)).at(-1)
      const status = proposal?.band ? 'Başlangıç değerlendirmesi' : pending ? 'Değerlendirme bekliyor' :
        summary.measured ? 'Seviye henüz belirlenmedi' : 'Henüz ölçülmedi'
      const measurementStyle = pending ? 'learning-chip-pending' : proposal?.band ? 'learning-chip-observed' : ''
      const displayedRow = latestWork ?? pending
      const canWork = availableSkills.has(summary.skill)
      const hasDetails = summary.rows.length > 0 || summary.instruction.length > 0 || Boolean(proposal?.band)
      const bandDate = proposal?.asOf ? historyDate.format(new Date(proposal.asOf)) : undefined
      return <article className="surface skill-card" key={summary.skill}>
        <h3><LearningIcon name={summary.skill} />{skillLabels[summary.skill]}</h3>
        <p className={`learning-chip ${measurementStyle}`}>{status}</p>
        {proposal?.band && <p className="skill-band-readout"><strong>{proposal.band}</strong>
          <span>{proposal.confidence === 'medium' ? 'Orta güven' : 'Düşük güven'}{bandDate && ` · ${bandDate}`}</span></p>}
        {displayedRow && <p className="skill-latest"><strong>{pending && !latestWork ? 'Bekleyen yanıt' : 'Son çalışma'}</strong>
          <span>{learnerEvidenceLabel(displayedRow.label, summary.skill)} · {learnerResultLabel(displayedRow.result)}</span>
          <small>{historyDate.format(new Date(displayedRow.at))}</small></p>}
        {!displayedRow && !proposal?.band && canWork && <p className="skill-focus">{skillFocus[summary.skill]}</p>}
        <div className="skill-actions">
          {canWork && <button className="link-button" onClick={() => onSkill(summary.skill)}
            aria-label={`${skillLabels[summary.skill]} çalış`}>Çalış <span aria-hidden="true">↗</span></button>}
          {hasDetails && <details>
            <summary>Değerlendirme ayrıntıları</summary>
            <p>{skillFocus[summary.skill]}</p>
            {proposal?.band && <p>Başlangıç değerlendirmesi · {proposal.band} · {proposal.confidence === 'medium' ? 'Orta' : 'Düşük'} güven · {bandDate}.</p>}
            {summary.instruction.length > 0 && <p>Öğretim örneğiyle çalışıldı · {summary.instruction.at(-1)}.</p>}
            {summary.latest.slice().reverse().map((row) => <p key={row.id}><strong>{row.label}</strong><br />
              {historyDate.format(new Date(row.at))} · {learnerStageLabel(row.stage)} · {learnerResultLabel(row.result)} · {learnerSupportLabel(row.help)}</p>)}
            {summary.comparison && <p>Bu haftanın eşleşen örnekleri · {summary.comparison.first.result} → {summary.comparison.latest.result}</p>}
            <p>{summary.next}</p>
          </details>}
        </div>
      </article>
    })}</div></section>
    {recent.length > 0 && <details className="surface section progress-history">
      <summary>Son çalışma kayıtları</summary>
      <ul>{recent.map((item) => <li key={item.id}>
        <span>{activityNames[item.kind]}{item.extraDay && ' · Ek çalışma'}</span>
        <time dateTime={item.at}>{historyDate.format(new Date(item.at))}</time>
      </li>)}</ul>
    </details>}
    <section className="surface section progress-route">
      <h2>Kişisel rota</h2>
      <p>Günlük {state.profile.minutes} dk · {state.profile.goals.map((goal) => goalLabels[goal]).join(', ')}</p>
      {!!state.profile.prioritySkills?.length && <p>Önceliklerin · {state.profile.prioritySkills.map((skill) => skillLabels[skill]).join(', ')}</p>}
      {current && <p><strong>{current.title} · {current.objective.level}</strong></p>}
      <details><summary>Rota ayrıntıları</summary>
        <p>{plan.reason}</p>
      </details>
      {due.length > 0 && <details><summary>Tekrar bekleyen {due.length} ifade</summary>
        <ul>{due.flatMap((id) => {
          const entry = vocabularyIndex(course).get(id)
          return entry ? [<li key={id} lang={course.language}>{entry.card.term}</li>] : []
        })}</ul>
      </details>}
      {onEdit && <button className="secondary" onClick={onEdit}>Hedef ve beceri önceliklerini düzenle</button>}
    </section>
    <details className="surface section profile-evidence">
      <summary>Başlangıç değerlendirmesi ayrıntıları</summary>
      <p><strong>{profileEvidence.proposal ? `Bağımsız örneklerle uyumlu başlangıç önerisi: ${profileEvidence.proposal}` : 'Öneri için henüz yeterli bağımsız örnek yok.'}</strong></p>
      <p>Bu sınırlı öneri, dil bilgisi, kelime ve okuma görevlerinden gelir. Dinleme, yazma ve konuşma için CEFR bandı henüz ölçülmüyor; hedef seviyen ölçüm sonucuna katılmaz.</p>
      {!shortTrack && suggestedEntry && entryLesson && <p><strong>Taramanın önerdiği ilk ders</strong> · {entryLesson.title}. {suggestedEntry.reason}</p>}
      {profileEvidence.evidenceIds.length > 0 && <ul>{profileEvidence.evidenceIds.map((id) => {
        const item = assessmentItem(id.slice(id.lastIndexOf(':') + 1))
        return <li key={id}>{item ? `${skillLabels[item.skill]} · ${item.focus}` : id}</li>
      })}</ul>}
      <h3>Görev düzeyindeki kanıt</h3>
      {profileEvidence.updates.length === 0 ? <p>Henüz tarama veya aktarım örneği yok.</p> : <ul>{profileEvidence.updates.map((row) => <li key={row.id}>
        <strong>{skillLabels[row.skill]} · {row.label}</strong> · {evidenceOutcomeLabel(row.outcome)} · {evidenceObservationLabel(row.observation)} · {evidenceSourceLabel(row.source)} · {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.at))}
      </li>)}</ul>}
    </details>
    <details className="section"><summary>Önceki başlangıç değerlendirmeleri</summary>
    {!!state.placementHistory?.length && <section className="section">
      <h2>Önceki taramalar</h2><p>Yeni tarama önceki örnekleri ve ders ilerlemeni saklar.</p>
      {state.placementHistory.map((track, index) => <article className="surface skill-card" key={`${track.startedAt}-${index}`}>
        <h3>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date(track.startedAt))}</h3>
        {!track.samples.length && <p>Henüz örnek yanıtlanmadı.</p>}
        <ul>{track.samples.map((sample) => {
          const item = assessmentItem(sample.itemId)
          return <li key={sample.itemId}>{item?.focus ?? sample.itemId} · {{ answered: sample.result === 'review_required' ? 'İnceleme bekliyor' : sample.result === 'correct' ? 'Doğru örnek' : 'Destek gerekiyor', unavailable: 'Ses erişilemedi', unknown: 'Bilmiyorum', skipped: 'Ertelendi', practiced: 'Puanlanmayan prova' }[sample.status]}</li>
        })}</ul>
      </article>)}
    </section>}
    {state.placementTrack && <section className="section">
      <h2>Beceriye göre başlangıç kanıtı</h2>
      <p>{shortTrack ? 'Beceri düzeyleri, farklı konulardaki bağımsız örneklere dayanır.' :
        'Ek örnekler çalışma takvimine yayılır. Günlük ders planını açabilirsin.'}</p>
      <div className="skill-grid">{placementSkills(state).map(({ skill, rows, pending }) => <article className="surface skill-card" key={skill}>
        <h3>{skillLabels[skill]}</h3>
        {!rows.some(({ sample }) => sample.status === 'answered') && <p>Ölçülmedi</p>}
        <ul>{rows.map(({ item, sample }) => <li key={item.id}>
          {item.focus} · {{ answered: sample.result === 'review_required' ? 'İnceleme bekliyor' :
            sample.result === 'correct' ? 'Doğru örnek' : 'Destek gerekiyor', unavailable: 'Ses erişilemedi',
            unknown: 'Bilmiyorum', skipped: 'Ertelendi', practiced: 'Puanlanmayan prova' }[sample.status]}
          {sample.mode === 'transcript' && ' · Metin yardımıyla'}
          {sample.mode === 'audio' && ' · Sentetik ses örneği'}
          {sample.timing === 'after_teaching' && ' · Öğretim sonrası örnek'}
          {sample.mode === 'text' && sample.result === 'incorrect' && item.exercise?.explanation !== item.focus &&
            <p>{item.exercise?.explanation}</p>}
        </li>)}</ul>
        {pending && <p>Uygun çalışma gününde ek örnek alınabilir.</p>}
      </article>)}</div>
    </section>}
    {state.placementTrack?.origin !== 'new' && <div className="skill-grid">{mapPlacement(state.attempts).map((item) => <article className="surface skill-card" key={item.skill}>
      <h2>{skillLabels[item.skill]}</h2><p>{
        item.status === 'sampled' ? `${item.correct} / ${item.total} doğru · Düşük güven` :
          item.status === 'review_required' ? 'Yazılı örnek inceleme bekliyor' : 'Ölçülmedi'
      }</p>
    </article>)}</div>}
    {course.placement.filter(({ exercise }) => exercise.kind === 'open').map(({ exercise }) => {
      if (exercise.kind !== 'open') return null
      const answer = state.attempts.find(({ exerciseId }) => exerciseId === exercise.id)?.answer
      if (!answer) return null
      return <article className="surface feedback" key={exercise.id}>
        <h2>Yazılı üretim örneği</h2><p className="yours" lang={state.profile.language}><strong>Yanıtın</strong> {answer}</p>
        <p className="expected"><strong>Örnek yanıt</strong> {exercise.sample}</p><p>{exercise.explanation}</p>
      </article>
    })}
    </details>
    <details className="section"><summary>Öğrenme kayıtları ve değerlendirme ayrıntıları</summary>
      <div className="skill-grid">
        <article className="surface skill-card"><h3>Yazma</h3><p>{writing.length
          ? `${writing.length} inceleme bekleyen yazı · ${writing.filter(({ context }) => context === 'revision').length} revizyon`
          : 'Henüz yazı örneği yok'}</p></article>
        <article className="surface skill-card"><h3>Konuşma</h3><p>{state.speakingAssessments.length
          ? `${state.speakingAssessments.length} kullanıcı onaylı dış rapor · ${speaking.length} bağımsız kullanım bildirimi`
          : 'Henüz bağımsız sözlü kullanım örneği yok'}</p></article>
      </div>
      <div className="skill-grid">{(['reading', 'listening', 'vocabulary'] as const).map((skill) => {
        const samples = state.attempts.filter((item) => item.context !== 'placement' && item.context !== 'diagnostic' && item.evidence.skill === skill)
        const scored = samples.filter(({ evidence }) => evidence.source === 'deterministic')
        const taught = samples.filter(({ context }) => context === 'vocabulary')
        return <article className="surface skill-card" key={skill}><h3>{skillLabels[skill]}</h3>
          <p>{scored.length ? `${scored.filter(({ evidence }) => evidence.outcome === 'correct').length} / ${scored.length} kesin yanıt doğru` : 'Henüz ölçülmedi'}</p>
          {skill === 'vocabulary' && <p>Tanıma {taught.filter(({ evidence }) => evidence.observation === 'recognition' && evidence.outcome === 'correct').length} ·
            Aktif hatırlama {taught.filter(({ evidence }) => evidence.observation === 'controlled_production' && evidence.outcome === 'correct').length} ·
            İnceleme bekleyen kullanım {taught.filter(({ evidence }) => evidence.outcome === 'review_required').length}</p>}
        </article>
      })}</div>
      {state.reviewHistory.length > 0 && <details><summary>Kelime tekrar geçmişi</summary><ul>
        {[...state.reviewHistory].reverse().map(({ cardId, at, result, mode }, index) => <li key={index}>
          {vocabularyIndex(course).get(cardId)?.card.term ?? cardId} ·
          {' '}{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(at))} ·
          {' '}{result === 'remembered' ? 'Hatırlandı' : 'Tekrar gerekiyor'} · {mode === 'typed' ? 'Yazılı hatırlama' : 'Öz bildirim'}
        </li>)}
      </ul></details>}
    </details>
    <details className="section"><summary>Derslerde toplanan kanıtlar</summary>
      <div className="curriculum">{course.unit.lessons.filter((lesson) => state.attempts.some(({ lessonId }) => lessonId === lesson.id)).map((lesson) => {
        const { observations } = masteryFor(state, lesson)
        const attempts = state.attempts.filter((item) => item.lessonId === lesson.id && item.context !== 'diagnostic')
        const comparison = lesson.pedagogy?.checks.flatMap(({ conceptId, transfer, delayed }) => {
          const first = attempts.find((item) => transfer.some(({ id }) => id === item.exerciseId))
          const latest = attempts.filter((item) => delayed.some(({ id }) => id === item.exerciseId)).at(-1)
          const concept = lesson.concepts.find(({ id }) => id === conceptId)
          return first && latest && concept ? [{ concept, first, latest }] : []
        }) ?? []
        const date = (value: string) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short' }).format(new Date(value))
        return <div className="curriculum-row" key={lesson.id}>
          <div><strong>{lesson.title}</strong>
            <small>{Object.keys(observations).length ? [
              ['Tanıma', observations.recognition], ['Kontrollü üretim', observations.controlled_production],
              ['Serbest yazı örneği', observations.free_production], ['Gecikmeli hatırlama', observations.retention],
              ['Dış konuşma raporu', observations.speaking_application],
              ['Bağımsız sözlü kullanım', observations.speaking_independent],
            ].filter(([, count]) => count).map(([label, count]) => `${label}: ${count}`).join(' · ') : 'Henüz gözlem yok'}</small>
            {lesson.concepts.map(({ id, label }) => {
              const latest = attempts.filter(({ conceptId, context }) => conceptId === id &&
                ['lesson', 'transfer', 'delayed'].includes(context)).at(-1)
              if (!latest) return null
              return <small key={id}>{label} · {latest.evidence.outcome === 'incorrect' ? 'Destek gerekiyor' :
                latest.context === 'delayed' ? 'Gecikmeli doğru kullanım' :
                  latest.context === 'transfer' ? 'Yeni bağlamda doğru kullanım' : 'Rehberli çalışma'}
                {latest.study?.supports.length ? ' · Destek kullanıldı' : ''}</small>
            })}
            {comparison.length > 0 && <details><summary>İlk ve gecikmeli denemeyi karşılaştır</summary>
              {comparison.map(({ concept, first, latest }) => <p key={concept.id}>
                <strong>{concept.label}</strong><br />
                {date(first.at)} · Yeni bağlam: {String(first.answer)} ({first.evidence.outcome === 'correct' ? 'doğru' : 'yanlış'})<br />
                {date(latest.at)} · Gecikmeli görev: {String(latest.answer)} ({latest.evidence.outcome === 'correct' ? 'doğru' : 'yanlış'})
              </p>)}
            </details>}
          </div>
        </div>
      })}</div>
    </details>
  </>
}
