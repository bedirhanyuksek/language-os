import { conceptAttempts, latestWordReview, lessonAttempts } from './learning-history'
import { usesShortPlacement } from './placement-state'
import { speakingTask } from '../content/assessment/speaking-practice'
import { episodeForLesson, episodeForVoice } from '../content/assessment/spoken-episodes'
import { episodeVoicePlan, validSpeakingLink } from './spoken-episode-progress'
import { isEnglishB1Entry } from '../content/curriculum/route-entries'
import { englishB2GeneralIds } from '../content/curriculum/b2-general-en'
import { balancedDailyChoice, isReinforcement, type DailyCandidate } from './daily-selection'
import { activityReason, freshExercise } from './context-activities'
import { openReviewSnapshot } from './open-review'
import { receptionExercises, type Course, type Exercise, type Lesson } from '../content/schema'
import { canAccelerate, hasPendingDelayedReview, pedagogyPlan, phaseTasks, gradeVocabularyRecall, type ExerciseTask } from './pedagogy'
import { bridgeLesson, isLessonEvidence, needsBridge, nextDiagnostic } from './diagnostic'
import { familiarPlacementItems, independent, placementEntry } from './adaptive-placement'
import { workingLevelIndex, workingPlacement } from './working-placement'
import { assess, assessUnknownVocabulary, independentCorrect } from './assessment'
import { wordsPrepared } from './instruction'
import { answerSchema, levelSchema, type Answer, type ErrorRecord, type ExerciseAttempt, type Skill, type LearningGoal, type SkillMastery, type StudyPlan, type PedagogyPhase } from './model'
import { phaseMinutes, vocabularyCardLimit } from './study-session'
import { dayMs, firstReviewAt, reviewDueAt, scheduleReview } from './review'
import { reportSchema, validateSpeakingReport, pendingSpeakingCorrections, speakingFocus, speakingSuccesses, speakingWordGaps, type SpeakingReport, type SpeakingSession } from './speaking'
import type { LearningState, StudySession } from './state'
import { vocabularyIndex, vocabularyPool, vocabularyReviewExercise, vocabularyReviewStudy } from '../content/vocabulary'
import { focusedWordActivities, selectPoolCards, vocabularyLoad, vocabularyMinutes } from './vocabulary-load'

type AnsweredExercise = { exercise: Exercise; conceptId: string }
const continuationMinutes = 15
export type { ExerciseTask } from './pedagogy'

function recordAttempts(
  state: LearningState, tasks: AnsweredExercise[], answers: Record<string, Answer>,
  now: string, context: ExerciseAttempt['context'], contentVersion: 1 | 2, lessonId?: string,
): ExerciseAttempt[] {
  const attempts: ExerciseAttempt[] = []
  for (const { exercise, conceptId } of tasks) {
    const raw = answers[exercise.id]
    // A learner may defer a vocabulary item. It produces no attempt or evidence.
    if (context === 'vocabulary' && raw === 'Şimdilik geç') continue
    const unknown = context === 'vocabulary' && raw === 'Bilmiyorum'
    const parsed = answerSchema.safeParse(raw)
    if (!parsed.success || (exercise.kind === 'open' && typeof parsed.data !== 'string')) throw new Error('Devam etmek için bütün soruları yanıtla.')
    attempts.push({ id: `${state.profile.id}.attempt.${state.attempts.length + attempts.length + 1}`, context,
      contentVersion, lessonId, exerciseId: exercise.id, conceptId, answer: parsed.data,
      at: now, evidence: unknown ? assessUnknownVocabulary(exercise, state.profile.language) :
        assess(exercise, parsed.data, state.profile.language),
      ...(unknown && { response: 'unknown' as const }),
      ...(exercise.kind === 'open' && { openReview: openReviewSnapshot(exercise) }) })
  }
  return attempts
}

export function finishPlacement(state: LearningState, course: Course, answers: Record<string, Answer> | null, now: string): LearningState {
  if (state.placementAt) throw new Error('Başlangıç taraması zaten tamamlandı.')
  if (answers === null) {
    if (course.language !== 'es' || state.profile.language !== 'es' || state.placementTrack) {
      throw new Error('Bu başlangıç rotasında kısa taramayı kullan.')
    }
    return { ...state, placementAt: now }
  }
  const tasks = course.placement.map(({ exercise, objectiveId }) => ({ exercise, conceptId: objectiveId }))
  return { ...state, placementAt: now, attempts: recordAttempts(state, tasks, answers, now, 'placement', course.version) }
}

export function finishDiagnostic(state: LearningState, course: Course, exerciseId: string, answer: Answer, now: string, played: boolean) {
  const task = nextDiagnostic(course, state)
  if (!state.placementAt || !task || task.exercise.id !== exerciseId || (task.audio && !played)) {
    throw new Error('Tanılama görevi değişti veya ses henüz dinlenmedi.')
  }
  const attempts = recordAttempts(state, [{ exercise: task.exercise, conceptId: task.lesson.objective.id }],
    { [exerciseId]: answer }, now, 'diagnostic', course.version, task.lesson.id)
  return { ...state, attempts: [...state.attempts, ...attempts] }
}

function getConceptState(state: LearningState, lesson: Lesson, conceptId: string) {
  const attempts = lessonAttempts(state, lesson.id).filter((attempt) => attempt.conceptId === conceptId &&
    (attempt.context === 'lesson' || attempt.context === 'transfer'))
  const last = attempts.at(-1)
  return {
    attempts,
    ready: independentCorrect(last) &&
      !pendingSpeakingCorrections(state, lesson).some((item) => item.conceptId === conceptId),
  }
}

export function masteryFor(state: LearningState, lesson: Lesson): SkillMastery {
  const attempts = lessonAttempts(state, lesson.id).filter(isLessonEvidence)
  const observations: SkillMastery['observations'] = {}
  for (const { evidence } of attempts) {
    observations[evidence.observation] = (observations[evidence.observation] ?? 0) + 1
  }
  const delayed = state.reviews.filter((card) => lesson.vocabulary.some(({ id }) => id === card.cardId) &&
    card.lastResult === 'remembered' && card.lastAt &&
    Date.parse(card.lastAt) - Date.parse(card.introducedAt) >= dayMs)
  if (delayed.length) observations.retention = delayed.length
  const speakingEvidence = state.speakingAssessments.filter(({ report }) =>
    report.lessonId === lesson.id && (report.schemaVersion === 1
      ? report.observedErrors.length > 0 || report.successfulUses.length > 0 || report.vocabularyGaps.length > 0
      : report.observations.some(({ kind }) => kind !== 'insufficient_evidence')))
  const unaided = speakingEvidence.flatMap(({ report }) =>
    speakingSuccesses(report).map(({ id }) => `${report.sessionId}.${id}`))
  if (unaided.length) observations.speaking_independent = unaided.length
  if (speakingEvidence.length) observations.speaking_application = speakingEvidence.length
  const ready = lesson.concepts.every(({ id }) => getConceptState(state, lesson, id).ready)
  const transferred = !lesson.pedagogy || lesson.pedagogy.checks.every(({ conceptId }) =>
    independentCorrect(attempts.filter((item) => item.context === 'transfer' && item.conceptId === conceptId).at(-1)))
  const delayedGrammar = lesson.pedagogy && lesson.pedagogy.checks.every(({ conceptId }) => {
    const transfer = attempts.filter((item) => item.context === 'transfer' && item.conceptId === conceptId).at(-1)
    const check = attempts.filter((item) => item.context === 'delayed' && item.conceptId === conceptId).at(-1)
    return transfer && check && independentCorrect(transfer) && independentCorrect(check) &&
      check.exerciseId !== transfer.exerciseId &&
      Date.parse(check.at) - Date.parse(transfer.at) >= lesson.pedagogy!.reviewAfterHours * 3_600_000
  })
  if (delayedGrammar) observations.retention = (observations.retention ?? 0) + lesson.concepts.length
  const retained = ready && transferred && (lesson.pedagogy ? delayedGrammar : delayed.length === lesson.vocabulary.length)
  return { status: retained ? 'retained' : ready && transferred ? 'ready' : attempts.length ? 'developing' : 'not_assessed',
    evidenceIds: [...attempts.map(({ id }) => id), ...delayed.map(({ cardId }) => cardId),
      ...speakingEvidence.map(({ report }) => report.sessionId), ...unaided], observations }
}

