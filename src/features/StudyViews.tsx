import { skillProfile } from '../domain/skill-profile'
import { activityLabel, dailyProgram } from '../domain/daily-program'
import { productionRequirements } from '../domain/instruction'
import { assessmentItem, placementProfileEvidence, placementSkills } from '../domain/adaptive-placement'
import { useStudySession } from './study-session-context'
import { coachingForAnswer } from '../domain/lesson-coaching'
import { InlineCoaching, LessonHelp } from './TutorPanel'
import type { Course, Lesson, VocabularyItem } from '../content/schema'
import { vocabularyIndex } from '../content/vocabulary'
import { curriculumCoverage } from '../content/curriculum/coverage'
import { pilotAudioReviewSamplesForLesson, pilotModelForLesson } from '../content/pilot-audio'
import { modelAudio } from '../content/teaching'
import { grammarDepth } from '../content/grammar-depth'
import { mapPlacement } from '../domain/assessment'
import { levelSchema, type Answer, type ExerciseAttempt, type StudyPlan } from '../domain/model'
import type { ExerciseTask } from '../domain/pedagogy'
import { bridgeLesson, needsBridge } from '../domain/diagnostic'
import { dueCards, isUnlocked, masteryFor, routeLessons } from '../domain/progress'
import { speakingSuccesses } from '../domain/speaking'
import type { LearningState } from '../domain/state'
import { goalLabels, languageLabels, languageMarks, pedagogyLabel, skillLabels } from './labels'
import { AudioPlayer } from './AudioPlayer'
import { ExerciseForm } from './ExerciseForm'

const statusLabels = {
  not_assessed: 'Başlanabilir', developing: 'Pratik gerekiyor', ready: 'Temel pratik tamam',
  retained: 'Gecikmeli aktarım gözlendi',
}

export function Curriculum({ course, state }: { course: Course; state: LearningState }) {
  const route = new Set(routeLessons(state, course))
  return <div className="curriculum">
    {course.unit.lessons.filter((lesson) => lesson !== bridgeLesson(course) || needsBridge(course, state, lesson)).map((lesson, index) => {
      const eligible = levelSchema.options.indexOf(lesson.objective.level) <= levelSchema.options.indexOf(state.profile.target)
      const outsideRoute = eligible && !route.has(lesson)
      const unlocked = eligible && !outsideRoute && isUnlocked(state, course, lesson)
      const status = masteryFor(state, lesson).status
      return <div className={unlocked ? 'curriculum-row' : 'curriculum-row locked'} key={lesson.id}>
        <span className={`step-icon ${unlocked ? 'available' : ''}`} aria-hidden>{String(index + 1).padStart(2, '0')}</span>
        <div><strong>{lesson.title}</strong><small>{lesson.objective.level} · {lesson.objective.description}</small></div>
        <span className={`status ${unlocked ? status : ''}`}>{!eligible ? 'Hedef seviyenin üzerinde' : outsideRoute ? 'Başlangıç rotasında' :
          unlocked ? statusLabels[status] : 'Ön koşul bekliyor'}</span>
      </div>
    })}
  </div>
}

