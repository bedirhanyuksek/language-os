import { teachingPaths } from '../content/teaching-path'
import { usesShortPlacement } from '../domain/placement-state'
import { episodeVoicePlan } from '../domain/spoken-episode-progress'
import { speakingTask } from '../content/assessment/speaking-practice'
import { speakingOptions } from '../domain/speaking-plan'
import { checkedSpeakingTargets, speakingSuccesses } from '../domain/speaking'
import { listeningSources } from '../content/assessment/listening-practice'
import { canOpenListeningSource, finishListeningPractice, independentListening, listeningMinutes, listeningSourceSeen, listeningStage, listeningResultLabel, listeningStageLabel } from '../domain/listening-practice'
import { ListeningPracticeResults, ListeningPracticeView } from './ListeningPracticeView'
import type { ExerciseTask } from '../domain/pedagogy'
import { OpenReviewView } from './OpenReviewView'
import { OpenFollowupView } from './OpenFollowupView'
import { finishOpenFollowup, nextOpenFollowup, openFollowupMaterial, openReviewFor, phaseTitles, saveOpenReview, type OpenFollowupTask } from '../domain/open-review'
import { reviewDueAt } from '../domain/review'
import { useCallback, type ReactNode, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { catalog } from '../content/catalog'
import { listeningPilotFor } from '../content/assessment/listening-pilot'
import { writingPilotFor } from '../content/assessment/writing-pilot'
import { vocabularyIndex, vocabularyPool, vocabularyReviewStudy } from '../content/vocabulary'
import { vocabularyFeedback } from '../domain/vocabulary-feedback'
import { usedAnswerSupport } from '../domain/assessment'
import { beginSpeaking, markSpeakingSession, canOpenPositionedReading, finishLesson, finishPlacement, finishDiagnostic, finishReview, finishPedagogy, finishTypedReview, finishPoolVocabulary, importReport, lessonTasks, isUnlocked, poolVocabularyTasks } from '../domain/progress'
import { dailyProgram } from '../domain/daily-program'
import { assessmentDraftItem, currentAssessmentAnswer, assessmentItem, beginPlacementTrack, finishMiniPlacement, finishPlacementTrack, hasOpenPlacementDraft, isShortRescreen, nextPlacementItem, placementDraftContent, placementRouteAllowed, recordPlacementSample, rescreenPlacementTrack, SHORT_PLACEMENT_LIMIT } from '../domain/adaptive-placement'
import { PlacementView } from './PlacementView'
import { ListeningPilotResults, ListeningPilotView } from './ListeningPilotView'
import { finishListeningPilot, listeningPilotMode } from '../domain/listening-pilot'
import { WritingPilotResults, WritingPilotView } from './WritingPilotView'
import { finishWritingPilot } from '../domain/writing-pilot'
import { saveWritingFeedback } from '../domain/writing-feedback'
import { finishWritingFollowup, nextWritingFollowup, writingFollowupMaterial, type WritingFollowupTask } from '../domain/writing-followup'
import { saveRevisionFeedback } from '../domain/writing-revision-feedback'
import { WritingFollowupHistory, WritingFollowupView } from './WritingFollowupView'
import { nextDiagnostic } from '../domain/diagnostic'
import type { Course, Lesson } from '../content/schema'
import { phaseMinutes, resolveExerciseStudy, studyContentRevision, studyKey, type StudyDefinition, type StudyDraft, type StudyTask } from '../domain/study-session'
import { vocabularyMinutes } from '../domain/vocabulary-load'
import { StudySession } from './StudySession'
import type { StudyControls } from './study-session-context'
import { DiagnosticView } from './DiagnosticView'
import { phaseTasks, gradeVocabularyRecall, receptionTask } from '../domain/pedagogy'
import type { Answer, ExerciseAttempt, Language, PedagogyPhase, Skill } from '../domain/model'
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
import { PlacementAnswers, PlacementResultSummary, ProgressHistory, ProgressSkill, progressPlacementRuns } from './ProgressView'
import { RoadmapView } from './RoadmapView'
import { initialCenterSelection, StudyCenter, type CenterSelection } from './StudyCenter'
import { buildStudyCenter, type CenterBudget } from '../domain/study-center'

type ExtraStudy = Pick<StudyDraft, 'extraDay' | 'extraOrigin' | 'extraBudget'>
type ResolvedStudy = { definition: StudyDefinition; previousLesson?: Lesson }
type Screen = (
  | { type: 'home' | 'roadmap' | 'center' | 'skills' | 'diagnostic' | 'assessment' | 'assessment-paused' | 'progress-history' | 'listening-pilot' | 'writing-pilot' }
  | { type: 'listening-practice'; sourceId: string }
  | { type: 'listening-practice-results'; resultId: string; fromHistory?: boolean }
  | { type: 'placement-results' | 'placement-answers'; index?: number }
  | { type: 'skill-detail'; skill: Skill }
  | { type: 'settings'; returnReview?: { attemptId: string; fromActivity?: boolean } }
  | { type: 'open-review'; attemptId: string; fromActivity?: boolean }
  | { type: 'open-followup'; task: OpenFollowupTask; fromActivity?: boolean }
  | { type: 'speaking'; lessonId: string; sessionId?: string }
  | { type: 'lesson' | 'explanation'; lessonId: string }
  | { type: 'writing-followup'; task: WritingFollowupTask }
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

function savedVocabularyTasks(versions: ExerciseTask[][], saved: string | undefined, context: unknown[]) {
  return versions.find((tasks) => saved === studyContentRevision([tasks, ...context])) ?? versions[0]
}

function vocabularyTaskVersion(versions: ExerciseTask[][], itemIds: string[]) {
  return versions.findIndex((tasks) => tasks.length === itemIds.length && tasks.every(({ exercise }, index) => exercise.id === itemIds[index]))
}

function defineStudy(state: LearningState, course: Course, task: StudyTask, now: string, resumeRevision?: string): ResolvedStudy | undefined {
  const lesson = 'lessonId' in task ? course.unit.lessons.find(({ id }) => id === task.lessonId) : undefined
  if (task.kind !== 'listening-practice' && lesson && !isUnlocked(state, course, lesson) &&
    !(task.kind === 'pedagogy' && task.phase === 'reading' && canOpenPositionedReading(state, course, lesson))) return
  const selected = task.kind === 'pedagogy' ? task.vocabularyCardIds : undefined
  const supplemental = new Set(lesson?.vocabulary.filter((card) => card.supplemental).map(({ id }) => id))
  // Supplemental cards do not change the content revision of pre-existing lesson drafts.
  const teaching = lesson?.teaching && supplemental.size
    ? { ...lesson.teaching, vocabulary: lesson.teaching.vocabulary.filter(({ cardId }) => !supplemental.has(cardId) || selected?.includes(cardId)) }
    : lesson?.teaching
  let itemIds: string[] = []
  let minutes = 0
  let content: unknown
  let reviewRevision: string | undefined
  let exercises: ReturnType<typeof resolveExerciseStudy> | undefined
  let reason: StudyDefinition['reason'] = 'new_learning'
  if (task.kind === 'placement' && !state.placementAt) {
    itemIds = course.placement.map(({ exercise }) => exercise.id)
    content = course.placement
  }
  if (task.kind === 'placement') reason = 'new_assessment'
  if (task.kind === 'assessment') {
    const item = assessmentItem(task.itemId)
    if (item && state.placementTrack && (!usesShortPlacement(state.placementTrack) || !state.placementTrack.completedAt) &&
      placementRouteAllowed(state.placementTrack, item, state.profile.language) &&
      !state.placementTrack.samples.some(({ itemId }) => itemId === item.id)) {
      itemIds = [item.id]
      content = placementDraftContent(state.placementTrack, assessmentDraftItem(state.placementTrack, item, resumeRevision))
      reason = 'new_assessment'
    }
  }
  if (task.kind === 'listening-practice') {
    const source = listeningSources(course).find(({ id, lessonId }) => id === task.sourceId && lessonId === task.lessonId)
    if (source && canOpenListeningSource(state, course, source, resumeRevision)) {
      itemIds = [...source.items.map(({ exercise }) => exercise.id), ...(source.decision ? [source.decision.id] : [])]
      content = source
      minutes = listeningMinutes
    }
  }
  if (task.kind === 'listening-pilot' && state.placementAt && !state.listeningPilot) {
    const pilot = listeningPilotFor(state.profile.language)
    if (pilot && pilot.id === task.pilotId) {
      itemIds = pilot.questions.map(({ exercise }) => exercise.id)
      content = pilot
      reason = 'new_assessment'
    }
  }
  if (task.kind === 'writing-pilot' && state.placementAt && !state.writingPilot) {
    const pilot = writingPilotFor(state.profile.language)
    if (pilot && pilot.id === task.pilotId) {
      itemIds = [pilot.exercise.id]
      content = pilot
      reason = 'new_assessment'
    }
  }
  if (task.kind === 'open-followup') {
    const attempt = state.attempts.find(({ id }) => id === task.attemptId)
    const material = attempt && openFollowupMaterial(course, attempt, task.phase, now)
    if (!material) return
    return { definition: { task, itemIds: [material.itemId], minutes: 0, reason: 'writing_revision', budget: state.profile.minutes,
      contentVersion: course.version, contentRevision: material.draftRevision } }
  }
  if (task.kind === 'writing-followup' && state.writingPilot) {
    const pilot = writingPilotFor(state.profile.language)
    const material = pilot && writingFollowupMaterial(pilot, state.writingPilot, task)
    if (!material) return
    return { definition: { task, itemIds: [material.exercise.id], minutes: 0,
      reason: task.phase === 'revision' ? 'writing_revision' : 'new_assessment',
      budget: state.profile.minutes, contentVersion: course.version, contentRevision: material.revision } }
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
    const reception = task.phase === 'reading' || task.phase === 'listening' ? receptionTask(state, lesson, task.phase) : undefined
    const vocabulary = task.phase === 'vocabulary' ? lesson.vocabulary.filter(({ id }) => !supplemental.has(id) || selected?.includes(id)) : undefined
    const context = [reception?.material, teaching, vocabulary]
    const classic = phaseTasks(state, lesson, task.phase, now, selected)
    const tasks = task.phase === 'vocabulary' ? savedVocabularyTasks([
      phaseTasks(state, lesson, task.phase, now, selected, true, course),
      phaseTasks(state, lesson, task.phase, now, selected, true),
      classic,
    ], resumeRevision, context) : classic
    itemIds = tasks.map(({ exercise }) => exercise.id)
    exercises = resolveExerciseStudy(lesson, tasks, context, resumeRevision)
    minutes = selected ? vocabularyMinutes(selected.length) : phaseMinutes[task.phase]
    reason = task.phase === 'foundation' ? 'prerequisite' : task.phase === 'delayed' ? 'due_review' :
      task.phase === 'revision' ? 'writing_revision' : task.phase === 'vocabulary' ? 'new_learning' : 'new_assessment'
  }
  if (task.kind === 'review' && state.reviews.some((card) => card.cardId === task.cardId && reviewDueAt(card) <= now)) {
    const entry = vocabularyIndex(course).get(task.cardId)
    if (entry) {
      itemIds = [task.cardId]
      reviewRevision = vocabularyReviewStudy(entry, resumeRevision).revision
    }
    minutes = 1
    reason = 'due_review'
  }
  if (task.kind === 'vocabulary' && state.placementAt &&
      !task.cardIds.some((id) => state.reviews.some(({ cardId }) => cardId === id))) {
    const cards = task.cardIds.map((id) => vocabularyPool(course).get(id)?.card)
    const tasks = savedVocabularyTasks([
      poolVocabularyTasks(course, task.cardIds, true, { state, at: now }),
      poolVocabularyTasks(course, task.cardIds, true),
      poolVocabularyTasks(course, task.cardIds),
    ], resumeRevision, [cards])
    itemIds = tasks.map(({ exercise }) => exercise.id)
    content = [tasks, cards]
    minutes = vocabularyMinutes(task.cardIds.length)
  }
  if (!itemIds.length) return
  return {
    definition: { task, itemIds, minutes, reason, budget: state.profile.minutes, contentVersion: course.version,
      contentRevision: reviewRevision ?? exercises?.contentRevision ?? studyContentRevision(content) },
    previousLesson: exercises?.previousLesson,
  }
}

function resolveDraft(state: LearningState, course: Course, draft: StudyDraft) {
  const current = defineStudy(withStudyBudget(state, draft.budget), course, draft.task, draft.openedAt, draft.contentRevision)
  return current && studyKey(current.definition) === studyKey(draft) ? current : undefined
}

function resumeScreen(task: StudyTask): Screen {
  if (task.kind === 'listening-practice') return { type: 'listening-practice', sourceId: task.sourceId }
  if (task.kind === 'open-followup') return { type: task.kind, task, fromActivity: true }
  if (task.kind === 'writing-followup') return { type: task.kind, task }
  if (task.kind === 'review') return { type: 'review', cardIds: [task.cardId], index: 0 }
  if (task.kind === 'vocabulary') return { type: 'vocabulary', cardIds: task.cardIds }
  if (task.kind === 'lesson') return { type: 'lesson', lessonId: task.lessonId }
  if (task.kind === 'pedagogy') return { type: 'pedagogy', lessonId: task.lessonId, phase: task.phase, vocabularyCardIds: task.vocabularyCardIds }
  return { type: task.kind === 'diagnostic' || task.kind === 'assessment' || 'pilotId' in task ? task.kind : 'home' }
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
  const rescreen = isShortRescreen(state?.placementTrack)
  const activeRescreen = rescreen && !state?.placementTrack?.completedAt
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
    const origin = definition.extraDay || (!screen.extraDay && !screen.extraBudget) ? definition : screen
    return <StudySession key={`${current.profile.id}:${studyKey(definition)}`} profileId={current.profile.id}
      definition={{ ...definition, ...extraStudy(origin) }}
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

  function completeStudy(session: StudyControls, change: (current: LearningState, previousLesson: Lesson | undefined, stored: StudyDraft) => LearningState,
    after: (saved: LearningState) => void) {
    if (!state) return Promise.resolve(false)
    return save(() => {
      const draft = session.snapshot()
      return repository.completeStudy(state.profile.id, draft.id, draft.revision, draft.elapsedSeconds, (current, stored) => {
        const resolved = resolveDraft(current, course, stored)
        if (!resolved) throw new Error('Bu çalışma değişti. Günlük planı yeniden aç.')
        return { ...change(withStudyBudget(current, stored.budget), resolved.previousLesson, stored), profile: current.profile }
      })
    }, after)
  }

  function placement(item: NonNullable<typeof assessment>, mini: boolean) {
    return study({ kind: 'assessment', itemId: item.id }, (session) => {
      const displayed = state?.placementTrack ? assessmentDraftItem(state.placementTrack, item, session.draft.contentRevision) : item
      return <PlacementView item={displayed} language={course.language} busy={busy} mini={mini} rescreen={rescreen}
        allowGuess={state?.placementTrack?.policy === 'adaptive-v3'}
        progress={state?.placementTrack && usesShortPlacement(state.placementTrack)
          ? { current: state.placementTrack.samples.length + 1, limit: SHORT_PLACEMENT_LIMIT } : undefined}
        submit={(status, answer, audioPlayed, transcript, guessed) => completeStudy(session, (current) =>
          recordPlacementSample(current, item.id, { status, answer: currentAssessmentAnswer(item, displayed, answer),
            audioPlayed, transcript, guessed, elapsedSeconds: session.snapshot().elapsedSeconds }, nowISO(), timeZone),
          (saved) => go(mini && (rescreen ? !saved.placementTrack?.completedAt : !saved.placementAt)
            ? { type: 'assessment' } : { type: mini && usesShortPlacement(saved.placementTrack) ? 'placement-results' : 'skills' }))}
        leave={() => go({ type: rescreen ? 'skills' : mini ? 'assessment-paused' : 'home' })}
        startLearning={() => void update((current) => mini ? finishMiniPlacement(current, nowISO()) : finishPlacementTrack(current, nowISO()),
          (saved) => go(rescreen && saved.placementTrack?.samples.length ? { type: 'placement-results' } : mini ? { type: 'skills' } : { type: 'home' }))}
      />
    })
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
    const savedDrafts = state.studyDrafts?.filter(({ task }) => task.kind !== 'writing-pilot' && task.kind !== 'writing-followup').slice().reverse() ?? []
    const deferred = state.dayChoices?.day === program.progress.day ? state.dayChoices.deferred ?? [] : []
    const deferredListening = deferred.includes('listening')
    const resolvedDrafts = savedDrafts.filter((draft) => resolveDraft(state, course, draft))
    const resumable = resolvedDrafts.filter((draft) => !(deferredListening && (draft.task.kind === 'listening-practice' || draft.task.kind === 'pedagogy' && draft.task.phase === 'listening')) &&
      (draft.task.kind !== 'assessment' || draft.task.itemId === assessment?.id))
    const dailyDraft = resumable.find(({ task, extraDay }) => !extraDay &&
      (task.kind === 'lesson' || task.kind === 'pedagogy' || task.kind === 'listening-practice' || task.kind === 'review' || task.kind === 'vocabulary'))
    const resume = program.stopped ? undefined : program.targetReached
      ? resumable.find(({ extraDay }) => extraDay === program.progress.day)
      : !program.planComplete && dailyDraft ? dailyDraft : resumable[0]
    const resumeDraft = (draft: StudyDraft) => go({ ...resumeScreen(draft.task), ...extraStudy(draft) })
    const hasDailyNext = !program.planComplete && !program.targetReached && !program.stopped &&
      (Boolean(dailyDraft) || 'minutes' in plan || plan.kind === 'assessment_gap')
    function continueDaily() {
      if (!hasDailyNext || program.stopped || program.targetReached) go({ type: 'home' })
      else if (dailyDraft) resumeDraft(dailyDraft)
      else start(plan)
    }
    function returnActions(extra: ExtraStudy, writing = false, lessonId?: string) {
      const fromCenter = extra.extraOrigin === 'center'
      const next = lessonId && teachingPaths[lessonId] && 'lessonId' in plan && plan.lessonId === lessonId &&
        'minutes' in plan && hasDailyNext ? plan : undefined
      const nextLabel = next?.kind === 'pedagogy' && next.phase === 'transfer' ? 'Yeni bağlamda uygula' :
        next?.kind === 'practice' ? 'Hedefli alıştırmaya geç' : 'Dersin sıradaki adımına geç'
      return <div className="button-row">
        {fromCenter && <button className="primary" onClick={() => go({ type: 'center' })}>Çalışma Merkezi’ne dön</button>}
        {next && !extra.extraDay && !writing && <button className="primary" onClick={continueDaily}>{nextLabel}</button>}
        {writing && !extra.extraDay && hasDailyNext && <button className="primary" onClick={continueDaily}>Günlük çalışmaya devam et</button>}
        <button className={fromCenter || next && !extra.extraDay || (writing && !extra.extraDay && hasDailyNext) ? 'secondary' : 'primary'}
          onClick={() => go({ type: 'home' })}>Günlük plana dön</button>
      </div>
    }
    const lesson = 'lessonId' in screen ? course.unit.lessons.find(({ id }) => id === screen.lessonId) : undefined
    const speakingSession = screen.type === 'speaking' && lesson && state.speakingSessions.find(({ id, lessonId, taskId }) =>
      lessonId === lesson.id && (screen.sessionId ? id === screen.sessionId : !taskId))

    function start(selectedPlan = plan, continuation: boolean | CenterBudget | 'target' = false) {
      const plan = selectedPlan
      const extra: ExtraStudy = typeof continuation === 'number'
        ? { extraDay: program.progress.day, extraOrigin: 'center', extraBudget: continuation }
        : continuation === 'target' ? { extraBudget: program.continuationBudget } : continuation ? { extraDay: program.progress.day } : {}
      if (plan.kind === 'assessment_gap') go({ type: 'explanation', lessonId: plan.lessonId })
      else if (plan.kind === 'review') go({ type: 'review', cardIds: plan.cardIds, index: 0, ...extra })
      else if (plan.kind === 'vocabulary') go({ type: 'vocabulary', cardIds: plan.cardIds, ...extra })
      else if (plan.kind === 'listening-practice') go({ type: 'listening-practice', sourceId: plan.sourceId, ...extra })
      else if (plan.kind === 'pedagogy') go({ type: 'pedagogy', phase: plan.phase, lessonId: plan.lessonId, vocabularyCardIds: plan.vocabularyCardIds, ...extra })
      else if (plan.kind === 'lesson' || plan.kind === 'practice') go({ type: 'lesson', lessonId: plan.lessonId, ...extra })
      else if (plan.kind === 'speaking') {
        const selected = course?.unit.lessons.find(({ id }) => id === plan.lessonId)
        if (selected) {
          const sessionId = crypto.randomUUID()
          void update((current) => beginSpeaking(current, selected, nowISO(), sessionId, extra.extraDay, extra.extraOrigin, plan.taskId, plan.listeningResultId),
            (saved) => {
              const session = saved.speakingSessions.find(({ id }) => id === sessionId) ??
                saved.speakingSessions.find(({ lessonId, taskId, reportedAt, id, listeningResultId }) => lessonId === selected.id && taskId === plan.taskId &&
                  listeningResultId === plan.listeningResultId &&
                  (!taskId || (!reportedAt && !saved.speakingAssessments.some(({ report }) => report.sessionId === id))))
              if (session) go({ type: 'speaking', lessonId: selected.id, sessionId: session.id, ...extra })
            })
        }
      }
    }

    function changeDay(option: 'stopped' | 'listening' | 'speaking' | 'quiet', next: Screen = { type: 'home' }) {
      const day = program.progress.day
      return update((current) => {
        const choices = current.dayChoices?.day === day ? current.dayChoices : { day }
        return { ...current, dayChoices: option === 'stopped' ? { ...choices, stopped: true } :
          { ...choices, deferred: option === 'quiet' ? ['listening', 'speaking'] : [...new Set([...(choices.deferred ?? []), option])] } }
      }, () => go(next))
    }

    const diagnostic = state.placementTrack?.origin === 'new' ? undefined : nextDiagnostic(course, state)
    const pilot = listeningPilotFor(course.language)
    const writingPilot = writingPilotFor(course.language)
    const writingResult = state.writingPilot
    const followupDraft = state.studyDrafts?.find((draft) => draft.task.kind === 'writing-followup' && resolveDraft(state, course, draft))?.task
    const pendingFollowup = followupDraft?.kind === 'writing-followup' ? followupDraft : undefined
    function followupTask(phase: WritingFollowupTask['phase']) {
      if (!writingResult) return
      if (pendingFollowup) return pendingFollowup.phase === phase ? pendingFollowup : undefined
      return nextWritingFollowup(writingResult, phase)
    }
    const revisionTask = followupTask('revision')
    const transferTask = followupTask('transfer')
    const assessmentAction = activeRescreen ? null : assessment
      ? <button className="secondary" onClick={() => go({ type: 'assessment' })}>Ek değerlendirmeyi aç</button>
      : !state.placementTrack && course.language !== 'es' ? <button className="link-button" disabled={busy}
        onClick={() => void update((current) => beginPlacementTrack(current, nowISO()), () => go({ type: 'assessment' }))}>
        İsteğe bağlı ek değerlendirmeyi başlat
      </button> : null
    const nextOpen = state.attempts.slice().reverse().flatMap((attempt) => {
      const phase = nextOpenFollowup(course, attempt, now)
      return phase && (phase !== 'revision' || openReviewFor(course, attempt)?.feedback) ? [{ attempt, phase }] : []
    }).sort((a, b) => Number(b.phase === 'delayed') - Number(a.phase === 'delayed'))[0]
    const renderOpenReview = (attempt: ExerciseAttempt) => <OpenReviewView key={attempt.id} course={course}
      attempt={state.attempts.find(({ id }) => id === attempt.id) ?? attempt} at={now}
      onFollowup={(phase) => go({ type: 'open-followup', task: { kind: 'open-followup', attemptId: attempt.id, phase },
        ...extraStudy(screen), fromActivity: screen.type !== 'open-review' || screen.fromActivity })}
      save={(request, report, source) => update((current) => saveOpenReview(current, course, request, attempt.id, report, source))}
      onSettings={() => go({ type: 'settings', ...extraStudy(screen),
        returnReview: { attemptId: attempt.id, fromActivity: screen.type !== 'open-review' || screen.fromActivity } })} />

    if (screen.type === 'roadmap') content = <RoadmapView key={profileId} state={state} course={course} plan={plan}
      now={now} timeZone={timeZone} minutes={centerSelection.minutes} onToday={() => go({ type: 'home' })}
      onTopic={({ id, group, level }) => {
        changeCenter({ view: 'topic', topicId: id, level, group, query: '', page: 0, activityId: undefined })
        go({ type: 'center' })
      }} />
    else if (screen.type === 'center') content = <StudyCenter key={state.profile.id} course={course} state={state} now={now} timeZone={timeZone}
      selection={centerSelection} onSelection={changeCenter} onStart={(selected) => start(selected, centerSelection.minutes)} />
    else if (screen.type === 'assessment' && assessment) content = placement(assessment, activeRescreen)
    else if (screen.type === 'placement-results' || screen.type === 'placement-answers') {
      const index = screen.index
      const runs = progressPlacementRuns(state)
      const track = index === undefined ? runs.at(-1) : runs[index]
      const back = () => go(index === undefined ? { type: 'skills' } : { type: 'progress-history' })
      const latest = track === runs.at(-1)
      content = screen.type === 'placement-answers' && track
        ? <PlacementAnswers state={state} track={track} back={() => go({ type: 'placement-results', index })} />
        : <>
          <header className="page-heading learning-heading"><h1>{latest ? 'Tarama tamamlandı' : 'Önceki tarama sonucu'}</h1></header>
          <section className="surface section"><h2>Tarama özeti</h2>
            <PlacementResultSummary state={state} timeZone={timeZone} track={track} latest={latest} />
            {track && track.samples.length > 0 && <button className="secondary"
              onClick={() => go({ type: 'placement-answers', index })}>Yanıtlarımı incele</button>}
          </section>
          {latest && <section className="surface section"><h2>Sıradaki çalışma</h2>
            {'lessonId' in plan && <h3>{course.unit.lessons.find(({ id }) => id === plan.lessonId)?.title}</h3>}
            <p>{plan.reason}</p>
            <button className="primary" onClick={() => 'minutes' in plan || plan.kind === 'assessment_gap' ? start(plan) : go({ type: 'home' })}>
              {'minutes' in plan ? 'Çalışmaya başla' : 'Günlük planı aç'}</button>
          </section>}
          <button className="link-button" onClick={back}>{index === undefined ? 'Gelişimime dön' : 'Geçmişe dön'}</button>
        </>
    }
    else if (screen.type === 'progress-history') content = <ProgressHistory
      state={state} course={course} now={now} timeZone={timeZone} back={() => go({ type: 'skills' })}
      onResult={(index) => go({ type: 'placement-results', index })} />
    else if (screen.type === 'open-review') {
      const attempt = state.attempts.find(({ id }) => id === screen.attemptId)
      if (attempt) content = <>
        {renderOpenReview(attempt)}
        {screen.fromActivity ? returnActions(screen, true) : <button type="button" className="link-button"
          onClick={() => go({ type: 'skill-detail', skill: attempt.evidence.skill })}>Beceriye dön</button>}
      </>
    }
    else if (screen.type === 'open-followup') {
      const attempt = state.attempts.find(({ id }) => id === screen.task.attemptId)
      const material = attempt && openFollowupMaterial(course, attempt, screen.task.phase, now)
      const original = attempt && openReviewFor(course, attempt)
      const back = () => go({ type: 'open-review', attemptId: screen.task.attemptId, ...extraStudy(screen), fromActivity: screen.fromActivity })
      content = material ? study(screen.task, (session) => <OpenFollowupView language={course.language} busy={busy}
        phase={screen.task.phase} prompt={material.prompt} itemId={material.itemId} back={back}
        previous={screen.task.phase === 'revision' && attempt && original ? {
          answer: String(attempt.answer), sample: original.sample, guidance: original.feedback?.report.revision,
        } : undefined}
        save={() => completeStudy(session, (current, _lesson, stored) => finishOpenFollowup(current, course, stored, nowISO()), back)} />)
        : <button type="button" className="secondary" onClick={back}>Yanıtıma dön</button>
    }
    else if (screen.type === 'skill-detail') {
      const { skill } = screen
      const matching = buildStudyCenter(state, course, now, timeZone, centerSelection.minutes).options
        .find(({ skills }) => skills.includes(skill))
      const pilotAction = skill === 'listening' && pilot
        ? { type: 'listening-pilot' as const, label: state.listeningPilot ? 'Dinleme sonucunu aç' :
          state.studyDrafts?.some(({ task }) => task.kind === 'listening-pilot') ? 'Dinlemeye devam et' : 'Dinleme değerlendirmesini başlat' }
        : skill === 'writing' && writingPilot ? { type: 'writing-pilot' as const, label: state.writingPilot ? 'Gönderilen yazıyı aç' :
          state.studyDrafts?.some(({ task }) => task.kind === 'writing-pilot') ? 'Yazmaya devam et' : 'Yazma değerlendirmesini başlat' } : undefined
      content = <ProgressSkill state={state} course={course} now={now} skill={skill} back={() => go({ type: 'skills' })}
        onReview={(attemptId) => go({ type: 'open-review', attemptId })}
        action={<div>
          {skill === 'listening' && Boolean(state.listeningPractice?.length) && <section className="surface section">
            <h2>Kayıttan anlama çalışmaları</h2>
            <p>{new Set(state.listeningPractice?.filter(independentListening).map(({ sourceId }) => sourceId)).size} farklı kayıtta yardımsız anlama.
              Dinleme düzeyi için daha çeşitli konuşmacı ve bağlamlardan kanıt gerekiyor.</p>
            <ul>{state.listeningPractice?.slice().reverse().map((result) => <li key={result.id}>
              <button className="link-button" onClick={() => go({ type: 'listening-practice-results', resultId: result.id, fromHistory: true })}>
                {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone }).format(new Date(result.at))} · {listeningStageLabel[result.stage]} · {listeningResultLabel(result)} · {result.answers.filter(({ outcome }) => outcome === 'correct').length}/2
              </button>
            </li>)}</ul>
          </section>}
          {skill === 'speaking' && <>
            {state.speakingSessions.length > 0 && <section className="surface section">
              <h2>Konuşma oturumları</h2>
              <ul>{state.speakingSessions.slice().reverse().map((session) => {
                const assessment = state.speakingAssessments.find(({ report }) => report.sessionId === session.id)
                const label = assessment ? (speakingSuccesses(assessment.report).length
                  ? 'Raporda bağımsız kullanım' : 'Rapor kaydedildi') :
                  session.reportedAt ? 'Yapıldığı bildirildi · Rapor bekleniyor' : session.startedAt ? 'Başlangıç bildirildi' : 'Hazırlandı'
                const rechecked = assessment && new Set(checkedSpeakingTargets(state, assessment)).size
                return <li key={session.id}><button className="link-button" onClick={() =>
                  go({ type: 'speaking', sessionId: session.id, lessonId: session.lessonId })}>
                  {speakingTask(session.taskId)?.title ?? course.unit.lessons.find(({ id }) => id === session.lessonId)?.title} · {label}
                  {Boolean(rechecked) && ' · Yeni oturumda yeniden gözlendi'}</button></li>
              })}</ul>
            </section>}
            {speakingOptions(state, course, centerSelection.minutes).length > 0 && <button className="secondary" onClick={() => {
              changeCenter({ view: 'skill', skill: 'speaking', page: 0, activityId: undefined })
              go({ type: 'center' })
            }}>Konuşma görevlerini seç</button>}
          </>}
          {skill !== 'speaking' && !pilotAction && !matching && <p>Bu beceri için şu anda açılabilecek bir çalışma yok.</p>}
          <div className="button-row">
            {pilotAction && <button className="primary" onClick={() => go({ type: pilotAction.type })}>{pilotAction.label}</button>}
            {matching && <button className={pilotAction ? 'secondary' : 'primary'}
              onClick={() => start(matching.plan, centerSelection.minutes)}>{matching.title} çalışmasını aç</button>}
            {matching && <button className="link-button" onClick={() => {
              changeCenter({ view: 'skill', skill, page: 0, activityId: undefined })
              go({ type: 'center' })
            }}>Diğer çalışmaları gör</button>}
          </div>
        </div>} />
    }
    else if (screen.type === 'listening-practice') {
      const source = listeningSources(course).find(({ id }) => id === screen.sourceId)
      if (source) content = study({ kind: 'listening-practice', sourceId: source.id, lessonId: source.lessonId }, (session) =>
        <ListeningPracticeView source={source} busy={busy}
          stage={listeningStage(state, source, session.draft.openedAt, session.draft.id)}
          familiar={listeningSourceSeen(state, source, session.draft.id)}
          submit={(answers) => completeStudy(session, (current, _lesson, stored) => finishListeningPractice(current, source, stored, answers, nowISO()),
            () => go({ type: 'listening-practice-results', resultId: session.draft.id, ...extraStudy(session.draft) }))}
          defer={() => void changeDay('listening')} />)
    }
    else if (screen.type === 'listening-practice-results') {
      const result = state.listeningPractice?.find(({ id }) => id === screen.resultId)
      const source = result && listeningSources(course).find(({ id }) => id === result.taskId)
      const voice = result && episodeVoicePlan(state, result, now)
      const deferredVoice = state.dayChoices?.day === program.progress.day && state.dayChoices.deferred?.includes('speaking')
      const fitsVoice = voice && voice.minutes <= program.remaining && voice.minutes * 60 <= program.remainingActiveSeconds
      if (result && source) content = <>
        <ListeningPracticeResults source={source} result={result} />
        {voice && <section className="surface section">
          <h2>Dinlediğini konuşmada kullan</h2><p>{voice.reason}</p>
          {deferredVoice ? <p>Bugün konuşmayı erteledin. Dinleme sonucunu sakladık.</p> :
            <div className="button-row">
              <button className="primary" disabled={busy} onClick={() => start(voice,
                screen.extraOrigin === 'center' ? (screen.extraBudget ?? centerSelection.minutes) as CenterBudget :
                  Boolean(screen.extraDay || !fitsVoice))}>
                {fitsVoice && !screen.extraDay ? 'Bağlı konuşmayı hazırla' : 'Bağlı konuşmayı ek çalışma olarak aç'}
              </button>
              <button className="secondary" disabled={busy} onClick={() => void changeDay('speaking')}>Konuşmayı bugünlük ertele</button>
            </div>}
        </section>}
        {screen.fromHistory ? <button className="secondary" onClick={() => go({ type: 'skill-detail', skill: 'listening' })}>Dinleme geçmişime dön</button>
          : returnActions(screen, true)}
      </>
    }
    else if (screen.type === 'listening-pilot' && pilot) content = state.listeningPilot
      ? <ListeningPilotResults pilot={pilot} result={state.listeningPilot} back={() => go({ type: 'skills' })} />
      : study({ kind: 'listening-pilot', pilotId: pilot.id }, (session) => <ListeningPilotView pilot={pilot} busy={busy}
        familiar={listeningPilotMode(pilot, state, session.draft) === 'familiar'}
        submit={(answers) => completeStudy(session, (current, _lesson, stored) => finishListeningPilot(current, stored, answers, nowISO()),
          () => go({ type: 'listening-pilot' }))}
        leave={() => go({ type: 'skills' })} />)
    else if (screen.type === 'writing-pilot' && writingPilot) content = writingResult
      ? <WritingPilotResults pilot={writingPilot} result={writingResult} back={() => go({ type: 'skills' })}
        onDaily={continueDaily} dailyLabel={hasDailyNext ? 'Günlük çalışmaya devam et' : program.planComplete ? 'Günlük sonucu gör' : 'Günlük plana dön'}
        onSettings={() => go({ type: 'settings' })}
        saveFeedback={(report, source) => update((current) => saveWritingFeedback(current, writingResult, report, source))}
        followups={<WritingFollowupHistory pilot={writingPilot} result={writingResult}
          save={(request, report) => update((current) => saveRevisionFeedback(current, request, report))}
          onSettings={() => go({ type: 'settings' })} resumePhase={pendingFollowup?.phase}
          revise={revisionTask && (() => go({ type: 'writing-followup', task: revisionTask }))}
          transfer={transferTask && (() => go({ type: 'writing-followup', task: transferTask }))} />} />
      : study({ kind: 'writing-pilot', pilotId: writingPilot.id }, (session) => <WritingPilotView pilot={writingPilot} busy={busy}
        submit={() => completeStudy(session, (current, _lesson, stored) => finishWritingPilot(current, stored, nowISO()),
          () => go({ type: 'writing-pilot' }))}
        leave={() => go({ type: 'skills' })} />)
    else if (screen.type === 'writing-followup' && writingPilot && writingResult) {
      const material = writingFollowupMaterial(writingPilot, writingResult, screen.task)
      const back = () => go({ type: 'writing-pilot' })
      content = material ? study(screen.task, (session) =>
        <WritingFollowupView pilot={writingPilot} result={writingResult} material={material} busy={busy}
          transfer={screen.task.phase === 'transfer'} leave={back}
          submit={() => completeStudy(session, (current, _lesson, stored) => finishWritingFollowup(current, stored, nowISO()), back)} />)
        : <button type="button" className="secondary" onClick={back}>Yazma kaydına dön</button>
    }
    else if (screen.type === 'diagnostic' && diagnostic) content = study({ kind: 'diagnostic' }, (session) => <DiagnosticView key={diagnostic.exercise.id}
      state={state} course={course} busy={busy} back={() => go({ type: 'home' })}
      submit={(id, answer, played) => completeStudy(session, (current) => finishDiagnostic(current, course, id, answer, nowISO(), played),
        (saved) => go({ type: nextDiagnostic(course, saved) ? 'diagnostic' : 'skills' }))} />)
    else if (screen.type === 'skills') {
      content = <SkillProfile state={state} course={course} now={now} plan={plan} timeZone={timeZone} onStart={start} alternatives={program.alternatives}
        onSkill={(skill) => go({ type: 'skill-detail', skill })} onResult={() => go({ type: 'placement-results' })}
        onHistory={() => go({ type: 'progress-history' })} onEdit={() => go({ type: 'settings' })} actions={<>
        {assessmentAction}
        {diagnostic && <button className="secondary" onClick={() => go({ type: 'diagnostic' })}>Tanılamaya devam et</button>}
        {activeRescreen && <button className="secondary" onClick={() => assessment ? go({ type: 'assessment' }) :
          void update((current) => finishPlacementTrack(current, nowISO()), () => go({ type: 'placement-results' }))}>Başlangıç taramasına devam et</button>}
        {!activeRescreen && <button className="link-button" disabled={busy || rescreenBlockedByDraft}
          title={rescreenBlockedByDraft ? 'Önce açık değerlendirme taslağını tamamla.' : undefined}
          onClick={() => void update((current) => rescreenPlacementTrack(current, nowISO()),
            (saved) => go({ type: saved.placementTrack?.completedAt ? 'placement-results' : 'assessment' }))}>
          Başlangıç taramasını yenile</button>}
      </>} />
    }
    else if (screen.type === 'settings') content = <>
      {screen.returnReview && <button className="link-button" onClick={() => {
        if (screen.returnReview) go({ type: 'open-review', ...extraStudy(screen), ...screen.returnReview })
      }}>Açık yanıta dön</button>}
      <Settings key={state.profile.id} state={state} busy={busy} notice={setNotice}
      onSave={(profile) => update((current) => ({ ...current, profile }))}
      onRestore={(candidate) => save(() => repository.restore(candidate, state), () => {
        go({ type: 'home' })
        setNotice('Yedek geri yüklendi.')
      })} />
    </>
    else if (screen.type === 'explanation' && lesson) {
      const nextExercise = program.continuation && 'minutes' in program.continuation ? program.continuation :
        program.continuationChoices.find(({ task }) => 'minutes' in task)?.task
      content = <>
        <header className="page-heading"><div><h1>{lesson.title}</h1>
          <p>Önceki örnekleri ve açıklamaları puanlama olmadan gözden geçir.</p></div></header>
        <LessonNotes lesson={lesson} state={state} />
        <div className="button-row section">
          <button className="secondary" onClick={() => go({ type: 'home' })}>Günlük plana dön</button>
          {nextExercise && <button className="primary" onClick={() => start(nextExercise,
            program.targetReached || program.stopped ? true : 'target')}>Alıştırmaya devam et</button>}
        </div>
      </>
    }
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
      attempts={screen.attempts} renderOpenReview={renderOpenReview} actions={returnActions(screen, screen.attempts.some(({ evidence }) => evidence.skill === 'writing'), lesson.id)} />
    else if (screen.type === 'pedagogy' && lesson && lesson.pedagogy) {
      const selected = screen.vocabularyCardIds
      content = study({ kind: 'pedagogy', lessonId: lesson.id, phase: screen.phase, ...(selected && { vocabularyCardIds: selected }) }, (session, previousLesson) => {
        const activeLesson = previousLesson ?? lesson
        const sessionState = withStudyBudget(state, session.draft.budget)
        const classic = phaseTasks(sessionState, activeLesson, screen.phase, session.draft.openedAt, selected)
        const versions = screen.phase === 'vocabulary' ? [
          phaseTasks(sessionState, activeLesson, screen.phase, session.draft.openedAt, selected, true, course),
          phaseTasks(sessionState, activeLesson, screen.phase, session.draft.openedAt, selected, true),
          classic,
        ] : [classic]
        const version = vocabularyTaskVersion(versions, session.draft.itemIds)
        const focusedVocabulary = versions.length > 1 && version >= 0 && version < 2
        const tasks = versions[version] ?? classic
        return <PedagogyView course={course} lesson={activeLesson} phase={screen.phase} tasks={tasks} state={state}
          busy={busy} focusedVocabulary={focusedVocabulary} onDefer={() => changeDay('listening', { type: screen.extraOrigin === 'center' ? 'center' : 'home' })}
          submit={(answers, listening) => completeStudy(session, (current, restored) =>
            finishPedagogy(current, course, restored ?? lesson, screen.phase, answers, nowISO(), listening, session.draft.openedAt, selected, {
              focusedVocabulary, adaptiveVocabulary: focusedVocabulary && version === 0, deferListening: current.dayChoices?.day === program.progress.day && current.dayChoices.deferred?.includes('listening'),
            }),
            (saved) => go({ type: 'pedagogy-results', ...extraStudy(session.draft), phase: screen.phase, lessonId: lesson.id, previousLesson,
              retryListening: screen.phase === 'listening' && Boolean(receptionTask(state, lesson, 'listening')?.previous.length),
              attempts: saved.attempts.filter(({ study }) => study?.sessionId === session.draft.id) }))} />
      })
    } else if (screen.type === 'pedagogy-results' && lesson && lesson.pedagogy) {
      content = <PedagogyResults lesson={screen.previousLesson ?? lesson} phase={screen.phase} state={state} attempts={screen.attempts} renderOpenReview={renderOpenReview} retryListening={screen.retryListening} actions={returnActions(screen, screen.phase === 'revision', lesson.id)} />
    } else if (screen.type === 'vocabulary') {
      const { cardIds } = screen
      content = study({ kind: 'vocabulary', cardIds }, (session) => {
        const versions = [poolVocabularyTasks(course, cardIds, true, { state, at: session.draft.openedAt }),
          poolVocabularyTasks(course, cardIds, true), poolVocabularyTasks(course, cardIds)]
        const version = vocabularyTaskVersion(versions, session.draft.itemIds)
        const focused = version >= 0 && version < 2
        const tasks = versions[version] ?? versions[2]
        return <>
          <header className="page-heading"><div><h1>Bağımsız kelime çalışması</h1></div></header>
          <VocabularyPractice language={course.language} focused={focused} getEntry={(id) => vocabularyPool(course).get(id)}
            tasks={tasks} busy={busy} submit={(answers) => completeStudy(session, (current) =>
              finishPoolVocabulary(current, course, cardIds, answers, nowISO(), timeZone, session.draft.extraDay, session.draft.extraBudget, { focused, opened: true, adaptiveAt: version === 0 ? session.draft.openedAt : undefined }),
            (saved) => go({ type: 'vocabulary-results', ...extraStudy(session.draft), cardIds, attempts: saved.attempts.filter(({ study }) => study?.sessionId === session.draft.id) }))} />
        </>
      })
    } else if (screen.type === 'vocabulary-results') {
      const tasks = poolVocabularyTasks(course, screen.cardIds)
      content = <>
        <header className="page-heading"><div><h1>Kelime çalışmasının sonucu</h1><p>{screen.attempts.length ? 'İlk yazılı tekrar en az 24 saat sonra açılır.' :
          'Atladığın kelimeler daha sonra yeniden çalışılabilir.'}</p></div></header>
        {tasks.map(({ exercise, label, conceptId }) => {
          const attempt = screen.attempts.find(({ exerciseId }) => exerciseId === exercise.id)
          const card = vocabularyPool(course).get(conceptId)?.card
          if (!attempt || !card) return null
          if (exercise.kind === 'open' && attempt.response !== 'unknown') return renderOpenReview(attempt)
          const feedback = vocabularyFeedback({ stage: exercise.kind === 'single' ? 'recognition' : 'recall',
            card, exercise, language: course.language, answer: attempt.answer, correct: attempt.evidence.outcome === 'correct',
            unknown: attempt.response === 'unknown', supported: attempt.study && usedAnswerSupport(attempt) })
          return <article key={exercise.id} className="surface feedback section">
            <h2>{label}</h2><p>{exercise.prompt}</p>
            <p lang={course.language}><strong>Yanıtın</strong> {String(attempt.answer)}</p>
            <p>{attempt.evidence.outcome === 'correct' ? 'Doğru' :
              attempt.evidence.outcome === 'review_required' ? 'İnceleme bekliyor' : 'Tekrarda yeniden dene'}</p>
            {attempt.evidence.outcome === 'incorrect' && exercise.kind !== 'open' &&
              <p><strong>Beklenen yanıt</strong> {Array.isArray(exercise.accepted) ? exercise.accepted.join(' / ') : exercise.accepted}</p>}
            {(exercise.kind !== 'single' || attempt.evidence.outcome !== 'correct') && <p>{feedback.text}</p>}
            {exercise.kind !== 'single' && attempt.evidence.outcome === 'incorrect' && <blockquote lang={course.language}>{card.example}</blockquote>}
            {exercise.kind !== 'single' && <p>{feedback.next}</p>}
          </article>
        })}
        {returnActions(screen)}
      </>
    } else if (screen.type === 'review') {
      const entry = vocabularyIndex(course).get(screen.cardIds[screen.index])
      if (entry) {
        const { card } = entry
        const afterReview = (draft: StudyDraft) => () => {
          if (screen.index + 1 < screen.cardIds.length) go({ ...screen, ...extraStudy(draft), index: screen.index + 1 })
          else { go({ type: draft.extraOrigin === 'center' ? 'center' : 'home' }); setNotice('Kelime tekrarları kaydedildi.') }
        }
        content = study({ kind: 'review', cardId: card.id }, (session) => {
          const { exercise, context } = vocabularyReviewStudy(entry, session.draft.contentRevision)
          const learning = entry.learning && exercise ? { ...entry.learning, recall: exercise } : undefined
          return <>
          <header className="page-heading"><div><h1>Kelime tekrarı</h1><p>Kart {screen.index + 1} / {screen.cardIds.length}</p></div></header>
          {learning ? <TypedReview key={card.id} card={card} learning={learning} language={course.language} busy={busy}
            delayedContext={context} contextual={Boolean(context && entry.contextualReview)}
            grade={(answer) => gradeVocabularyRecall(learning.recall, answer, course.language)}
            onRate={(answer) => completeStudy(session, (current) => finishTypedReview(current, course, card.id, answer, nowISO(), session.draft.contentRevision), afterReview(session.draft))} />
            : <ReviewCard key={card.id} card={card} index={screen.index} total={screen.cardIds.length} busy={busy}
              onRate={async (result) => { await completeStudy(session, (current) => finishReview(current, card.id, result, nowISO()), afterReview(session.draft)) }} />}
          </>
        })
      }
    } else if (screen.type === 'speaking' && lesson && speakingSession) {
      content = <>{speakingSession.extraDay && <p className="notice">Ek çalışma</p>}
      <SpeakingView key={speakingSession.id} lesson={lesson} session={speakingSession} state={state} plan={plan} busy={busy}
        actions={returnActions(speakingSession, Boolean(speakingSession.taskId))}
        onStarted={() => update((current) => markSpeakingSession(current, speakingSession.id, 'started', nowISO()))}
        onReported={() => update((current) => markSpeakingSession(current, speakingSession.id, 'reported', nowISO()),
          () => go({ type: speakingSession.extraOrigin === 'center' ? 'center' : 'home' }))}
        onSkip={() => changeDay('speaking', { type: speakingSession.extraOrigin === 'center' ? 'center' : 'home' })}
        onSilent={() => changeDay('quiet')}
        onImport={(report) => update((current) => importReport(current, lesson, report, nowISO()),
          () => { window.scrollTo(0, 0); mainRef.current?.focus(); setNotice('Rapor kaydedildi ve günlük plan güncellendi.') })} /></>
    } else {
      const pending = state.speakingSessions.slice().reverse().find((session) =>
        !state.speakingAssessments.some(({ report }) => report.sessionId === session.id))
      const deferredSpeaking = state.dayChoices?.day === program.progress.day && state.dayChoices.deferred?.includes('speaking')
      const resumeLessonId = resume && 'lessonId' in resume.task ? resume.task.lessonId : undefined
      const shownPlan = 'minutes' in plan ? plan : program.continuation
      content = <>
        {savedDrafts.length > resolvedDrafts.length && <details className="today-details">
          <summary>Eski taslaklar</summary><p>Bir soru sürümü veya çalışma sırası değiştiğinde eski taslak günlük sıradan çıkar. Bu taslakların yanıtları cihazda ve JSON yedeğinde saklanır.</p>
        </details>}
        <Dashboard state={state} course={course} program={program} start={() => start()} choose={start}
          continueLearning={(task) => start(task, program.targetReached || program.stopped ? true : 'target')}
          startExtra={(task) => start(task, true)}
          onStop={() => void changeDay('stopped')}
          onQuiet={shownPlan?.kind === 'speaking' ? () => void changeDay('quiet') : undefined}
          onDefer={shownPlan?.kind === 'speaking' ? () => void changeDay('speaking') : (shownPlan?.kind === 'listening-practice' || shownPlan?.kind === 'pedagogy' && shownPlan.phase === 'listening' &&
            course.unit.lessons.find(({ id }) => id === shownPlan.lessonId)?.teaching?.audioMode !== 'script-practice') ? () => void changeDay('listening') : undefined}
          onCenter={() => go({ type: 'center' })} resume={resume && {
            title: resume.extraDay ? 'Yarım kalan ek çalışma' : 'Yarım kalan çalışma',
            description: resumeLessonId ? course.unit.lessons.find(({ id }) => id === resumeLessonId)?.title ?? '' :
              resume.task.kind === 'review' ? 'Kelime tekrarı' : resume.task.kind === 'vocabulary' ? 'Bağımsız kelime çalışması' :
                resume.task.kind === 'listening-pilot' ? 'Dinleme değerlendirmesi' :
                  resume.task.kind === 'open-followup' ? phaseTitles[resume.task.phase] : 'Başlangıç tanılaması',
            action: () => resumeDraft(resume),
          }} />
        {pilot && !state.listeningPilot && !deferredListening && (!resume || resume.task.kind !== 'listening-pilot') &&
          <button className="link-button section" onClick={() => go({ type: 'listening-pilot' })}>Bağımsız dinleme örneğini aç</button>}
        {nextOpen && <button className="link-button section" onClick={() => go({
          type: 'open-review', attemptId: nextOpen.attempt.id, fromActivity: true,
        })}>Açık yanıt için sıradaki öneri · {phaseTitles[nextOpen.phase]}</button>}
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
            <button className="link-button" onClick={() => go({ type: 'speaking', lessonId: report.lessonId, sessionId: report.sessionId })}>
              {course.unit.lessons.find(({ id }) => id === report.lessonId)?.title}
            </button>
          </li>)}</ul>
        </details>}
        {pending && !deferredSpeaking && (plan.kind !== 'speaking' || pending.reportedAt) && <button className="link-button" onClick={() =>
          go({ type: 'speaking', lessonId: pending.lessonId, sessionId: pending.id })}>
          {pending.reportedAt ? 'Konuşma raporunu daha sonra ekle' : 'Hazırlanan konuşma oturumunu aç'}</button>}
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
        {state?.placementAt && <button disabled={busy || resetting} onClick={() => go({ type: 'skills' })}
          aria-current={['skills', 'skill-detail', 'placement-results', 'placement-answers', 'progress-history'].includes(screen.type) ? 'page' : undefined}
          aria-label="Gelişimim"><LearningIcon name="progress" /><span className="nav-full" aria-hidden="true">Gelişimim</span><span className="nav-short" aria-hidden="true">Gelişimim</span></button>}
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