export function lessonTasks(state: LearningState, lesson: Lesson): ExerciseTask[] {
  const tasks: ExerciseTask[] = []
  const guidedRetries: ExerciseTask[] = []
  let allReady = true
  for (const concept of lesson.concepts) {
    const { attempts, ready } = getConceptState(state, lesson, concept.id)
    allReady &&= ready
    const needsControlled = lesson.teaching && !attempts.some(({ evidence }) =>
      evidence.observation === 'controlled_production' && evidence.outcome === 'correct')
    if (ready && !needsControlled) continue
    const variants = lesson.teaching
      ? concept.variants.filter(({ kind }) => !['single', 'multiple', 'matching'].includes(kind))
      : concept.variants
    const exercise = freshExercise(variants, attempts)
    if (exercise) tasks.push({ conceptId: concept.id, exercise, label: concept.label })
    else if (lesson.teaching && attempts.at(-1)?.evidence.outcome === 'incorrect' &&
      !attempts.some(({ context }) => context === 'transfer')) {
      // Guided practice can revisit a model. Independent transfer still needs a fresh sample.
      const latestByExercise = new Map(attempts.map(({ exerciseId }, index) => [exerciseId, index]))
      const lastTried = variants.map(({ id }) => latestByExercise.get(id)!)
      const retry = variants[lastTried.indexOf(Math.min(...lastTried))]
      if (retry) guidedRetries.push({ conceptId: concept.id, exercise: retry, label: concept.label })
    }
  }
  if ((!lesson.pedagogy || (allReady && !tasks.length && !guidedRetries.length && wordsPrepared(state, lesson))) &&
    !state.attempts.some((attempt) => attempt.exerciseId === lesson.production.id)) {
    tasks.push({ conceptId: lesson.objective.id, exercise: lesson.production, label: 'Kendi cümleni yaz' })
  }
  return tasks.length ? tasks : guidedRetries
}

function spend(state: LearningState, kind: StudySession['kind'], itemId: string, minutes: number, now: string,
  extraDay?: string, extraOrigin?: StudySession['extraOrigin']): LearningState {
  const session = { id: `${state.profile.id}.study.${state.activity.length + 1}`, kind, itemId, at: now, minutes,
    ...(extraDay && { extraDay }), ...(extraOrigin && { extraOrigin }) }
  return { ...state, activity: [...state.activity, session] }
}

export function finishLesson(
  state: LearningState, course: Course, lesson: Lesson, answers: Record<string, Answer>, now: string,
): LearningState {
  if (!state.placementAt || !isUnlocked(state, course, lesson)) throw new Error('Dersin ön koşullarını tamamla.')
  const tasks = lessonTasks(state, lesson)
  if (!tasks.length || tasks.some(({ exercise }) => answers[exercise.id] === undefined) ||
    (lesson.teaching && Object.keys(answers).length !== tasks.length)) {
    throw new Error('Çalışma planı değişti. Günlük planı yeniden aç.')
  }
  const attempts = recordAttempts(state, tasks, answers, now, 'lesson', course.version, lesson.id)
  const newCards = (lesson.pedagogy ? [] : lesson.vocabulary).filter(({ id }) => !state.reviews.some(({ cardId }) => cardId === id))
  return spend({ ...state, attempts: [...state.attempts, ...attempts], reviews: [
    ...state.reviews, ...newCards.map(({ id }) => ({ cardId: id, step: 0, dueAt: firstReviewAt(now), introducedAt: now })),
  ] }, 'lesson', lesson.id, tasks.every(({ exercise }) => exercise.kind === 'open') ? 3 : lesson.minutes, now)
}

export function finishReview(state: LearningState, cardId: string, result: 'again' | 'remembered', now: string, typedAnswer?: string): LearningState {
  const card = state.reviews.find((item) => item.cardId === cardId)
  if (!card || reviewDueAt(card) > now) throw new Error('Bu kartın tekrar zamanı değişti.')
  let previousMisses = 0
  if (result === 'again' && card.lastResult === 'again') {
    for (let index = state.reviewHistory.length - 1; index >= 0; index--) {
      const entry = state.reviewHistory[index]
      if (entry.cardId !== cardId) continue
      if (entry.result === 'remembered') break
      previousMisses++
      if (previousMisses === 3) break
    }
  }
  return spend({ ...state,
    reviewHistory: [...state.reviewHistory, { cardId, at: now, result, mode: typedAnswer === undefined ? 'self_review' : 'typed', answer: typedAnswer }],
    reviews: state.reviews.map((item) => item === card ? scheduleReview(item, result, now, previousMisses) : item),
  }, 'review', cardId, 1, now)
}

export function finishPedagogy(
  state: LearningState, course: Course, lesson: Lesson, phase: PedagogyPhase,
  answers: Record<string, Answer>, now: string, listening?: 'played' | 'unavailable', taskAt = now,
  vocabularyCardIds?: readonly string[], options?: { deferListening?: boolean; focusedVocabulary?: boolean; adaptiveVocabulary?: boolean },
): LearningState {
  const placementReading = phase === 'reading' && canOpenPositionedReading(state, course, lesson)
  if (!state.placementAt || !lesson.pedagogy || (!placementReading && !isUnlocked(state, course, lesson))) throw new Error('Çalışma ön koşullarını tamamla.')
  const mastery = masteryFor(state, lesson).status
  if (!placementReading && mastery === 'not_assessed' && (!['transfer', 'vocabulary'].includes(phase) || !canAccelerate(state, course, lesson))) {
    throw new Error('Önce dersin temel pratiğini tamamla.')
  }
  if (lesson.teaching && phase === 'transfer' && !canAccelerate(state, course, lesson) && mastery !== 'not_assessed' &&
    !state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && context === 'transfer') &&
    lessonTasks(state, lesson).length) {
    throw new Error('Önce rehberli pratiği ve ilk yazını tamamla.')
  }
  if (vocabularyCardIds && phase !== 'vocabulary') throw new Error('Kelime grubu bu çalışmaya ait değil.')
  const tasks = phaseTasks(state, lesson, phase, taskAt, vocabularyCardIds, options?.focusedVocabulary, options?.adaptiveVocabulary ? course : undefined)
  const plan = pedagogyPlan(state, course, lesson, taskAt, ['ready', 'retained'].includes(mastery), undefined, options?.deferListening)
  const alternateReception = (phase === 'reading' || phase === 'listening') &&
    (plan?.phase === 'reading' || plan?.phase === 'listening')
  const silentAlternative = plan?.phase === 'listening' && phase !== 'listening' &&
    pedagogyPlan(state, course, lesson, taskAt, ['ready', 'retained'].includes(mastery), undefined, true)?.phase === phase
  if (!tasks.length || (plan?.phase !== phase && !alternateReception && !placementReading && !silentAlternative)) throw new Error('Çalışma planı değişti.')
  if (phase === 'listening' && lesson.teaching?.audioMode === 'script-practice') {
    return spend({ ...state, skippedListening: [...state.skippedListening, lesson.id] },
      'lesson', lesson.id, phaseMinutes.listening, now)
  }
  if (phase === 'listening' && listening === 'unavailable') {
    return { ...state, skippedListening: [...state.skippedListening, lesson.id] }
  }
  if (phase === 'listening' && listening !== 'played') throw new Error('Önce kaydı dinle.')
  if (vocabularyCardIds && Object.keys(answers).length !== tasks.length) throw new Error('Kelime grubu değişti.')
  const attempts = recordAttempts(state, tasks, answers, now, phase, course.version, lesson.id)
  const newCards = phase === 'vocabulary'
    ? lesson.vocabulary.filter(({ id }) => attempts.some(({ conceptId }) => conceptId === id) &&
      !state.reviews.some(({ cardId }) => cardId === id))
    : []
  const workedCards = new Set(attempts.map(({ conceptId }) => conceptId)).size
  const minutes = phase !== 'vocabulary' ? phaseMinutes[phase] : !workedCards ? 0 :
    vocabularyCardIds ? vocabularyMinutes(workedCards) : phaseMinutes[phase]
  return spend({ ...state, attempts: [...state.attempts, ...attempts], reviews: [
    ...state.reviews, ...newCards.map(({ id }) => ({ cardId: id, step: 0, dueAt: firstReviewAt(now), introducedAt: now })),
  ] }, 'lesson', lesson.id, minutes, now)
}

