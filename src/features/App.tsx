import { useCallback, type ReactNode, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { catalog } from '../content/catalog'
import { vocabularyIndex, vocabularyPool } from '../content/vocabulary'
import { beginSpeaking, finishLesson, finishPlacement, finishDiagnostic, finishReview, finishPedagogy, finishTypedReview, finishPoolVocabulary, importReport, lessonTasks, isUnlocked, poolVocabularyTasks } from '../domain/progress'
import { dailyProgram } from '../domain/daily-program'
import { assessmentItem, beginPlacementTrack, finishMiniPlacement, finishPlacementTrack, hasOpenPlacementDraft, nextPlacementItem, placementDraftContent, placementRouteAllowed, recordPlacementSample, rescreenPlacementTrack, SHORT_PLACEMENT_LIMIT, upcomingPlacement } from '../domain/adaptive-placement'
import { PlacementView } from './PlacementView'
import { nextDiagnostic } from '../domain/diagnostic'
import type { Course, Lesson } from '../content/schema'
import { phaseMinutes, resolveExerciseStudy, studyContentRevision, studyKey, type StudyDefinition, type StudyDraft, type StudyTask } from '../domain/study-session'
import { vocabularyMinutes } from '../domain/vocabulary-load'
import { StudySession } from './StudySession'
import type { StudyControls } from './study-session-context'
import { DiagnosticView } from './DiagnosticView'
import { phaseTasks, gradeVocabularyRecall, receptionTask } from '../domain/pedagogy'
import type { Answer, ExerciseAttempt, Language, PedagogyPhase } from '../domain/model'
import { initialState, type LearningState } from '../domain/state'
import { IndexedLearningRepository, localLearningOrigin, parseBackup, studyCursor, type QuarantineNotice } from '../persistence/repository'
import type { MigrationIssue } from '../persistence/migration'
import { StorageAccessError, storageIssue as describeStorageIssue, type StorageIssue } from '../persistence/storage-error'
import { ExerciseForm } from './ExerciseForm'
import { SpanishPlacement } from './SpanishPlacement'
import { languageLabels, skillLabels } from './labels'
import { LearningIcon } from './LearningIcon'
import { ProfileForm } from './ProfileForm'
import { TutorSettings } from './TutorPanel'
import { Settings } from './Settings'
import { SpeakingView } from './SpeakingView'
import { Dashboard, LessonStudy, LessonNotes, LessonResults, ReviewCard, SkillProfile } from './StudyViews'
import { RoadmapView } from './RoadmapView'
import { initialCenterSelection, StudyCenter, type CenterSelection } from './StudyCenter'
import { buildStudyCenter, type CenterBudget } from '../domain/study-center'

type ExtraStudy = Pick<StudyDraft, 'extraDay' | 'extraOrigin' | 'extraBudget'>
type ResolvedStudy = { definition: StudyDefinition; previousLesson?: Lesson }
type Screen = (
  | { type: 'home' | 'roadmap' | 'center' | 'skills' | 'settings' | 'diagnostic' | 'assessment' | 'assessment-paused' }
  | { type: 'lesson' | 'speaking' | 'explanation'; lessonId: string }
  | { type: 'pedagogy'; phase: PedagogyPhase; lessonId: string; vocabularyCardIds?: string[] }
  | { type: 'pedagogy-results'; phase: PedagogyPhase; lessonId: string; attempts: ExerciseAttempt[]; retryListening?: boolean; previousLesson?: Lesson }
  | { type: 'results'; lessonId: string; attempts: ExerciseAttempt[]; previousLesson?: Lesson }
  | { type: 'review'; cardIds: string[]; index: number }
  | { type: 'vocabulary'; cardIds: string[] }
  | { type: 'vocabulary-results'; cardIds: string[]; attempts: ExerciseAttempt[] }
) & ExtraStudy

function extraStudy({ extraDay, extraOrigin, extraBudget }: ExtraStudy): ExtraStudy {
  return { extraDay, extraOrigin, extraBudget }
}

const PedagogyView = lazy(() => import('./PedagogyView').then((module) => ({ default: module.PedagogyView })))
const PedagogyResults = lazy(() => import('./PedagogyView').then((module) => ({ default: module.PedagogyResults })))
const TypedReview = lazy(() => import('./PedagogyView').then((module) => ({ default: module.TypedReview })))
const VocabularyPractice = lazy(() => import('./PedagogyView').then((module) => ({ default: module.VocabularyPractice })))

const repository = new IndexedLearningRepository()
const nowISO = () => new Date().toISOString()

function withStudyBudget(state: LearningState, budget: number) {
  return state.profile.minutes === budget ? state : { ...state, profile: { ...state.profile, minutes: budget } }
}

function defineStudy(state: LearningState, course: Course, task: StudyTask, now: string, resumeRevision?: string): ResolvedStudy | undefined {
  const lesson = 'lessonId' in task ? course.unit.lessons.find(({ id }) => id === task.lessonId) : undefined
  if (lesson && !isUnlocked(state, course, lesson)) return
  const selected = task.kind === 'pedagogy' ? task.vocabularyCardIds : undefined
  const supplemental = new Set(lesson?.vocabulary.filter((card) => card.supplemental).map(({ id }) => id))
  // Supplemental cards do not change the content revision of pre-existing lesson drafts.
  const teaching = lesson?.teaching && supplemental.size
    ? { ...lesson.teaching, vocabulary: lesson.teaching.vocabulary.filter(({ cardId }) => !supplemental.has(cardId) || selected?.includes(cardId)) }
    : lesson?.teaching
  let itemIds: string[] = []
  let minutes = 0
  let content: unknown
  let exercises: ReturnType<typeof resolveExerciseStudy> | undefined
  let reason: StudyDefinition['reason'] = 'new_learning'
  if (task.kind === 'placement' && !state.placementAt) {
    itemIds = course.placement.map(({ exercise }) => exercise.id)
    content = course.placement
  }
  if (task.kind === 'placement') reason = 'new_assessment'
  if (task.kind === 'assessment') {
    const item = assessmentItem(task.itemId)
    if (item && state.placementTrack && (state.placementTrack.policy !== 'adaptive-v2' || !state.placementTrack.completedAt) &&
      placementRouteAllowed(state.placementTrack, item, state.profile.language) &&
      !state.placementTrack.samples.some(({ itemId }) => itemId === item.id)) {
      itemIds = [item.id]
      content = placementDraftContent(state.placementTrack, item)
      reason = 'new_assessment'
    }
  }
  if (task.kind === 'diagnostic' && state.placementAt) {
    reason = 'new_assessment'
    const diagnostic = nextDiagnostic(course, state)
    if (diagnostic) {
      itemIds = [diagnostic.exercise.id]
      content = [diagnostic.exercise, diagnostic.passage, diagnostic.audio]
    }
  }
  if (task.kind === 'lesson' && lesson) {
    const tasks = lessonTasks(state, lesson)
    itemIds = tasks.map(({ exercise }) => exercise.id)
    exercises = resolveExerciseStudy(lesson, tasks, [teaching, lesson.pedagogy?.rubric], resumeRevision)
    const writing = tasks.every(({ exercise }) => exercise.kind === 'open')
    minutes = writing ? 3 : lesson.minutes
    if (writing) reason = 'new_assessment'
    else if (state.attempts.some(({ lessonId, context, evidence }) =>
      lessonId === lesson.id && context === 'lesson' && evidence.outcome === 'incorrect')) reason = 'guided_repair'
  }
  if (task.kind === 'pedagogy' && lesson) {
    const tasks = phaseTasks(state, lesson, task.phase, now, selected)
    itemIds = tasks.map(({ exercise }) => exercise.id)
    const reception = task.phase === 'reading' || task.phase === 'listening' ? receptionTask(state, lesson, task.phase) : undefined
    const vocabulary = task.phase === 'vocabulary' ? lesson.vocabulary.filter(({ id }) => !supplemental.has(id) || selected?.includes(id)) : undefined
    exercises = resolveExerciseStudy(lesson, tasks, [reception?.material, teaching, vocabulary], resumeRevision)
    minutes = selected ? vocabularyMinutes(selected.length) : phaseMinutes[task.phase]
    reason = task.phase === 'foundation' ? 'prerequisite' : task.phase === 'delayed' ? 'due_review' :
      task.phase === 'revision' ? 'writing_revision' : task.phase === 'vocabulary' ? 'new_learning' : 'new_assessment'
  }
  if (task.kind === 'review' && state.reviews.some(({ cardId, dueAt }) => cardId === task.cardId && dueAt <= now)) {
    const entry = vocabularyIndex(course).get(task.cardId)
    if (entry) {
      itemIds = [task.cardId]
      content = [entry.card, entry.learning]
    }
    minutes = 1
    reason = 'due_review'
  }
  if (task.kind === 'vocabulary' && state.placementAt &&
      !task.cardIds.some((id) => state.reviews.some(({ cardId }) => cardId === id))) {
    const tasks = poolVocabularyTasks(course, task.cardIds)
    itemIds = tasks.map(({ exercise }) => exercise.id)
    content = [tasks, task.cardIds.map((id) => vocabularyPool(course).get(id)?.card)]
    minutes = vocabularyMinutes(task.cardIds.length)
  }
  if (!itemIds.length) return
  return {
    definition: { task, itemIds, minutes, reason, budget: state.profile.minutes, contentVersion: course.version,
      contentRevision: exercises?.contentRevision ?? studyContentRevision(content) },
    previousLesson: exercises?.previousLesson,
  }
}

function resolveDraft(state: LearningState, course: Course, draft: StudyDraft) {
  const current = defineStudy(withStudyBudget(state, draft.budget), course, draft.task, draft.openedAt, draft.contentRevision)
  return current && studyKey(current.definition) === studyKey(draft) ? current : undefined
}

function resumeScreen(task: StudyTask): Screen {
  if (task.kind === 'review') return { type: 'review', cardIds: [task.cardId], index: 0 }
  if (task.kind === 'vocabulary') return { type: 'vocabulary', cardIds: task.cardIds }
  if (task.kind === 'lesson') return { type: 'lesson', lessonId: task.lessonId }
  if (task.kind === 'pedagogy') return { type: 'pedagogy', lessonId: task.lessonId, phase: task.phase, vocabularyCardIds: task.vocabularyCardIds }
  return { type: task.kind === 'diagnostic' || task.kind === 'assessment' ? task.kind : 'home' }
}


export function App() {
  const [centerSelections, setCenterSelections] = useState<Record<string, CenterSelection>>({})
  const [state, setState] = useState<LearningState>()
  const [ready, setReady] = useState(false)
  const [storageIssue, setStorageIssue] = useState<StorageIssue>()
  const [quarantine, setQuarantine] = useState<QuarantineNotice[]>([])
  const [allowNewProfile, setAllowNewProfile] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetBlocked, setResetBlocked] = useState(false)
  const [resetError, setResetError] = useState('')
  const resetInFlight = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [newLanguage, setNewLanguage] = useState<Language>()
  const [screen, setScreen] = useState<Screen>(() => ({
    type: new URLSearchParams(window.location.search).get('chatgpt') === 'return' ? 'settings' : 'home',
  }))
  const [now, setNow] = useState(nowISO)
  const inFlight = useRef(false)
  const studyQueue = useRef(Promise.resolve())
  const onStoredDraft = useCallback((profileId: string, draft: StudyDraft) => {
    setState((current) => {
      if (!current || current.profile.id !== profileId) return current
      const drafts = current.studyDrafts ?? []
      const prior = drafts.find(({ id }) => id === draft.id)
      if (prior && prior.revision >= draft.revision) return current
      return { ...current, studyDrafts: [...drafts.filter(({ id }) => id !== draft.id), draft] }
    })
  }, [])
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('chatgpt') === 'return') window.history.replaceState(null, '', '/')
    let active = true
    const unsubscribe = repository.onBlocked(() => {
      if (resetInFlight.current) setResetBlocked(true)
      else if (active) setStorageIssue(describeStorageIssue('upgrade', { name: 'BlockedError' }))
    })
    repository.openWorkspace().then(({ state: saved, quarantine: notices }) => {
      if (!active || resetInFlight.current) return
      setState(saved)
      setQuarantine(notices)
      setStorageIssue(undefined)
      setReady(true)
    }).catch((cause: unknown) => {
      if (!active || resetInFlight.current) return
      setStorageIssue(cause instanceof StorageAccessError
        ? describeStorageIssue(cause.operation, cause.cause, cause.issues) : describeStorageIssue('open', cause))
    })
    const timer = window.setInterval(() => setNow(nowISO()), 30_000)
    return () => { active = false; unsubscribe(); window.clearInterval(timer) }
  }, [])

  function go(next: Screen) {
    setNewLanguage(undefined)
    setError('')
    setNotice('')
    setNow(nowISO())
    setScreen(next)
    window.scrollTo(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }

  async function save(work: () => Promise<LearningState | undefined>, after?: (saved: LearningState) => void, missing?: () => void) {
    if (inFlight.current) return false
    inFlight.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await studyQueue.current
      const saved = await work()
      if (!saved) { missing?.(); return false }
      setState(saved)
      setNow(nowISO())
      after?.(saved)
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Öğrenme kaydı saklanamadı.')
      return false
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function update(change: (current: LearningState) => LearningState, after?: (saved: LearningState) => void) {
    return state ? save(() => repository.update(state.profile.id, change), after) : Promise.resolve(false)
  }

  async function resetLocalData() {
    if (!confirmReset || resetInFlight.current || inFlight.current) return
    resetInFlight.current = true
    setResetting(true)
    setResetError('')
    try {
      await repository.resetLocalData(window.location.origin)
      window.location.reload()
    } catch {
      setResetError('Yerel veriler sıfırlanamadı. Sayfayı yeniden yükleyip tekrar dene.')
      resetInFlight.current = false
      setResetting(false)
      setResetBlocked(false)
    }
  }

  const course = catalog[state?.profile.language ?? 'en']
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const assessment = state && nextPlacementItem(state, now, timeZone)
  const rescreenBlockedByDraft = state ? hasOpenPlacementDraft(state) : false
  function study(task: StudyTask, render: (session: StudyControls, previousLesson?: Lesson) => ReactNode) {
    const current = state
    if (!current) return
    const taskKey = JSON.stringify(task)
    const candidates = (current.studyDrafts ?? []).filter((draft) => JSON.stringify(draft.task) === taskKey).reverse()
      .map((draft) => ({ draft, resolved: resolveDraft(current, course, draft) }))
    const existing = candidates.find(({ resolved }) => resolved)
    const resolution = existing?.resolved ?? defineStudy(current, course, task, now)
    const definition = existing?.resolved ? { ...existing.resolved.definition, ...extraStudy(existing.draft),
      minutes: existing.draft.minutes, reason: existing.draft.reason } : resolution?.definition
    if (!definition) return <p className="notice">Bu çalışma değişti. Günlük plana dönüp yeni çalışmayı açabilirsin.</p>
    return <StudySession key={`${current.profile.id}:${studyKey(definition)}`} profileId={current.profile.id}
      definition={{ ...definition, ...extraStudy(definition.extraDay ? definition : screen) }}
      cursor={studyCursor(current)} repository={repository} queue={studyQueue} onStored={onStoredDraft}>
      {(session) => <>
        {resolution?.previousLesson
          ? <p className="notice">Taslak, kaydedildiği soru sürümüyle devam ediyor.</p>
          : candidates.some(({ resolved }) => !resolved) &&
            <p className="notice">Önceki taslağın yanıtları saklandı. Güncel sorular ayrı bir taslakta açıldı.</p>}
        {render(session, resolution?.previousLesson)}
      </>}
    </StudySession>
  }

  function completeStudy(session: StudyControls, change: (current: LearningState, previousLesson?: Lesson) => LearningState,
    after: (saved: LearningState) => void) {
    if (!state) return Promise.resolve(false)
    return save(() => {
      const draft = session.snapshot()
      return repository.completeStudy(state.profile.id, draft.id, draft.revision, draft.elapsedSeconds, (current, stored) => {
        const resolved = resolveDraft(current, course, stored)
        if (!resolved) throw new Error('Bu çalışma değişti. Günlük planı yeniden aç.')
        return { ...change(withStudyBudget(current, stored.budget), resolved.previousLesson), profile: current.profile }
      })
    }, after)
  }

  function placement(item: NonNullable<typeof assessment>, mini: boolean) {
    return study({ kind: 'assessment', itemId: item.id }, (session) => <PlacementView
      item={item} language={course.language} busy={busy} mini={mini}
      progress={state?.placementTrack?.policy === 'adaptive-v2'
        ? { current: state.placementTrack.samples.length + 1, limit: SHORT_PLACEMENT_LIMIT } : undefined}
      submit={(status, answer, audioPlayed, transcript) => completeStudy(session, (current) =>
        recordPlacementSample(current, item.id, { status, answer, audioPlayed, transcript, elapsedSeconds: session.snapshot().elapsedSeconds }, nowISO(), timeZone),
        (saved) => go(mini && !saved.placementAt ? { type: 'assessment' } : { type: 'skills' }))}
      leave={() => go({ type: mini ? 'assessment-paused' : 'home' })}
      startLearning={() => void update((current) => mini ? finishMiniPlacement(current, nowISO()) : finishPlacementTrack(current, nowISO()),
        () => go(mini ? { type: 'skills' } : { type: 'home' }))}
    />)
  }

  let content
  if (resetting) {
    content = <p role="status">{resetBlocked
      ? 'Sıfırlama bekliyor. Bu adresteki diğer Language OS sekmelerini kapat.'
      : 'Language OS veritabanı sıfırlanıyor…'}</p>
  } else if (screen.type === 'settings' && !state) {
    content = <><header className="page-heading"><h1>Ayarlar</h1></header><TutorSettings /></>
  } else if (!ready) {
    content = storageIssue ? <button className="primary" onClick={() => window.location.reload()}>Yeniden dene</button> : <p role="status" className="loading">Yerel kayıt açılıyor…</p>
  } else if (!state && quarantine.some(({ active }) => active) && !allowNewProfile) {
    content = <section className="surface">
      <h1>Önceki profil koruma altında</h1>
      <p>Önceki ilerleme henüz yüklenemedi. Teknik ayrıntıları paylaşarak uygun geçişin belirlenmesini sağlayabilirsin.</p>
      <button className="secondary" onClick={() => setAllowNewProfile(true)}>Ayrı bir yeni profille devam et</button>
    </section>
  } else if (!state || !course) {
    content = <div className="onboarding">
      <header className="onboarding-intro"><p className="eyebrow">Kişisel öğrenme stüdyosu</p>
        <h1>Öğrenme planını kur.</h1><p className="lede">Dilini, hedefini ve çalışma zamanını seç. Kısa bir taramayla başlayacağız.</p>
        <div className="specimen" aria-hidden="true">
          <span className="specimen-glyph specimen-latin" lang="en">Aa</span>
          <span className="specimen-glyph specimen-cyrillic" lang="ru">Яя</span>
          <span className="specimen-note specimen-note-latin">Latin · 26 harf</span>
          <span className="specimen-note specimen-note-cyrillic" lang="ru">Кириллица · 33 буквы</span>
        </div></header>
      <section className="surface onboarding-form">
        <ProfileForm busy={busy} onSave={(profile) => save(() => repository.create(beginPlacementTrack(initialState(profile), nowISO())), () => go({ type: 'home' }))} />
        <details><summary>Önceden kaydedilmiş bir yedeğin var mı?</summary>
          <SettingsRestore busy={busy} restore={(candidate) => save(() => repository.restore(candidate, undefined), () => go({ type: 'home' }))} />
        </details>
      </section>
    </div>
  } else if (newLanguage) {
    content = <section className="surface">
      <h1>{languageLabels[newLanguage]} çalışma planını kur</h1>
      <ProfileForm key={newLanguage} fixedLanguage={newLanguage} busy={busy} onSave={(profile) =>
        save(() => repository.switchLanguage(state.profile.id, newLanguage, beginPlacementTrack(initialState(profile), nowISO())), () => go({ type: 'home' }))} />
      <button className="secondary" disabled={busy} onClick={() => go({ type: 'home' })}>Vazgeç</button>
    </section>
  } else if (state.placementTrack && !state.placementAt && screen.type !== 'settings') {
    content = screen.type === 'assessment-paused' || !assessment
      ? <section className="surface section"><h1>Başlangıç taraması</h1>
        <p>Yerel kaydın saklandı. Tarama hazır olduğunda devam edebilir veya ilk dersi açabilirsin.</p>
        {assessment && <button className="primary" onClick={() => go({ type: 'assessment' })}>Devam et</button>}
        <button className="secondary" disabled={busy}
          onClick={() => void update((current) => finishMiniPlacement(current, nowISO()), () => go({ type: 'skills' }))}>Öğretime geç</button>
      </section> : placement(assessment, true)
  } else if (!state.placementAt && screen.type !== 'settings') {
    content = <>
      <header className="page-heading"><div><p className="eyebrow">{languageLabels[course.language]} · {course.placement.length} soru</p>
        <h1>Başlangıç taraması</h1><p>Elinden geldiğince yanıtla. Sonuçlar çalışma planın için ilk ipuçlarını verir.</p></div></header>
      {study({ kind: 'placement' }, (session) => {
        const submit = (answers: Record<string, Answer> | null) => completeStudy(session,
          (current) => finishPlacement(current, course, answers, nowISO()), () => go({ type: 'skills' }))
        return course.language === 'es'
          ? <SpanishPlacement course={course} busy={busy} onSubmit={submit} />
          : <ExerciseForm key={course.id} placement language={course.language} busy={busy}
            tasks={course.placement.map(({ exercise, objectiveId }) => ({ exercise, conceptId: objectiveId, label: skillLabels[exercise.skill] }))}
            onSubmit={submit} />
      })}
    </>
  } else {
    const program = dailyProgram(state, course, now, timeZone)
    const plan = program.current
    const profileId = state.profile.id
    const centerSelection = centerSelections[profileId] ?? initialCenterSelection(state.profile)
    function changeCenter(patch: Partial<CenterSelection>) {
      setCenterSelections((current) => ({ ...current, [profileId]: { ...(current[profileId] ?? centerSelection), ...patch } }))
    }
    function returnActions(extra: ExtraStudy) {
      const fromCenter = extra.extraOrigin === 'center'
      return <div className="button-row">
        {fromCenter && <button className="primary" onClick={() => go({ type: 'center' })}>Çalışma Merkezi’ne dön</button>}
        <button className={fromCenter ? 'secondary' : 'primary'} onClick={() => go({ type: 'home' })}>Günlük plana dön</button>
      </div>
    }
    const lesson = 'lessonId' in screen ? course.unit.lessons.find(({ id }) => id === screen.lessonId) : undefined
    const speakingSession = lesson && state.speakingSessions.find(({ lessonId }) => lessonId === lesson.id)

    function start(selectedPlan = plan, continuation: boolean | CenterBudget = false) {
      const plan = selectedPlan
      const extra: ExtraStudy = typeof continuation === 'number'
        ? { extraDay: program.progress.day, extraOrigin: 'center', extraBudget: continuation }
        : continuation ? { extraDay: program.progress.day } : {}
      if (plan.kind === 'assessment_gap') go({ type: 'explanation', lessonId: plan.lessonId })
      else if (plan.kind === 'review') go({ type: 'review', cardIds: plan.cardIds, index: 0, ...extra })
      else if (plan.kind === 'vocabulary') go({ type: 'vocabulary', cardIds: plan.cardIds, ...extra })
      else if (plan.kind === 'pedagogy') go({ type: 'pedagogy', phase: plan.phase, lessonId: plan.lessonId, vocabularyCardIds: plan.vocabularyCardIds, ...extra })
      else if (plan.kind === 'lesson' || plan.kind === 'practice') go({ type: 'lesson', lessonId: plan.lessonId, ...extra })
      else if (plan.kind === 'speaking') {
        const selected = course?.unit.lessons.find(({ id }) => id === plan.lessonId)
        if (selected) void update((current) => beginSpeaking(current, selected, nowISO(), crypto.randomUUID(), extra.extraDay, extra.extraOrigin),
          () => go({ type: 'speaking', lessonId: selected.id, ...extra }))
      }
    }

    const diagnostic = state.placementTrack?.origin === 'new' ? undefined : nextDiagnostic(course, state)
    const upcoming = state.placementTrack && upcomingPlacement(state, now, timeZone)
    const assessmentAction = assessment
      ? <section className="surface section"><p>Sıradaki ek örnek · {skillLabels[assessment.skill]} · {assessment.focus}</p>
        <button className="secondary" onClick={() => go({ type: 'assessment' })}>Ek değerlendirmeyi aç</button></section>
      : upcoming ? <p className="notice">Sonraki uygun çalışma gününde {skillLabels[upcoming.item.skill].toLocaleLowerCase('tr')} için farklı bir örnek açılacak.</p>
      : !state.placementTrack && course.language !== 'es' ? <button className="link-button" disabled={busy}
        onClick={() => void update((current) => beginPlacementTrack(current, nowISO()), () => go({ type: 'assessment' }))}>
        İsteğe bağlı ek değerlendirmeyi başlat
      </button> : null
    if (screen.type === 'roadmap') content = <RoadmapView key={profileId} state={state} course={course} plan={plan}
      now={now} timeZone={timeZone} minutes={centerSelection.minutes} onToday={() => go({ type: 'home' })}
      onTopic={({ id, group, level }) => {
        changeCenter({ view: 'topic', topicId: id, level, group, query: '', page: 0, activityId: undefined })
        go({ type: 'center' })
      }} />
    else if (screen.type === 'center') content = <StudyCenter key={state.profile.id} course={course} state={state} now={now} timeZone={timeZone}
      selection={centerSelection} onSelection={changeCenter} onStart={(selected) => start(selected, centerSelection.minutes)} />
    else if (screen.type === 'assessment' && assessment) content = placement(assessment, false)
    else if (screen.type === 'diagnostic' && diagnostic) content = study({ kind: 'diagnostic' }, (session) => <DiagnosticView key={diagnostic.exercise.id}
      state={state} course={course} busy={busy} back={() => go({ type: 'home' })}
      submit={(id, answer, played) => completeStudy(session, (current) => finishDiagnostic(current, course, id, answer, nowISO(), played),
        (saved) => go({ type: nextDiagnostic(course, saved) ? 'diagnostic' : 'skills' }))} />)
    else if (screen.type === 'skills') content = <><SkillProfile state={state} course={course} plan={plan} now={now} timeZone={timeZone}
      availableSkills={new Set(buildStudyCenter(state, course, now, timeZone, centerSelection.minutes).options.flatMap(({ skills }) => skills))}
      onSkill={(skill) => {
        changeCenter({ view: 'skill', skill, page: 0, activityId: undefined })
        go({ type: 'center' })
      }} onEdit={() => go({ type: 'settings' })} />
      {assessmentAction}
      {diagnostic && <button className="secondary" onClick={() => go({ type: 'diagnostic' })}>Tanılamaya devam et</button>}
      {('minutes' in plan || plan.kind === 'assessment_gap') && <button className="primary" onClick={() => start(plan)}>
        {plan.kind === 'assessment_gap' ? 'Açıklamayı yeniden aç' : 'Bugünkü çalışmaya başla'} <span aria-hidden>→</span></button>}
      {program.continuation && <button className="primary" onClick={() => start(program.continuation, true)}>Öğrenmeye devam et</button>}
      <button className="secondary" onClick={() => go({ type: 'home' })}>Günlük planı aç</button>
      {state.placementAt && rescreenBlockedByDraft && <p className="notice">Önce yarım kalan tarama örneğini yanıtla. Taslak ve önceki ilerlemen korunuyor.</p>}
      {state.placementAt && <button className="link-button" disabled={busy || rescreenBlockedByDraft}
        onClick={() => void update((current) => rescreenPlacementTrack(current, nowISO()), () => go({ type: 'assessment' }))}>
        Başlangıç taramasını yenile</button>}</>
    else if (screen.type === 'settings') content = <Settings key={state.profile.id} state={state} busy={busy} notice={setNotice}
      onSave={(profile) => update((current) => ({ ...current, profile }))}
      onRestore={(candidate) => save(() => repository.restore(candidate, state), () => {
        go({ type: 'home' })
        setNotice('Yedek geri yüklendi.')
      })} />
    else if (screen.type === 'explanation' && lesson) content = <>
      <header className="page-heading"><div><h1>{lesson.title}</h1>
        <p>Önceki örnekleri ve açıklamaları puanlama olmadan gözden geçir.</p></div></header>
      <LessonNotes lesson={lesson} state={state} />
      <button className="primary" onClick={() => go({ type: 'home' })}>Günlük plana dön</button>
    </>
    else if (screen.type === 'lesson' && lesson) {
      content = study({ kind: 'lesson', lessonId: lesson.id }, (session, previousLesson) => {
        const activeLesson = previousLesson ?? lesson
        const tasks = lessonTasks(state, activeLesson)
        return <>
          <header className="page-heading"><div><p className="eyebrow">{languageLabels[course.language]} · {lesson.objective.level}</p>
            <h1>{lesson.title}</h1><p>{lesson.objective.description}</p></div></header>
          <LessonStudy key={tasks.map(({ exercise }) => exercise.id).join('|')} tasks={tasks}
            lesson={activeLesson} state={state} busy={busy}
            onSubmit={(answers) => completeStudy(session, (current, restored) => finishLesson(current, course, restored ?? lesson, answers, nowISO()),
              (saved) => go({ type: 'results', ...extraStudy(session.draft), lessonId: lesson.id, previousLesson,
                attempts: saved.attempts.slice(-tasks.length) }))} />
        </>
      })
    } else if (screen.type === 'results' && lesson) content = <LessonResults lesson={screen.previousLesson ?? lesson} state={state}
      attempts={screen.attempts} actions={returnActions(screen)} />
    else if (screen.type === 'pedagogy' && lesson && lesson.pedagogy) {
      const selected = screen.vocabularyCardIds
      content = study({ kind: 'pedagogy', lessonId: lesson.id, phase: screen.phase, ...(selected && { vocabularyCardIds: selected }) }, (session, previousLesson) => {
        const activeLesson = previousLesson ?? lesson
        const tasks = phaseTasks(withStudyBudget(state, session.draft.budget), activeLesson, screen.phase, session.draft.openedAt, selected)
        return <PedagogyView course={course} lesson={activeLesson} phase={screen.phase} tasks={tasks} state={state}
          busy={busy} submit={(answers, listening) => completeStudy(session, (current, restored) =>
            finishPedagogy(current, course, restored ?? lesson, screen.phase, answers, nowISO(), listening, session.draft.openedAt, selected),
            (saved) => go({ type: 'pedagogy-results', ...extraStudy(session.draft), phase: screen.phase, lessonId: lesson.id, previousLesson,
              retryListening: screen.phase === 'listening' && Boolean(receptionTask(state, lesson, 'listening')?.previous.length),
              attempts: listening === 'unavailable' ? [] : saved.attempts.slice(-tasks.length) }))} />
      })
    } else if (screen.type === 'pedagogy-results' && lesson && lesson.pedagogy) {
      content = <PedagogyResults lesson={screen.previousLesson ?? lesson} phase={screen.phase} state={state} attempts={screen.attempts} retryListening={screen.retryListening} actions={returnActions(screen)} />
    } else if (screen.type === 'vocabulary') {
      const { cardIds } = screen
      content = study({ kind: 'vocabulary', cardIds }, (session) => {
        const tasks = poolVocabularyTasks(course, cardIds)
        const entry = vocabularyPool(course).get(cardIds[Math.floor(session.draft.step / 4)])
        return entry && <>
          <header className="page-heading"><div><h1>Bağımsız kelime çalışması</h1></div></header>
          <VocabularyPractice language={course.language} card={entry.card} learning={entry.learning} usage={entry.card.grammar}
            tasks={tasks} busy={busy} submit={(answers) => completeStudy(session, (current) =>
              finishPoolVocabulary(current, course, cardIds, answers, nowISO(), timeZone, session.draft.extraDay, session.draft.extraBudget),
            (saved) => go({ type: 'vocabulary-results', ...extraStudy(session.draft), cardIds, attempts: saved.attempts.slice(-tasks.length) }))} />
        </>
      })
    } else if (screen.type === 'vocabulary-results') {
      const tasks = poolVocabularyTasks(course, screen.cardIds)
      content = <>
        <header className="page-heading"><div><h1>Kelime çalışmasının sonucu</h1><p>İlk yazılı tekrar en az 24 saat sonra açılır.</p></div></header>
        {tasks.map(({ exercise, label }) => {
          const attempt = screen.attempts.find(({ exerciseId }) => exerciseId === exercise.id)
          return attempt && <article key={exercise.id} className="surface feedback section">
            <h2>{label}</h2><p>{exercise.prompt}</p>
            <p lang={course.language}><strong>Yanıtın</strong> {String(attempt.answer)}</p>
            <p>{attempt.evidence.outcome === 'correct' ? 'Doğru' :
              attempt.evidence.outcome === 'review_required' ? 'İnceleme bekliyor' : 'Tekrarda yeniden dene'}</p>
            {exercise.kind === 'open' && <p lang={course.language}><strong>Örnek</strong> {exercise.sample}</p>}
            {attempt.evidence.outcome === 'incorrect' && exercise.kind !== 'open' &&
              <p><strong>Beklenen yanıt</strong> {Array.isArray(exercise.accepted) ? exercise.accepted.join(' / ') : exercise.accepted}</p>}
            <p>{exercise.explanation}</p>
          </article>
        })}
        {returnActions(screen)}
      </>
    } else if (screen.type === 'review') {
      const entry = vocabularyIndex(course).get(screen.cardIds[screen.index])
      if (entry) {
        const { card, learning } = entry
        const afterReview = (draft: StudyDraft) => () => {
          if (screen.index + 1 < screen.cardIds.length) go({ ...screen, ...extraStudy(draft), index: screen.index + 1 })
          else { go({ type: draft.extraOrigin === 'center' ? 'center' : 'home' }); setNotice('Kelime tekrarları kaydedildi.') }
        }
        content = study({ kind: 'review', cardId: card.id }, (session) => <>
          <header className="page-heading"><div><h1>Kelime tekrarı</h1><p>Kart {screen.index + 1} / {screen.cardIds.length}</p></div></header>
          {learning ? <TypedReview key={card.id} card={card} learning={learning} language={course.language} busy={busy}
            grade={(answer) => gradeVocabularyRecall(learning.recall, answer, course.language)}
            onRate={(answer) => completeStudy(session, (current) => finishTypedReview(current, course, card.id, answer, nowISO()), afterReview(session.draft))} />
            : <ReviewCard key={card.id} card={card} index={screen.index} total={screen.cardIds.length} busy={busy}
              onRate={async (result) => { await completeStudy(session, (current) => finishReview(current, card.id, result, nowISO()), afterReview(session.draft)) }} />}
        </>)
      }
    } else if (screen.type === 'speaking' && lesson && speakingSession) {
      content = <>{speakingSession.extraDay && <p className="notice">Ek çalışma</p>}
      <SpeakingView key={speakingSession.id} lesson={lesson} session={speakingSession} state={state} plan={plan} busy={busy}
        actions={returnActions(speakingSession)}
        onSkip={() => update((current) => ({ ...current, skippedSpeaking: [...new Set([...current.skippedSpeaking, lesson.id])] }),
          () => go({ type: speakingSession.extraOrigin === 'center' ? 'center' : 'home' }))}
        onImport={(report) => update((current) => importReport(current, lesson, report, nowISO()),
          () => { window.scrollTo(0, 0); mainRef.current?.focus(); setNotice('Rapor kaydedildi ve günlük plan güncellendi.') })} /></>
    } else {
      const pending = state.speakingSessions.find((session) =>
        !state.speakingAssessments.some(({ report }) => report.sessionId === session.id))
      const savedDrafts = [...(state.studyDrafts ?? [])].reverse()
      const resume = savedDrafts.find((draft) => resolveDraft(state, course, draft) &&
        (draft.task.kind !== 'assessment' || draft.task.itemId === assessment?.id))
      const resumeLessonId = resume && 'lessonId' in resume.task ? resume.task.lessonId : undefined
      content = <>
        {!resume && savedDrafts.some((draft) => !resolveDraft(state, course, draft)) && <p className="notice">Bazı taslaklar artık açılamıyor. Yanıtların cihazda ve yedekte saklandı. Güncel soruları yeni bir çalışmayla açabilirsin.</p>}
        <Dashboard state={state} course={course} program={program} start={() => start()} choose={start}
          continueLearning={(task) => start(task, true)}
          onCenter={() => go({ type: 'center' })} resume={resume && {
            title: resume.extraDay ? 'Yarım kalan ek çalışma' : 'Yarım kalan çalışma',
            description: resumeLessonId ? course.unit.lessons.find(({ id }) => id === resumeLessonId)?.title ?? '' :
              resume.task.kind === 'review' ? 'Kelime tekrarı' : resume.task.kind === 'vocabulary' ? 'Bağımsız kelime çalışması' : 'Başlangıç tanılaması',
            action: () => go({ ...resumeScreen(resume.task), ...extraStudy(resume) }),
          }} />
        {(assessmentAction || diagnostic) && <details className="today-details">
          <summary>Ek değerlendirme</summary>
          <div className="today-followups">
            {assessmentAction}
            {diagnostic && <button className="link-button" onClick={() => go({ type: 'diagnostic' })}>Tanılamaya devam et</button>}
          </div>
        </details>}
        {state.speakingAssessments.length > 0 && <details className="section">
          <summary>Kaydedilen konuşma raporları</summary>
          <ul>{[...state.speakingAssessments].reverse().map(({ report }) => <li key={report.sessionId}>
            <button className="link-button" onClick={() => go({ type: 'speaking', lessonId: report.lessonId })}>
              {course.unit.lessons.find(({ id }) => id === report.lessonId)?.title}
            </button>
          </li>)}</ul>
        </details>}
        {pending && plan.kind !== 'speaking' && <button className="link-button" onClick={() =>
          go({ type: 'speaking', lessonId: pending.lessonId })}>Hazırlanan konuşma oturumunu aç</button>}
      </>
    }
  }

  return <div className={state?.placementAt ? 'app has-profile learning-shell' : state ? 'app has-profile' : 'app'}>
    <a className="skip-link" href="#main">İçeriğe geç</a>
    <header className="topbar">
      <button type="button" className="brand" disabled={busy} onClick={() => go({ type: 'home' })}>
        <img src="/icon.svg" width="30" height="30" alt="" /><span>Language <strong>OS</strong></span>
      </button>
      <nav aria-label="Ana menü">
        {state && <button disabled={busy || resetting} onClick={() => go({ type: 'home' })} aria-current={screen.type === 'home' ? 'page' : undefined}><LearningIcon name="today" />Bugün</button>}
        {state?.placementAt && <button disabled={busy || resetting} onClick={() => go({ type: 'roadmap' })} aria-current={screen.type === 'roadmap' ? 'page' : undefined} aria-label="Öğrenme Yolum"><LearningIcon name="path" /><span className="nav-full" aria-hidden="true">Öğrenme Yolum</span><span className="nav-short" aria-hidden="true">Yolum</span></button>}
        {state?.placementAt && <button disabled={busy || resetting} onClick={() => go({ type: 'center' })} aria-current={screen.type === 'center' ? 'page' : undefined} aria-label="Çalışma Merkezi"><LearningIcon name="center" /><span className="nav-full" aria-hidden="true">Çalışma Merkezi</span><span className="nav-short" aria-hidden="true">Çalışma</span></button>}
        {state?.placementAt && <button disabled={busy || resetting} onClick={() => go({ type: 'skills' })} aria-current={screen.type === 'skills' ? 'page' : undefined} aria-label="Gelişimim"><LearningIcon name="progress" /><span className="nav-full" aria-hidden="true">Gelişimim</span><span className="nav-short" aria-hidden="true">Gelişimim</span></button>}
      </nav>
      <div className="top-utilities">
        {state && !storageIssue && <label className="top-language">Çalışma dili <select aria-label="Çalışma dili"
          value={newLanguage ?? state.profile.language} disabled={busy || resetting}
          onChange={(event) => {
            const language = event.target.value as Language
            if (language === state.profile.language) go({ type: 'home' })
            else void save(() => repository.switchLanguage(state.profile.id, language),
              (saved) => go({ type: screen.type === 'roadmap' && saved.placementAt ? 'roadmap' : 'home' }),
              () => { go({ type: 'home' }); setNewLanguage(language) })
          }}>
          <option value="en">İngilizce</option><option value="ru">Rusça</option><option value="es">İspanyolca</option>
        </select></label>}
        <button disabled={busy || resetting} onClick={() => go({ type: 'settings' })} aria-current={screen.type === 'settings' ? 'page' : undefined}>Ayarlar</button>
      </div>
    </header>
    <main id="main" tabIndex={-1} ref={mainRef} className={state ? 'workspace' : 'workspace welcome'}>
      {storageIssue && <section className="notice error">
        <p role="alert">Tarayıcı yerel kaydı açamadı. {storageIssue.advice}</p>
        <details><summary>Teknik ayrıntılar</summary>
          <p>Adres <code>{window.location.origin}</code></p>
          <p>İşlem <code>{{ open: 'IndexedDB.open(language-os)', read: 'workspace.get(active)',
            validate: 'workspace.get(active) → kayıt doğrulama', upgrade: 'IndexedDB sürüm geçişi' }[storageIssue.operation]}</code></p>
          <p>Hata türü <code>{storageIssue.type}{storageIssue.innerType && ` → ${storageIssue.innerType}`}</code></p>
          {storageIssue.issues && <MigrationIssueList issues={storageIssue.issues} />}
        </details>
      </section>}
      {quarantine.length > 0 && <section className="notice">
        <p role="status">Doğrulanamayan {quarantine.length} öğrenme kaydı özgün içeriğiyle yerelde korumaya alındı.</p>
        <details><summary>Geçişin teknik ayrıntıları</summary>
          {quarantine.map(({ id, active, sourceVersion, targetVersion, issues }) => <div key={id}>
            <p>{active ? 'Etkin profil' : 'Diğer çalışma kaydı'} · IndexedDB şeması {sourceVersion} → {targetVersion} · ZodError</p>
            <MigrationIssueList issues={issues} />
          </div>)}
        </details>
      </section>}
      {window.location.origin === localLearningOrigin && !resetting &&
        (storageIssue || quarantine.length > 0 || (screen.type === 'settings' && state)) &&
        <section className="surface section" aria-label="Yerel veri sıfırlama">
          {confirmReset ? <>
            <h2>Yerel veriler silinsin mi?</h2>
            <p>Bu Chrome profilinde {localLearningOrigin} adresindeki Language OS veritabanı silinir.
              Profil, ilerleme, öğrenci yanıtları, kelime tekrarları, konuşma raporları ve korumaya alınan kayıtlar geri alınamaz.</p>
            <p>Diğer adreslerin verileri, tarayıcı önbelleği, indirilen yedekler ve ChatGPT hesap bağlantısı korunur.</p>
            <div className="button-row">
              <button className="secondary" disabled={busy} onClick={() => setConfirmReset(false)}>Vazgeç</button>
              <button className="primary" disabled={busy} onClick={() => void resetLocalData()}>Yerel verileri kalıcı olarak sil</button>
            </div>
          </> : <button className="secondary" disabled={busy} onClick={() => setConfirmReset(true)}>Yerel verileri sıfırla</button>}
          {resetError && <p role="alert">{resetError}</p>}
        </section>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <Suspense fallback={<p role="status" className="loading">Çalışma açılıyor…</p>}>{content}</Suspense>
    </main>
    <footer><span>Language OS</span><span>İlerleme bu tarayıcıda saklanır.</span></footer>
  </div>
}

function MigrationIssueList({ issues }: { issues: readonly MigrationIssue[] }) {
  return <ul>{issues.map((issue, index) => <li key={index}>
    {issue.recordType} · <code>{issue.path}</code> · <code>{issue.code}</code>
    {issue.expected && <> · Beklenen <code>{issue.expected}</code></>}
    {issue.contentVersion && <> · İçerik v{issue.contentVersion}</>}
    {issue.reportVersion && <> · Rapor v{issue.reportVersion}</>}
  </li>)}</ul>
}

function SettingsRestore({ busy, restore }: { busy: boolean; restore: (state: LearningState) => Promise<boolean> }) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  return <div className="backup-inline">
    <input type="file" accept=".json,application/json" aria-label="Yedek dosyası" onChange={(event) => setFile(event.target.files?.[0])} />
    <button className="secondary" disabled={busy || !file} onClick={async () => {
      if (!file) return
      setError('')
      try {
        if (file.size > 10_000_000) throw new Error('Yedek 10 MB sınırını aşıyor.')
        await restore(parseBackup(await file.text()))
      } catch { setError('Dosya geçerli bir Language OS yedeği olarak doğrulanamadı.') }
    }}>Yedeği geri yükle</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