export function Dashboard({ state, course, program, start, choose, continueLearning }: {
  state: LearningState; course: Course; program: ReturnType<typeof dailyProgram>; start: () => void; choose: (task: StudyPlan) => void
  continueLearning: (task: StudyPlan) => void
}) {
  const plan = program.current
  const lesson = 'lessonId' in plan ? course.unit.lessons.find(({ id }) => id === plan.lessonId) : undefined
  const scriptPractice = plan.kind === 'pedagogy' && plan.phase === 'listening' && lesson?.teaching?.audioMode === 'script-practice'
  const headline = plan.kind === 'pedagogy' ? pedagogyLabel(plan.phase, scriptPractice) : {
    lesson: lesson?.title, practice: 'Hedefli pratik', speaking: 'Sesli pratik',
    review: 'Kelime tekrarı', vocabulary: 'Bağımsız kelime çalışması',
    out_of_scope: 'Hedef seviyende ders yok', rest: 'Dinlenme günü', budget: 'Günlük çalışma sırası',
    complete: 'Yayımlanan rota sonu', assessment_gap: 'Öğrenme desteği gerekiyor',
    prerequisite_wait: 'Ön koşul bekleniyor', review_wait: 'Tekrar zamanı gelmedi',
  }[plan.kind]
  const action = { lesson: 'Derse başla', practice: 'Pratiğe başla', speaking: 'Konuşmayı hazırla', review: 'Kelimeleri tekrar et',
    vocabulary: 'Kelimeleri çalış' }
  const date = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
  const { progress, targetReached, planComplete, continuation, continuationReason, extraAlternative } = program
  const observed = progress.elapsedSeconds
  const recent = progress.activity.slice(-3).reverse()
  const activityTitle = ({ kind, itemId }: (typeof recent)[number]) => {
    if (kind === 'lesson') return course.unit.lessons.find(({ id }) => id === itemId)?.title
    if (kind === 'speaking') return 'Konuşma uygulaması'
    const word = vocabularyIndex(course).get(itemId)?.card.term
    return kind === 'review' ? (word ? `Tekrar · ${word}` : 'Kelime tekrarı') : 'Bağımsız kelime çalışması'
  }
  return <>
    <header className="page-heading"><div><p className="eyebrow">Çalışma alanı</p><h1>Bugünkü plan</h1></div><span className="date">{date}</span></header>
    <section className="plan-cover">
      <div>
        <p className="eyebrow">{languageLabels[course.language]} <span>·</span> {lesson?.objective.level ?? course.level}{'minutes' in plan && <> <span>·</span> {plan.minutes} dk</>}</p>
        <h2>{targetReached ? 'Günlük hedef tamamlandı' : planComplete ? 'Günlük plan tamamlandı' : headline}</h2>
        {lesson && <p className="objective">{lesson.objective.description}</p>}
        <p className="plan-reason">{'minutes' in plan && <strong>Neden bu çalışma? </strong>}{scriptPractice ? 'Konuşmacıların görüşlerini metinden karşılaştır ve cevaplarını kontrol et.' : plan.reason}</p>
        <p className="plan-budget">Günlük hedef {state.profile.minutes} dk · Tamamlanan tahmini süre {program.used} dk
          {progress.extraMinutes > 0 && ` · Ek çalışma ${progress.extraMinutes} dk (tahmini)`}</p>
        {observed !== undefined && <p>Ölçülen etkin süre {Math.floor(observed / 60)} dk {observed % 60} sn</p>}
        {'minutes' in plan && <button className="light-button" onClick={start}>{plan.kind === 'pedagogy' ? 'Çalışmayı aç' : action[plan.kind]} <span aria-hidden>↗</span></button>}
        {plan.kind === 'assessment_gap' && <button className="light-button" onClick={start}>Açıklamayı yeniden aç</button>}
        {continuation && 'minutes' in continuation && <div className="section">
          <p>Ek çalışma · {activityLabel(continuation)} · Yaklaşık {continuation.minutes} dk</p>
          <button className="light-button" onClick={() => continueLearning(continuation)}>Öğrenmeye devam et <span aria-hidden>↗</span></button>
          {extraAlternative && <button className="light-button" onClick={() => continueLearning(extraAlternative)}>
            {extraAlternative.kind === 'vocabulary' ? 'Ek kelime çalışması' : 'Ek öğrenme etkinliği'}
          </button>}
        </div>}
        {planComplete && !continuation && <p>Şu anda açılabilecek ek çalışma yok. {continuationReason}</p>}
      </div>
      <div className="cover-type" aria-hidden="true" lang={course.language}>{languageMarks[course.language]}</div>
    </section>
    {recent.length > 0 && <section className="surface section">
      <h2>Son tamamlanan çalışmalar</h2>
      <ul>{recent.map((item) => <li key={item.id}>{activityTitle(item)}{item.extraDay && ' · Ek çalışma'}</li>)}</ul>
    </section>}
    {!planComplete && <section className="surface section" aria-label="Günlük çalışma sırası">
      <h2>Bugünkü çalışma sırası</h2>
      <ol>{program.sequence.filter((item) => 'minutes' in item).map((item, index) => <li key={index}>
        <strong>{activityLabel(item)}</strong>{'minutes' in item && ` · ${item.minutes} dk`}
        {index > 0 && <p>{item.reason}</p>}
      </li>)}{program.conditional.map((block) => <li key={block.label}>
        <strong>{block.label}</strong> · {block.minutes} dk · Yanıtına bağlı
        <p>{block.dependency}</p>
      </li>)}</ol>
      <p>Sıra ve koşullu adımlar için ayrılan tahmini {program.scheduled} dk · Günlük hedefte kalan {program.remaining} dk</p>
      <p>Sıradaki adım · {program.next}</p>
      <p>Her yanıttan sonra kalan sıra güncellenir. Henüz açılmayan adım yanıtına bağlıdır.</p>
      {program.due > 0 && <p>Vadesi gelen {program.due} kart · Bugün sırada bekleyen {program.deferred} kart. Bekleyen kartların vadesi korunur.</p>}
      {program.alternatives.map((alternative, index) => <button className="secondary" key={index}
        onClick={() => choose(alternative)}>{activityLabel(alternative)} ile devam et</button>)}
    </section>}
    <section className="section">
      <div className="section-heading"><div><p className="eyebrow">Yayımlanan dersler</p><h2>{course.unit.title}</h2></div></div>
      <p>Yayımlanan çalışma düzeyleri {Array.from(new Set(course.unit.lessons.map(({ objective }) => objective.level))).sort().join(', ')}. Her düzeyde seçili kazanımlar bulunur.</p>
      <Curriculum course={course} state={state} />
      <details className="surface section">
        <summary>A1–C2 kapsamı</summary>
        {curriculumCoverage(course).map(({ level, lessons, function: communication }) => <p key={level}>
          <strong>{level}</strong> · {lessons.length ? `${lessons.length} yayımlanan ders · Seçili kazanımlar` : 'Yayımlanan ders yok'}<br />
          <small>Hedef kapsam · {communication}</small>
        </p>)}
      </details>
    </section>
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

export function LessonResults({ lesson, attempts, onContinue, state }: {
  lesson: Lesson; attempts: ExerciseAttempt[]; onContinue: () => void; state: LearningState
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
    <button className="primary" onClick={onContinue}>Günlük plana dön <span aria-hidden>→</span></button>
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
  return ({ transcript_assisted: 'Metin yardımıyla', audio_sample: 'Ses örneği', independent_adaptive_sample: 'Bağımsız tarama görevi',
    unscored_practice: 'Puanlanmayan prova', no_answer: 'Yanıt yok', independent_daily_transfer: 'Bağımsız ders aktarımı',
    support_source_unknown: 'Yardım koşulu bilinmiyor' } as Record<string, string>)[value] ?? value
}

export function SkillProfile({ state, course, plan, now, onEdit }: { state: LearningState; course: Course; plan: StudyPlan; now: string; onEdit?: () => void }) {
  const writing = state.attempts.filter(({ evidence }) => evidence.skill === 'writing' && evidence.outcome === 'review_required')
  const speaking = state.speakingAssessments.flatMap(({ report }) => speakingSuccesses(report))
  const due = dueCards(state, now)
  const current = 'lessonId' in plan ? course.unit.lessons.find(({ id }) => id === plan.lessonId) : undefined
  const profileEvidence = placementProfileEvidence(state)
  return <>
    <header className="page-heading"><div><p className="eyebrow">{languageLabels[state.profile.language]}</p>
      <h1>Beceri profili</h1><p>Başlangıç örnekleri. Kendi seviye tahminin ölçüm sonucuna katılmaz.</p></div></header>
    <section className="surface section">
      <h2>Kişisel rota</h2>
      <p>Hedef {state.profile.target} · Günlük {state.profile.minutes} dk · {state.profile.goals.map((goal) => goalLabels[goal]).join(', ')}</p>
      {state.profile.selfEstimateUnknown && <p>Seviyen kendi tahmininle belirlenmedi; başlangıç örnekleri yön veriyor.</p>}
      {!!state.profile.prioritySkills?.length && <p>Önceliklerin · {state.profile.prioritySkills.map((skill) => skillLabels[skill]).join(', ')}</p>}
      <p>{current && <strong>{current.title} · Çalışılan bant {current.objective.level}. </strong>}{plan.reason}</p>
      <p>CEFR yeterliği için bu örneklerin kanıt gücü sınırlı.</p>
      {due.length > 0 && <p>Tekrar bekleyen ifadeler: {course.unit.lessons.flatMap(({ vocabulary }) => vocabulary)
        .filter(({ id }) => due.includes(id)).map(({ term }) => term).join(', ')}</p>}
      {onEdit && <button className="secondary" onClick={onEdit}>Hedef ve beceri önceliklerini düzenle</button>}
    </section>
    <details className="surface section profile-evidence">
      <summary>Gözlenen seviye aralığı ve kaynaklar</summary>
      <p><strong>{profileEvidence.proposal ? `Örneklerle uyumlu öneri: ${profileEvidence.proposal}` : 'Henüz yeterli bağımsız örnek yok'}</strong></p>
      <p>Bu öneri, aynı banttaki bağımsız dil bilgisi ve kelime örnekleri ile iki farklı okuma görevi ister. Hedef seviyenden ve öz tahmininden ayrı gösterilir.</p>
      {profileEvidence.evidenceIds.length > 0 && <ul>{profileEvidence.evidenceIds.map((id) => {
        const item = assessmentItem(id.slice(id.lastIndexOf(':') + 1))
        return <li key={id}>{item ? `${skillLabels[item.skill]} · ${item.focus}` : id}</li>
      })}</ul>}
      <h3>Görev düzeyindeki kanıt</h3>
      {profileEvidence.updates.length === 0 ? <p>Henüz tarama veya aktarım örneği yok.</p> : <ul>{profileEvidence.updates.map((row) => <li key={row.id}>
        <strong>{skillLabels[row.skill]} · {row.label}</strong> · {evidenceOutcomeLabel(row.outcome)} · {evidenceObservationLabel(row.observation)} · {evidenceSourceLabel(row.source)} · {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.at))}
      </li>)}</ul>}
    </details>
    <section className="section"><h2>Becerilerdeki son çalışmalar</h2><div className="skill-grid">{skillProfile(state, course, now).map((summary) => {
      const proposal = profileEvidence.profiles.find(({ skill }) => skill === summary.skill)
      return <article className="surface skill-card" key={summary.skill}>
        <h3>{skillLabels[summary.skill]}</h3>
        {proposal?.band
          ? <p><strong>Geçici başlangıç bulgusu · {proposal.band}</strong><br />Güven {proposal.confidence === 'medium' ? 'orta' : 'düşük'} · {proposal.asOf ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date(proposal.asOf)) : 'tarih yok'}</p>
          : <p>Geçici başlangıç bulgusu yok · yeterli bağımsız kanıt bekleniyor</p>}
        {!!proposal?.evidenceIds.length && <p>Örnekler · {proposal.evidenceIds.map((id) => assessmentItem(id.slice(id.lastIndexOf(':') + 1))?.focus ?? id).join(' · ')}</p>}
        {!summary.measured && <p>Henüz ölçülmedi</p>}
        {summary.instruction.length > 0 && <p>Öğretim örneğiyle çalışıldı · {summary.instruction.at(-1)}. Bağımsız kullanım ayrıca kontrol edilir.</p>}
        {summary.latest.map((row) => <p key={row.id}><strong>{row.label}</strong><br />{row.stage} · {row.result} · {row.help}</p>)}
        <p>Sıradaki ihtiyaç · {summary.next}</p>
        {summary.comparison ? <p>Son haftanın karşılaştırılabilir örnekleri · {summary.comparison.first.result} → {summary.comparison.latest.result}. Yeni bağlam ve yardım koşulları eşleşiyor.</p>
          : <p>Haftalık karşılaştırma için eşleşen iki örnek henüz yok.</p>}
      </article>
    })}</div></section>
    <details className="section"><summary>Başlangıç kanıtlarının ayrıntısı</summary>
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
      <p>Ek örnekler çalışma takvimine yayılır. Günlük ders planını açabilirsin.</p>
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
    <details className="section"><summary>Uygulamada toplanan kanıtların ayrıntısı</summary>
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
          {course.unit.lessons.flatMap(({ vocabulary }) => vocabulary).find(({ id }) => id === cardId)?.term} ·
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