export function finishTypedReview(state: LearningState, course: Course, cardId: string, answer: string, now: string, savedRevision?: string) {
  if (!answer.trim() || answer.length > 2000) throw new Error('Geçerli bir hatırlama yanıtı yaz.')
  const entry = vocabularyIndex(course).get(cardId)
  const study = entry && savedRevision ? vocabularyReviewStudy(entry, savedRevision) : undefined
  if (study && study.revision !== savedRevision) throw new Error('Kelime tekrarının soru sürümü değişti.')
  const exercise = study?.exercise ?? vocabularyReviewExercise(entry)
  if (!exercise) throw new Error('Kelime üretim görevi bulunamadı.')
  return finishReview(state, cardId, gradeVocabularyRecall(exercise, answer, course.language), now, answer.trim())
}

export function poolVocabularyTasks(course: Course, cardIds: readonly string[], focused = false,
  adaptive?: { state: LearningState; at: string }): ExerciseTask[] {
  const pool = vocabularyPool(course)
  if (!cardIds.length || cardIds.length > vocabularyCardLimit ||
      new Set(cardIds).size !== cardIds.length || cardIds.some((id) => !pool.has(id))) return []
  return cardIds.flatMap((conceptId, index) => {
    const { learning: { recognize, recall, use }, sense } = pool.get(conceptId)!
    const recognition = { conceptId, exercise: recognize, label: 'Anlamı bağlamdan çıkar' }
    const retrieval = { conceptId, exercise: recall, label: 'İfadeyi yazılı hatırla' }
    const production = { conceptId, exercise: use, label: 'Yeni durumda kendi cümleni kur' }
    if (!focused) return [{ ...recognition, label: 'Anlamı tanı' }, retrieval, production]
    if (sense.expansion) return [recognition, retrieval, production]
    const baseline = index % 3 === 0 ? ['recognize'] as const : index % 3 === 1 ? ['recall'] as const : ['recognize', 'recall'] as const
    const kinds = adaptive ? focusedWordActivities(adaptive.state, course, conceptId, adaptive.at, [...baseline], true) : baseline
    const choices = { recognize: recognition, recall: retrieval, use: production }
    return kinds.map((kind) => choices[kind])
  })
}

export function poolVocabularyPlan(state: LearningState, course: Course, now: string, timeZone: string,
  reserved = 0, requested?: readonly string[], extra: boolean | number = false): Extract<StudyPlan, { kind: 'vocabulary' }> | undefined {
  if (!state.placementAt || !vocabularyPool(course).size || state.reviews.some((card) => reviewDueAt(card) <= now)) return
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(new Date(now))
  if (!extra && !state.profile.days.includes(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday))) return
  const remaining = (typeof extra === 'number' ? extra : extra ? continuationMinutes :
    state.profile.minutes - dailyStudyProgress(state, now, timeZone).targetUsed) - reserved
  if (remaining < vocabularyMinutes(1)) return
  const load = vocabularyLoad(state, course, now, timeZone, remaining, Boolean(extra))
  const pool = vocabularyPool(course)
  const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' })
  const today = dayFormat.format(new Date(now))
  const introducedCards = new Set(state.attempts.filter(({ at, conceptId, context }) => context === 'vocabulary' && pool.has(conceptId) &&
    at <= now && dayFormat.format(new Date(at)) === today).map(({ conceptId }) => conceptId))
  const budget = Math.max(state.profile.minutes, typeof extra === 'number' ? extra : 0)
  const cap = Math.max(1, Math.min(14, Math.floor((budget - 2) / 4)))
  const allowance = Math.max(0, cap - introducedCards.size)
  const cardIds = selectPoolCards(state, course, now, { ...load, availableNew: Math.min(load.availableNew, allowance) }, requested)
  if (!cardIds.length || requested && cardIds.length !== requested.length) return
  return { kind: 'vocabulary', cardIds, minutes: vocabularyMinutes(cardIds.length),
    reason: 'İfadeleri bağlamda keşfet veya hatırlamayı dene. İlk bağımsız tekrar en az 24 saat sonra açılır.' }
}

export function finishPoolVocabulary(state: LearningState, course: Course, cardIds: readonly string[],
  answers: Record<string, Answer>, now: string, timeZone: string, extraDay?: string, extraBudget?: number,
  options?: { focused?: boolean; opened?: boolean; adaptiveAt?: string }): LearningState {
  const available = options?.opened
    ? state.placementAt && state.profile.language === course.language && !state.reviews.some(({ cardId }) => cardIds.includes(cardId))
    : poolVocabularyPlan(state, course, now, timeZone, 0, cardIds, extraBudget ?? Boolean(extraDay))
  const tasks = poolVocabularyTasks(course, cardIds, options?.focused, options?.adaptiveAt ? { state, at: options.adaptiveAt } : undefined)
  if (!available || !tasks.length || Object.keys(answers).length !== tasks.length) {
    throw new Error('Kelime grubu veya bugünkü çalışma bütçesi değişti.')
  }
  const attempts = recordAttempts(state, tasks, answers, now, 'vocabulary', course.version)
  const workedCards = [...new Set(attempts.map(({ conceptId }) => conceptId))]
  const dueAt = firstReviewAt(now)
  return spend({ ...state, attempts: [...state.attempts, ...attempts],
    reviews: [...state.reviews, ...workedCards.map((cardId) => ({ cardId, step: 0, dueAt, introducedAt: now }))],
  }, 'vocabulary', workedCards[0] ?? cardIds[0], workedCards.length ? vocabularyMinutes(workedCards.length) : 0, now, extraDay)
}

export function recurringErrors(state: LearningState, lesson: Lesson): ErrorRecord[] {
  return lesson.concepts.flatMap(({ id, label }) => {
    const incorrect = state.attempts.filter((attempt) => attempt.conceptId === id && attempt.evidence.outcome === 'incorrect')
    if (incorrect.length < 2) return []
    const last = incorrect.at(-1)!
    return [{ id: last.id, lessonId: lesson.id, label, example: String(last.answer) }]
  })
}

export function beginSpeaking(state: LearningState, lesson: Lesson, now: string, sessionId: string, extraDay?: string,
  extraOrigin?: SpeakingSession['extraOrigin'], taskId?: string, listeningResultId?: string): LearningState {
  const task = speakingTask(taskId)
  const episode = episodeForVoice(taskId)
  if (episode || listeningResultId) {
    const result = state.listeningPractice?.find(({ id }) => id === listeningResultId)
    if (!result || episodeVoicePlan(state, result, now)?.taskId !== taskId || episode?.lessonId !== lesson.id) {
      throw new Error('Bu konuşma için önce bağlı dinleme veya önceki konuşma raporunu tamamla.')
    }
  }
  const ready = taskId ? Boolean(state.placementAt && task?.lessonId === lesson.id &&
    lesson.id.startsWith(`${state.profile.language}.`)) :
    Boolean(lesson.speaking && wordsPrepared(state, lesson) && state.attempts.some((attempt) => attempt.lessonId === lesson.id))
  if (!ready) {
    throw new Error('Konuşma görevini açmak için önce dersi tamamla.')
  }
  const existing = state.speakingSessions.find((session) => session.lessonId === lesson.id && session.taskId === taskId && session.listeningResultId === listeningResultId &&
    (!taskId || (!session.reportedAt && !state.speakingAssessments.some(({ report }) => report.sessionId === session.id))))
  if (existing) return !episode && extraDay && !existing.extraDay
    ? { ...state, speakingSessions: state.speakingSessions.map((session) => session === existing ? { ...session, extraDay, extraOrigin } : session) }
    : state
  const session: SpeakingSession = {
    id: sessionId, lessonId: lesson.id, language: state.profile.language, target: state.profile.target, createdAt: now,
    ...(taskId && { taskId }), ...(listeningResultId && { listeningResultId }),
    ...(extraDay && { extraDay }), ...(extraOrigin && { extraOrigin }),
  }
  return { ...state, speakingSessions: [...state.speakingSessions, session] }
}

export function markSpeakingSession(state: LearningState, sessionId: string, status: 'started' | 'reported', now: string): LearningState {
  const session = state.speakingSessions.find(({ id }) => id === sessionId)
  const task = speakingTask(session?.taskId)
  if (!session || !task || now < (session.startedAt ?? session.createdAt)) throw new Error('Konuşma oturumu bulunamadı.')
  if (status === 'started' ? session.startedAt : session.reportedAt) return state
  const next = { ...state, speakingSessions: state.speakingSessions.map((entry) => entry === session
    ? { ...entry, startedAt: entry.startedAt ?? now, ...(status === 'reported' && { reportedAt: now }) } : entry) }
  return status === 'reported' && !state.activity.some(({ kind, itemId }) => kind === 'speaking' && itemId === session.id)
    ? spend(next, 'speaking', session.id, task.minutes, now, session.extraDay, session.extraOrigin) : next
}

export function importReport(state: LearningState, lesson: Lesson, candidate: SpeakingReport, now: string): LearningState {
  const report = reportSchema.parse(candidate)
  if (state.speakingAssessments.some((assessment) => assessment.report.sessionId === report.sessionId)) {
    throw new Error('Bu oturumun raporu daha önce kaydedildi.')
  }
  const session = state.speakingSessions.find(({ id }) => id === report.sessionId)
  if (!session) throw new Error('Konuşma oturumu bulunamadı.')
  validateSpeakingReport(report, session, lesson)
  if (!validSpeakingLink(state, session)) throw new Error('Konuşmanın dinleme bağlantısı geçersiz.')
  if (session.taskId && now < (session.startedAt ?? session.createdAt)) throw new Error('Konuşma raporunun tarihi oturumdan önce olamaz.')
  const gaps = new Set(speakingWordGaps(report))
  const newCards = lesson.vocabulary.filter(({ id }) => gaps.has(id) && !state.reviews.some(({ cardId }) => cardId === id))
  const next: LearningState = { ...state,
    speakingAssessments: [...state.speakingAssessments, { report, importedAt: now, attemptCountAtImport: state.attempts.length, source: 'external_report' }],
    reviews: [
      ...state.reviews.map((card) => gaps.has(card.cardId)
        ? { cardId: card.cardId, introducedAt: card.introducedAt, dueAt: now, step: 0 }
        : card),
      ...newCards.map(({ id }) => ({ cardId: id, introducedAt: now, dueAt: firstReviewAt(now), step: 0 })),
    ],
  }
  if (!session.taskId) return spend(next, 'speaking', session.id, 5, now, session.extraDay, session.extraOrigin)
  const completed = report.schemaVersion === 2 && report.completionStatus === 'completed' &&
    report.observations.some(({ kind }) => kind !== 'insufficient_evidence')
  return completed ? markSpeakingSession(next, session.id, 'reported', now) : next
}

const tierLessons = {
  en: ['en.identity', 'en.rebook', 'en.experience', 'en.uncertainty', 'en.evidence'],
  ru: ['ru.cyrillic', 'ru.weekend', 'ru.service', 'ru.handover'],
  es: [],
}

function hasAdvancedStart(position: ReturnType<typeof workingPlacement>, tier: number) {
  return position.skills.filter(({ band, skill }) => band && ['grammar', 'reading', 'vocabulary'].includes(skill) &&
    workingLevelIndex(band) >= tier).length >= 2
}

export function positionedEntry(state: LearningState, course: Course, position = workingPlacement(state)) {
  const entry = placementEntry(state)
  if (!position.track || course.language === 'es') return entry
  if (entry && !position.hasNewEvidence && position.track.origin === 'existing') return entry
  let tier = Math.min(workingLevelIndex(position.level), workingLevelIndex(state.profile.target))
  while (tier >= 3 && !hasAdvancedStart(position, tier)) tier--
  if (tier === 0 && entry?.id === 'ru.cyrillic') return entry
  const priorityGap = position.gaps.find((item) => {
    const lesson = course.unit.lessons.find(({ id }) => id === item.lesson)
    const itemTier = lesson && workingLevelIndex(lesson.objective.level)
    return item.skill === 'grammar' && itemTier === tier && workingLevelIndex(item.band) === tier
  })
  if (priorityGap) return { id: priorityGap.lesson, guidedEntry: true,
    reason: `Tarama “${priorityGap.focus}” konusunda rehberli çalışmanın yararlı olacağını gösterdi.` }
  const socialStart = course.language === 'en' && tier === 2 && state.profile.goals.includes('general') &&
    !state.profile.goals.includes('professional') &&
    state.profile.prioritySkills?.some((skill) => skill === 'speaking' || skill === 'listening')
  const generalB2Start = course.language === 'en' && tier === 3 && state.profile.goals.includes('general') &&
    !state.profile.goals.includes('professional') && course.unit.lessons.some(({ id }) => id === 'en.weekend-compromise')
  const id = generalB2Start ? 'en.weekend-compromise' : socialStart ? 'en.story' : tierLessons[course.language][tier]
  if (position.source === 'supported' && entry?.id === id) return entry
  if (!id || (tier === 0 && entry)) return entry
  return { id, guidedEntry: true, reason: position.reason }
}

function readingCheckLesson(state: LearningState, course: Course, position = workingPlacement(state)) {
  if (!position.track || course.language === 'es') return
  const band = position.skills.find(({ skill }) => skill === 'reading')?.band
  if (!band || workingLevelIndex(band) <= workingLevelIndex(position.level) ||
    workingLevelIndex(band) > workingLevelIndex(state.profile.target)) return
  return course.unit.lessons.find(({ id, pedagogy }) => id === tierLessons[course.language][workingLevelIndex(band)] && pedagogy)
}

export function positionedReading(state: LearningState, course: Course, now: string): Extract<StudyPlan, { kind: 'pedagogy' }> | undefined {
  const lesson = readingCheckLesson(state, course)
  if (!lesson || !phaseTasks(state, lesson, 'reading', now).length) return
  return { kind: 'pedagogy', phase: 'reading', lessonId: lesson.id, minutes: phaseMinutes.reading,
    reason: 'Okuma örneklerin daha ileri bir metni destekliyor. Kısa bir yeni metinle doğrula.' }
}

export function canOpenPositionedReading(state: LearningState, course: Course, lesson: Lesson) {
  return readingCheckLesson(state, course)?.id === lesson.id || state.studyDrafts?.some(({ task }) =>
    task.kind === 'pedagogy' && task.phase === 'reading' && task.lessonId === lesson.id) === true
}

function hasPositionedLessonProgress(state: LearningState, lesson: Lesson) {
  return state.profile.language !== 'es' && usesShortPlacement(state.placementTrack) &&
    lessonAttempts(state, lesson.id).some(({ context }) => context === 'lesson' || context === 'transfer')
}

export function isUnlocked(state: LearningState, course: Course, lesson: Lesson, entry = positionedEntry(state, course)): boolean {
  if (entry?.guidedEntry && entry.id === lesson.id || hasPositionedLessonProgress(state, lesson)) return true
  if (englishB2GeneralIds.has(lesson.id)) {
    const position = workingPlacement(state)
    if (workingLevelIndex(position.level) < 3 || !hasAdvancedStart(position, 3)) return false
  }
  if (course.language === 'en' && isEnglishB1Entry(lesson.id)) {
    const position = workingPlacement(state)
    if (workingLevelIndex(position.level) < 2 ||
      (position.track && position.skills.every(({ band }) => !band || workingLevelIndex(band) < 2))) return false
  }
  if (lesson.id === 'en.report' && usesShortPlacement(state.placementTrack)) {
    const position = workingPlacement(state)
    const prior = course.unit.lessons.find(({ id }) => id === 'en.uncertainty')
    const track = position.track
    const chronology = track && !familiarPlacementItems(state, track).has('en.assess.adv.g3') &&
      track.samples.some((sample) => sample.itemId === 'en.assess.adv.g3' && independent(sample) &&
        sample.result === 'correct' && (track.origin !== 'new' || sample.timing === 'before_teaching'))
    if (chronology && prior && hasAdvancedStart(position, 3) &&
      ['ready', 'retained'].includes(masteryFor(state, prior).status)) return true
  }
  return lesson.prerequisites.every((prerequisite) => {
    const source = course.unit.lessons.find(({ objective }) => objective.id === prerequisite)
    return source && ['ready', 'retained'].includes(masteryFor(state, source).status) && wordsPrepared(state, source)
  })
}

export function dueCards(state: LearningState, now: string): string[] {
  return state.reviews.filter((card) => reviewDueAt(card) <= now).sort((a, b) => reviewDueAt(a).localeCompare(reviewDueAt(b)))
    .map(({ cardId }) => cardId)
}

export function dailyMinutes(state: LearningState, now: string, timeZone: string) {
  const { targetMinutes, extraMinutes } = dailyStudyProgress(state, now, timeZone)
  return targetMinutes + extraMinutes
}

export function dailyStudyProgress(state: LearningState, now: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const day = formatter.format(new Date(now))
  const timestamp = Date.parse(now)
  const activity = state.activity.filter(({ at }) => {
    const date = new Date(at)
    return date.getTime() <= timestamp && formatter.format(date) === day
  })
  let targetMinutes = 0
  let targetElapsedSeconds: number | undefined
  let extraElapsedSeconds: number | undefined
  let extraMinutes = 0
  let elapsedSeconds: number | undefined
  for (const item of activity) {
    if (item.extraDay) {
      extraMinutes += item.minutes
      if (item.elapsedSeconds !== undefined) extraElapsedSeconds = (extraElapsedSeconds ?? 0) + item.elapsedSeconds
    }
    else {
      targetMinutes += item.minutes
      if (item.elapsedSeconds !== undefined) targetElapsedSeconds = (targetElapsedSeconds ?? 0) + item.elapsedSeconds
    }
    if (item.elapsedSeconds !== undefined) elapsedSeconds = (elapsedSeconds ?? 0) + item.elapsedSeconds
  }
  const continued = state.activity.some(({ extraDay, extraOrigin, at }) => !extraOrigin && extraDay === day && Date.parse(at) <= timestamp) ||
    (state.studyDrafts ?? []).some(({ extraDay, extraOrigin, openedAt }) => !extraOrigin && extraDay === day && Date.parse(openedAt) <= timestamp) ||
    state.speakingSessions.some(({ extraDay, extraOrigin, createdAt }) => !extraOrigin && extraDay === day && Date.parse(createdAt) <= timestamp)
  return { day, activity: activity.filter(({ minutes }) => minutes > 0), targetMinutes, targetUsed: targetMinutes, targetElapsedSeconds, extraMinutes, extraElapsedSeconds, elapsedSeconds, continued }
}

export function needsEnglishStarter(state: LearningState) {
  const entry = placementEntry(state)
  return (!entry && (state.profile.selfEstimateUnknown || ['A1', 'A2'].includes(state.profile.estimate))) ||
    entry?.id === 'en.identity' || ['A1', 'A2'].includes(state.profile.target) || state.attempts.filter(({ context, evidence }) =>
    context === 'placement' && evidence.skill === 'grammar' && evidence.outcome === 'incorrect').length >= 4 ||
    state.attempts.some(({ lessonId, context }) => lessonId === 'en.identity' && context === 'lesson')
}

export function routeLessons(state: LearningState, course: Course, entry = positionedEntry(state, course)) {
  const targetIndex = levelSchema.options.indexOf(state.profile.target)
  const position = workingPlacement(state)
  const bridge = bridgeLesson(course)
  const includeBridge = bridge && needsBridge(course, state, bridge)
  const skipStarter = course.language === 'en' && !needsEnglishStarter(state)
  const excludedObjectives = new Set<string>()
  return course.unit.lessons.filter((lesson) => {
    if (entry?.guidedEntry && lesson.id === entry.id || hasPositionedLessonProgress(state, lesson)) {
      return levelSchema.options.indexOf(lesson.objective.level) <= targetIndex
    }
    // B2 general lessons need the same placement evidence to enter the route
    // that isUnlocked requires. Keeping them eligible while locked strands the
    // planner on prerequisite_wait after all supported work is complete.
    if (course.language === 'en' && englishB2GeneralIds.has(lesson.id) && !hasAdvancedStart(position, 3)) {
      excludedObjectives.add(lesson.objective.id)
      return false
    }
    // The catalog orders prerequisites before their dependents.
    if ((lesson === bridge && !includeBridge) || (skipStarter && lesson.objective.level === 'A1') ||
      lesson.prerequisites.some((id) => excludedObjectives.has(id))) {
      excludedObjectives.add(lesson.objective.id)
      return false
    }
    return levelSchema.options.indexOf(lesson.objective.level) <= targetIndex
  })
}

export function rankEligibleLessons(lessons: Lesson[], prioritySkills: Skill[], goals: LearningGoal[], misses: (lesson: Lesson) => number,
  recentContext: (lesson: Lesson) => number = () => 0) {
  const priorityWeight = (lesson: Lesson) => {
    if (!prioritySkills.length) return 0
    const skills = new Set(lesson.concepts.flatMap(({ variants }) => variants.map(({ skill }) => skill)))
    if (lesson.vocabulary.length) skills.add('vocabulary')
    skills.add(lesson.production.skill)
    if (lesson.speaking) skills.add('speaking')
    if (lesson.pedagogy) for (const exercise of receptionExercises(lesson.pedagogy)) {
      if (exercise.skill !== 'listening' || lesson.teaching?.audioMode !== 'script-practice') skills.add(exercise.skill)
    }
    const rank = prioritySkills.findIndex((skill) => skills.has(skill))
    return rank === -1 ? prioritySkills.length : rank
  }
  const goalWeight = (lesson: Lesson) => lesson.goals.filter((goal) => goals.includes(goal)).length
  return [...lessons].sort((a, b) => misses(b) - misses(a) || recentContext(a) - recentContext(b) ||
    goalWeight(b) - goalWeight(a) || priorityWeight(a) - priorityWeight(b))
}

type RouteStudyPlan = Exclude<StudyPlan, { kind: 'vocabulary' }>

export function studyRouteAccess(state: LearningState, course: Course) {
  const position = workingPlacement(state)
  const entry = positionedEntry(state, course, position)
  const eligible = routeLessons(state, course, entry)
  const starter = eligible.find(({ id }) => id === 'en.identity')
  const starterPending = starter && !['ready', 'retained'].includes(masteryFor(state, starter).status)
  const bridge = bridgeLesson(course)
  const bridgePending = bridge && eligible.includes(bridge) &&
    !['ready', 'retained'].includes(masteryFor(state, bridge).status)
  const unlocked = eligible.filter((lesson) => isUnlocked(state, course, lesson, entry) &&
    (entry?.guidedEntry && lesson.id === entry.id || hasPositionedLessonProgress(state, lesson) || (starterPending ? lesson === starter :
      !bridgePending || lesson === bridge || (course.language === 'en' && lesson.objective.level === 'A1'))))
  return { eligible, unlocked, bridge, entry, position, entryBlocker: starterPending ? starter : bridgePending ? bridge : undefined }
}

type ExtraStudyOptions = { minutes: number; lessonId?: string; reviewOnly?: true; repairOnly?: true; newLessonOnly?: true
  access?: ReturnType<typeof studyRouteAccess> }

export function dailyPlan(state: LearningState, course: Course, now: string, timeZone: string, includeReviews = true,
  extra: boolean | ExtraStudyOptions = false): RouteStudyPlan {
  const today = new Date(now)
  const date = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' })
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(today)
  if (!extra && !state.profile.days.includes(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday))) {
    return { kind: 'rest', reason: 'Bugün çalışma takviminde dinlenme günü. İlerlemen sıradaki çalışma gününe taşınır.' }
  }
  const selection = typeof extra === 'object' ? extra : undefined
  const { day, targetUsed } = dailyStudyProgress(state, now, timeZone)
  const deferred = state.dayChoices?.day === day ? state.dayChoices.deferred ?? [] : []
  const deferListening = deferred.includes('listening')
  const available = selection?.minutes ?? (extra ? continuationMinutes : state.profile.minutes - targetUsed)
  const load = vocabularyLoad(state, course, now, timeZone, available, Boolean(extra))
  let deferredByTime = false
  const fits = (plan: RouteStudyPlan | undefined) => {
    if (plan && 'minutes' in plan && plan.minutes > available) {
      deferredByTime = true
      return
    }
    return plan
  }
  let deferredVocabulary = false
  const planPedagogy = (lesson: Lesson, ready: boolean) => {
    const plan = pedagogyPlan(state, course, lesson, now, ready, load, deferListening)
    if (!plan && load.availableNew === 0 && pedagogyPlan(state, course, lesson, now, ready, undefined, deferListening)?.phase === 'vocabulary') {
      deferredVocabulary = true
    }
    return plan
  }
  const access = selection?.access ?? studyRouteAccess(state, course)
  const { bridge } = access
  const selectedLesson = (lesson: Lesson) => !selection?.reviewOnly && (!selection?.lessonId || lesson.id === selection.lessonId)
  const eligible = selection ? access.eligible.filter(selectedLesson) : access.eligible
  const unlocked = selection ? access.unlocked.filter(selectedLesson) : access.unlocked
  let task: RouteStudyPlan | undefined
  const balanced = !selection?.lessonId && !selection?.reviewOnly &&
    (Boolean(selection?.repairOnly) || Boolean(access.position.track && course.language !== 'es'))
  const candidates: DailyCandidate[] = []
  function queue(plan: RouteStudyPlan, lesson: Lesson) {
    if (!('minutes' in plan) || plan.kind === 'review') return
    candidates.push({ plan, lesson })
  }
  const developingLessons = unlocked.filter((lesson) => masteryFor(state, lesson).status === 'developing')
  const pausedToday = (lesson: Lesson) => lesson.concepts.some(({ id }) => {
    const recent = conceptAttempts(state, id).filter(({ at, context }) =>
      (context === 'lesson' || context === 'transfer') && date.format(new Date(at)) === date.format(today)).slice(-3)
    return recent.length === 3 && recent.every(({ evidence }) => evidence.outcome === 'incorrect')
  })
  let assessmentGap: Lesson | undefined
  let guidedRetry: RouteStudyPlan | undefined
  for (const developing of selection?.newLessonOnly ? [] : developingLessons) {
    const vocabularyWasDeferred = deferredVocabulary
    const tasks = lessonTasks(state, developing)
    const onlyProduction = tasks.length === 1 && tasks[0].exercise.kind === 'open'
    if (developing.pedagogy) {
      task = planPedagogy(developing, false)
      if (task?.kind === 'pedagogy' && task.phase === 'transfer' && tasks.length &&
        !canAccelerate(state, course, developing) && (developing.teaching || !onlyProduction) &&
        !state.attempts.some(({ lessonId, context }) => lessonId === developing.id && context === 'transfer')) task = undefined
    }
    if (!task && tasks.length) {
      const repeated = !onlyProduction && tasks.every(({ exercise }) => state.attempts.some(({ context, lessonId, exerciseId }) =>
        context === 'lesson' && lessonId === developing.id && exerciseId === exercise.id))
      const activity = activityReason(tasks.map(({ exercise }) => exercise))
      const practice: RouteStudyPlan = { kind: 'practice', lessonId: developing.id, minutes: onlyProduction ? 3 : developing.minutes,
        reason: onlyProduction ? 'Rehberli pratiği tamamladın. Şimdi öğrendiğin yapıyla kendi mesajını yaz.'
          : repeated ? 'Bu yapı için öğrenme desteği gerekiyor. Açıklamayı incele ve rehberli örneği yeniden dene.'
            : activity ? `Önceki denemenden sonra yeni bağlamda çalış. ${activity}.`
            : `Önceki yanıtın için açıklamalı prova ve yeni soru. Çalışılacak konular ${tasks.map(({ label }) => label).join(', ')}.` }
      if (repeated) {
        if (!pausedToday(developing)) guidedRetry ??= fits(practice)
        continue
      }
      task = practice
    }
    if (task && !pausedToday(developing)) {
      task = fits(task)
      if (task && !balanced) break
      if (task) { queue(task, developing); task = undefined }
      continue
    }
    if (!task && !vocabularyWasDeferred && !deferredVocabulary) assessmentGap ??= developing
    task = undefined
  }
  if (!task) {
    const priorities = state.profile.prioritySkills ?? []
    const receptionPriority = (lesson: Lesson) => {
      if (!lesson.pedagogy) return priorities.length + 1
      const plan = pedagogyPlan(state, course, lesson, now, true, load, deferListening)
      const phase = plan?.phase
      return (phase === 'reading' || phase === 'listening') && priorities.includes(phase) ? priorities.indexOf(phase) : priorities.length + 1
    }
    const readyLessons = priorities.some((skill) => skill === 'reading' || skill === 'listening')
      ? [...unlocked].sort((a, b) => receptionPriority(a) - receptionPriority(b)) : unlocked
    for (const lesson of selection?.newLessonOnly ? [] : readyLessons) {
      const mastery = masteryFor(state, lesson).status
      if (mastery !== 'ready' && mastery !== 'retained') continue
      if (lesson.pedagogy && !wordsPrepared(state, lesson)) {
        task = planPedagogy(lesson, true)
      } else if (lesson.pedagogy && !state.attempts.some(({ exerciseId }) => exerciseId === lesson.production.id)) {
        task = { kind: 'practice', lessonId: lesson.id, minutes: 3, reason: 'Yeni bağlamı çözdün. Şimdi kendi cümleni kur ve örnek ölçütlerle karşılaştır.' }
      } else if (lesson.pedagogy) task = planPedagogy(lesson, true)
      if (!task && !deferred.includes('speaking') && lesson.speaking && !episodeForLesson(lesson.id) && !state.skippedSpeaking.includes(lesson.id) &&
        !state.speakingAssessments.some(({ report }) => report.lessonId === lesson.id)) {
        task = { kind: 'speaking', lessonId: lesson.id, minutes: 5,
          reason: `${state.speakingAssessments.length ? '' : 'Henüz konuşma raporun yok. '} ${speakingFocus(state, lesson).reason}`.trim() }
      }
      task = fits(task)
      if (task && !balanced) break
      if (task) { queue(task, lesson); task = undefined }
    }
  }
  if (!task && !selection?.repairOnly) {
    const misses = (lesson: Lesson) => access.position.gaps.filter(({ lesson: id }) => id === lesson.id).length + state.attempts.filter((attempt) =>
      (attempt.context === 'placement' || attempt.context === 'diagnostic') &&
      attempt.conceptId === lesson.objective.id && attempt.evidence.outcome === 'incorrect').length
    const entry = access.entry
    const completedLessons = [...new Set(state.activity.slice().reverse().filter(({ kind, minutes }) => kind === 'lesson' && minutes > 0).map(({ itemId }) => itemId))].slice(0, 4)
    const contexts = completedLessons.map((id) => course.unit.lessons.find((lesson) => lesson.id === id)?.speaking?.context)
    const repeatedContext = (lesson: Lesson) => contexts.filter((context) => context && context === lesson.speaking?.context).length >= 2 ? 1 : 0
    const choices = rankEligibleLessons(unlocked.filter((lesson) => masteryFor(state, lesson).status === 'not_assessed'),
      state.profile.prioritySkills ?? [], state.profile.goals, misses, repeatedContext)
    const hasCourseProgress = state.attempts.some(({ context }) => context === 'lesson' || context === 'transfer')
    const completedRescreen = state.placementTrack?.origin === 'existing' && Boolean(state.placementTrack.completedAt)
    const entryChoice = choices.find(({ id }) => id === entry?.id && (!hasCourseProgress || completedRescreen) &&
      !state.attempts.some(({ lessonId, context }) => lessonId === id && (context === 'lesson' || context === 'transfer')))
    if (!entryChoice && !selection?.lessonId && !selection?.reviewOnly && !selection?.newLessonOnly) {
      task = fits(positionedReading(state, course, now))
      if (balanced && task?.kind === 'pedagogy') {
        const { lessonId } = task
        const owner = course.unit.lessons.find(({ id }) => id === lessonId)
        if (owner) queue(task, owner)
        task = undefined
      }
    }
    for (const next of task ? [] : entryChoice ? [entryChoice, ...choices.filter((lesson) => lesson !== entryChoice)] : choices) {
      task = fits(canAccelerate(state, course, next) ? planPedagogy(next, false) :
        { kind: 'lesson', lessonId: next.id, minutes: next.minutes,
          reason: activityReason(lessonTasks(state, next).map(({ exercise }) => exercise)) ?? (next.id === entry?.id ? entry.reason : next === bridge ? 'Tarama, kısa bir temel çalışmanın sonraki görevleri kolaylaştırabileceğini gösterdi.' : misses(next) ? 'Başlangıç taramasında bu kazanım için çalışma fırsatı görüldü.'
            : next.prerequisites.length ? 'Ön koşullar tamamlandı ve sıradaki kazanım açıldı.' : 'Başlangıç ünitesinin ilk kazanımı.') })
      if (task && !balanced) break
      if (task) { queue(task, next); task = undefined }
    }
  }
  if (balanced) task = balancedDailyChoice(state, course, candidates.filter((candidate) =>
    !selection?.repairOnly || isReinforcement(state, candidate, now)),
    access.position, access.entry?.id, now, lessonTasks)?.plan
  if (!selection?.repairOnly) {
    if (!selection?.newLessonOnly && guidedRetry) task = guidedRetry
    else task ??= guidedRetry
  }
  const pausedLesson = developingLessons.find(pausedToday)
  if (!task && pausedLesson && !selection?.lessonId && !selection?.newLessonOnly) {
    return { kind: 'budget', limit: 'repair', reason: 'Bugün bu alıştırmada birkaç kez zorlandın. Kısa açıklamayı inceleyebilir veya sonraki çalışma gününde yeniden deneyebilirsin.' }
  }
  const cards = dueCards(state, now)
  // A five-minute assignment can consume the whole session. Under sustained pressure,
  // alternate with a review-focused study day so neither queue is starved.
  let reviewFocus = false
  if (!extra && state.profile.minutes === 5 && cards.length >= 10) {
    const todayKey = date.format(today)
    const previous = state.activity.filter(({ at, minutes }) => minutes > 0 && date.format(new Date(at)) !== todayKey)
    const lastActivity = previous.at(-1)
    if (lastActivity) {
      const lastDay = date.format(new Date(lastActivity.at))
      const overdue = state.reviews.filter((card) => reviewDueAt(card) <= now && date.format(new Date(reviewDueAt(card))) !== todayKey).length
      reviewFocus = overdue >= 10 && previous.some(({ at, kind }) => kind !== 'review' && date.format(new Date(at)) === lastDay)
    }
  }
  const reserved = !reviewFocus && task && 'minutes' in task && task.minutes <= available ? task.minutes : 0
  const continuationCosts: Partial<Record<StudyPlan['kind'] | PedagogyPhase, [number, number]>> = {
    lesson: [5, 8], practice: [3, 6], vocabulary: [3, 7], transfer: [2, 5], reading: [3, 6],
  }
  const phase = task?.kind === 'pedagogy' ? task.phase : task?.kind
  const costs = phase ? continuationCosts[phase] ?? [3, 3] : [0, 0]
  const followOn = state.profile.minutes >= 15 ? costs[state.profile.minutes >= 30 ? 1 : 0] : 0
  const reserve = reserved + (reserved && reserved + followOn <= available ? followOn : 0)
  const reviewedToday = state.activity.filter(({ kind, at, extraDay }) => kind === 'review' && !extraDay && date.format(new Date(at)) === date.format(today)).length
  const failures = state.reviews.filter((card) => reviewDueAt(card) <= now && card.lastResult === 'again').length
  // A recovery horizon limits today's queue while preserving every deferred due date.
  const reportCards = new Map<string, number>()
  for (const { report, importedAt } of state.speakingAssessments) {
    for (const id of speakingWordGaps(report)) {
      const lastReviewAt = state.reviews.find(({ cardId }) => cardId === id)?.lastAt
      if (!lastReviewAt || lastReviewAt < importedAt) reportCards.set(id, (reportCards.get(id) ?? 0) + 1)
    }
  }
  const recoveryQuota = Math.ceil((cards.length + reviewedToday) / 2) + failures
  const reviewRoom = Math.max(0, available - reserve)
  const reviewCap = selection?.reviewOnly ? Math.max(1, Math.floor(available / 2)) :
    task ? Math.floor(reviewRoom / 2) : extra ? 5 : available
  const reviewSlots = Math.min(reviewRoom, reviewCap, selection?.reviewOnly ? Math.max(1, Math.floor(available / 2)) : extra ? 5 :
    state.profile.minutes <= 5 || !task ? available : Math.max(reportCards.size, recoveryQuota - reviewedToday))
  const urgentRouteTask = task?.kind === 'pedagogy' && ['foundation', 'delayed'].includes(task.phase)
  if (includeReviews && cards.length && reviewSlots > 0 && !urgentRouteTask) {
    const failed = new Set(state.reviews.filter(({ lastResult }) => lastResult === 'again').map(({ cardId }) => cardId))
    const cardIds = cards.sort((a, b) => (reportCards.get(b) ?? 0) - (reportCards.get(a) ?? 0) || Number(failed.has(b)) - Number(failed.has(a))).slice(0, reviewSlots)
    const fromSpeaking = cardIds.find((id) => reportCards.has(id))
    if (fromSpeaking) {
      const term = vocabularyIndex(course).get(fromSpeaking)?.card.term
      return { kind: 'review', cardIds, minutes: cardIds.length,
        reason: `Konuşma raporunda “${term}” için kelime veya kalıp eksiği görüldü. İfadeyi hatırla ve kullanım örneğini incele.` }
    }
    const missed = cardIds.find((id) => {
      const previousReview = latestWordReview(state, id)
      if (previousReview) return previousReview.result === 'again'
      return conceptAttempts(state, id).some(({ context, evidence }) => context === 'vocabulary' &&
        evidence.observation === 'controlled_production' && evidence.outcome === 'incorrect')
    })
    const term = missed && vocabularyIndex(course).get(missed)?.card.term
    return { kind: 'review', cardIds, minutes: cardIds.length, reason: reviewFocus
      ? 'Gecikmiş kelime tekrarları birikti. Bugünkü kısa oturumda önce bunları çalış; sıradaki öğretim etkinliği planında kalır.'
      : term ? `“${term}” son denemede hatırlanmadı. İpucundan hareketle yeniden yazmayı dene.`
      : reserved > 0 && cardIds.length < cards.length
        ? 'Hatırlama zamanı gelen kelimelerin bir kısmını çalış. Kalan süre sıradaki çalışma için ayrıldı.'
        : 'Hatırlama zamanı gelen kelimeleri çalış.' }
  }
  if (!task && (deferredByTime || (cards.length && available <= 0))) {
    return { kind: 'budget', limit: 'time', reason: 'Sıradaki çalışma günlük hedefte kalan süreye sığmıyor.' }
  }
  if (task) return assessmentGap
    ? { ...task, reason: `Önceki kazanım için yeni değerlendirme örneği kalmadı. ${task.reason}` }
    : task
  if (deferredVocabulary) return { kind: 'budget', limit: available < vocabularyMinutes(1) ? 'time' : 'vocabulary',
    reason: 'Yeni kelimeler için bugünkü süre veya çalışma yükü sınırına ulaştın. Kalan kelimeler sırada.' }
  // Exhausted independent variants do not make the learner repeat the explanation
  // screen when a guided task can still be revisited safely.
  if (assessmentGap && !selection?.reviewOnly) {
    const retryTasks = lessonTasks(state, assessmentGap)
    if (retryTasks.length) return { kind: 'practice', lessonId: assessmentGap.id,
      minutes: retryTasks.every(({ exercise }) => exercise.kind === 'open') ? 3 : assessmentGap.minutes,
      reason: 'Bu kazanım için yeni bir soru kalmadı. Rehberli alıştırmayı yeniden deneyebilir veya başka çalışmaya geçebilirsin.' }
  }
  if (assessmentGap) return { kind: 'assessment_gap', lessonId: assessmentGap.id,
    reason: 'Bu kazanım için yeni bağımsız örnek kalmadı. Açıklamayı yeniden çalışabilir veya uygun diğer çalışmalara dönebilirsin.' }
  if (unlocked.some((lesson) => masteryFor(state, lesson).status === 'developing')) {
    return { kind: 'budget', limit: 'repair', reason: 'Bugünkü onarım çalışmasına ara ver. Başka bir örnekle sonraki çalışma gününde devam edebilirsin.' }
  }
  if (!eligible.length) {
    return { kind: 'out_of_scope', reason: `Bu dildeki başlangıç ünitesi ${course.level} düzeyinde. Hedefini Ayarlar’dan güncelleyebilirsin.` }
  }
  const locked = eligible.find((lesson) => {
    if (isUnlocked(state, course, lesson)) return false
    const { status } = masteryFor(state, lesson)
    return status !== 'retained' && (status !== 'ready' || Boolean(lesson.pedagogy))
  })
  if (locked) return { kind: 'prerequisite_wait', lessonId: locked.id,
    reason: 'Bu kazanımın açılması için önce gerekli temel çalışma tamamlanmalı.' }
  const awaitingRetention = unlocked.filter((lesson) => lesson.pedagogy && masteryFor(state, lesson).status === 'ready')
  const pendingReview = awaitingRetention.find((lesson) => hasPendingDelayedReview(state, lesson, now))
  if (pendingReview) return { kind: 'review_wait', lessonId: pendingReview.id,
    reason: 'Gecikmeli kontrolün zamanı geldiğinde günlük plana eklenecek.' }
  if (awaitingRetention.length) {
    const lesson = awaitingRetention[0]
    const retryTasks = lessonTasks(state, lesson)
    if (retryTasks.length) return { kind: 'practice', lessonId: lesson.id,
      minutes: retryTasks.every(({ exercise }) => exercise.kind === 'open') ? 3 : lesson.minutes,
      reason: 'Gecikmeli kontrol için yeni örnek kalmadı. Rehberli alıştırmaya devam edebilir veya başka çalışmaya geçebilirsin.' }
    return { kind: 'assessment_gap', lessonId: lesson.id,
    reason: 'Yeni gecikmeli kontrol örneği kalmadı. Açıklamayı yeniden çalışabilirsin.' }
  }
  const hasTargetLessons = eligible.some(({ objective }) => objective.level === state.profile.target)
  return { kind: 'complete', reason: 'Yayımlanan rotanın ilk turu bitti. Vadesi gelen kazanım kontrolleri ve kelime tekrarları plana eklenir.' +
    (hasTargetLessons ? ' Bu bantta yayımlanan kazanımlar seçilidir.' : ` ${state.profile.target} hedefi için bu dilde ders henüz yayımlanmadı.`) }
}
