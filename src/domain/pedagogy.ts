import { activityReason, freshExercise } from './context-activities'
import { reviewDueAt } from './review'
import type { Course, Exercise, Lesson } from '../content/schema'
import { pendingSpeakingCorrections } from './speaking'
import { assess, independentCorrect, usedAnswerSupport, type AssessmentRules } from './assessment'
import { wordsPrepared, wordPreparation } from './instruction'
import type { ExerciseAttempt, PedagogyPhase, StudyPlan } from './model'
import { phaseMinutes } from './study-session'
import type { LearningState } from './state'
import { vocabularyIndex } from '../content/vocabulary'
import { focusedWordActivities, vocabularyMinutes, type VocabularyLoad } from './vocabulary-load'

export type ExerciseTask = { exercise: Exercise; conceptId: string; label: string }

export function canAccelerate(state: LearningState, course: Course, lesson: Lesson) {
  return Boolean(lesson.pedagogy && lesson.concepts.every(({ id }) => {
    const diagnosticIds = course.placement.filter((item) => item.diagnosticConceptId === id).map(({ exercise }) => exercise.id)
    const samples = state.attempts.filter((item) => item.context === 'placement' && item.contentVersion === 2 &&
      diagnosticIds.includes(item.exerciseId))
    return samples.length === diagnosticIds.length && samples.every(({ evidence }) => evidence.outcome === 'correct') &&
      samples.some(({ evidence }) => evidence.observation === 'recognition') &&
      samples.some(({ evidence }) => evidence.observation === 'controlled_production')
  }))
}

export function receptionTask(state: LearningState, lesson: Lesson, phase: 'reading' | 'listening') {
  const p = lesson.pedagogy
  if (!p) return
  const attempts = state.attempts.filter((item) => item.lessonId === lesson.id && item.context === phase)
  if (phase === 'listening' && state.skippedListening.includes(lesson.id)) return
  const initial = phase === 'reading' ? p.reading : p.listening
  const listeningAudio = p.listening.audio
  if (phase === 'listening' && !attempts.length && listeningAudio.kind === 'recording' &&
    state.listeningPractice?.some(({ sourceId }) => sourceId === listeningAudio.src) &&
    !state.studyDrafts?.some(({ task }) => task.kind === 'pedagogy' && task.phase === 'listening' && task.lessonId === lesson.id)) return
  if (!attempts.length) return { material: initial, previous: [] as ExerciseAttempt[], coaching: [] as string[] }
  const retry = p.receptionRetry?.[phase]
  if (!retry) return
  const ids = phase === 'reading' ? [p.reading.question.id] : [p.listening.main.id, p.listening.detail.id]
  const previous = attempts.filter(({ exerciseId, evidence }) => ids.includes(exerciseId) && evidence.outcome === 'incorrect')
  if (!previous.length) return
  if (attempts.some(({ exerciseId }) => !ids.includes(exerciseId))) return
  const coaching = 'coaching' in retry ? [retry.coaching] : previous.map(({ exerciseId }) =>
    exerciseId === p.listening.main.id ? retry.mainCoaching : retry.detailCoaching)
  return { material: retry, previous, coaching }
}

function delayedTasks(state: LearningState, lesson: Lesson, matchesDueTime: (dueAt: number) => boolean): ExerciseTask[] {
  const pedagogy = lesson.pedagogy
  if (!pedagogy) return []
  return pedagogy.checks.flatMap(({ conceptId, delayed }) => {
    const related = state.attempts.filter((item) => item.lessonId === lesson.id && item.conceptId === conceptId)
    const transfer = related.filter((attempt) => attempt.context === 'transfer' && independentCorrect(attempt)).at(-1)
    if (!transfer) return []
    const anchor = related.slice(related.indexOf(transfer) + 1).filter(({ context }) => context === 'delayed').at(-1) ?? transfer
    if ((anchor.context === 'delayed' && independentCorrect(anchor)) ||
      !matchesDueTime(Date.parse(anchor.at) + pedagogy.reviewAfterHours * 3_600_000)) return []
    const exercise = freshExercise(delayed, related.filter(({ context }) => context === 'delayed'))
    const concept = lesson.concepts.find(({ id }) => id === conceptId)!
    return exercise ? [{ exercise, conceptId, label: concept.label }] : []
  })
}

export function hasPendingDelayedReview(state: LearningState, lesson: Lesson, now: string) {
  const time = Date.parse(now)
  return delayedTasks(state, lesson, (dueAt) => dueAt > time).length > 0
}

export function phaseTasks(state: LearningState, lesson: Lesson, phase: PedagogyPhase, now: string,
  vocabularyCardIds?: readonly string[], focusedVocabulary = false, adaptiveVocabularyCourse?: Course): ExerciseTask[] {
  const p = lesson.pedagogy
  if (!p) return []
  if (phase === 'delayed') {
    const time = Date.parse(now)
    return delayedTasks(state, lesson, (dueAt) => dueAt <= time)
  }
  const task = (exercise: Exercise, conceptId: string, label: string) => ({ exercise, conceptId, label })
  const objective = lesson.objective.id
  const previous = state.attempts.filter((item) => item.lessonId === lesson.id && item.context === phase)
  const pending = (exercise: Exercise, conceptId: string, label: string) =>
    previous.some(({ exerciseId }) => exerciseId === exercise.id) ? [] : [task(exercise, conceptId, label)]
  if (phase === 'reading' || phase === 'listening') {
    const reception = receptionTask(state, lesson, phase)
    if (!reception) return []
    const { material, previous } = reception
    if ('question' in material) return [task(material.question, objective, 'Metni yorumla')]
    return [
      ...(!previous.length || previous.some(({ exerciseId }) => exerciseId === p.listening.main.id)
        ? [task(material.main, objective, 'Ana fikir')] : []),
      ...(!previous.length || previous.some(({ exerciseId }) => exerciseId === p.listening.detail.id)
        ? [task(material.detail, objective, 'Ayrıntı')] : []),
    ]
  }
  if (phase === 'revision') return p.revision ? pending(p.revision, objective, 'Yazını yeniden düzenle') : []
  if (phase === 'vocabulary') {
    const prepared = new Set(wordPreparation(state, lesson).filter(({ prepared }) => prepared).map(({ card }) => card.id))
    const pendingCards = p.vocabulary.filter(({ cardId }) => !prepared.has(cardId))
    let selected
    if (vocabularyCardIds) {
      const ids = new Set(vocabularyCardIds)
      selected = pendingCards.filter(({ cardId }) => ids.has(cardId))
      if (ids.size !== vocabularyCardIds.length || selected.length !== ids.size) return []
    } else {
      // Existing drafts and direct callers retain their original batching.
      const supplemental = new Set(lesson.vocabulary.filter((card) => card.supplemental).map(({ id }) => id))
      const core = pendingCards.filter(({ cardId }) => !supplemental.has(cardId))
      const unfinished = state.reviews.filter(({ lastResult }) => lastResult !== 'remembered').length
      const lastActivity = state.activity.at(-1)?.at ?? state.placementAt
      const due = lastActivity ? state.reviews.filter((card) => reviewDueAt(card) <= lastActivity).length : 0
      selected = (core.length ? core : pendingCards).slice(0, Math.max(unfinished, due) >= state.profile.minutes ? 1 : 3)
    }
    return selected.flatMap(({ cardId, recognize, recall, use }, index) => {
      const label = lesson.vocabulary.find(({ id }) => id === cardId)!.term
      const recognition = task(recognize, cardId, focusedVocabulary ? 'Anlamı bağlamdan çıkar' : label)
      const retrieval = task(recall, cardId, 'Aktif hatırlama')
      const production = task(use, cardId, 'Cümle içinde kullanım')
      if (!focusedVocabulary) return [recognition, retrieval, production]
      const baseline = index % 2 === 0 ? ['recognize', 'recall'] as const : ['recall'] as const
      const kinds = adaptiveVocabularyCourse ? focusedWordActivities(state, adaptiveVocabularyCourse, cardId, now, [...baseline]) : baseline
      const choices = { recognize: recognition, recall: retrieval, use: production }
      return kinds.map((kind) => choices[kind])
    })
  }

  const speakingCorrections = phase === 'transfer' ? pendingSpeakingCorrections(state, lesson) : []
  const priority = [...new Set(speakingCorrections.map(({ conceptId }) => conceptId))]
  const orderedChecks = [
    ...priority.flatMap((id) => p.checks.filter(({ conceptId }) => conceptId === id)),
    ...p.checks.filter(({ conceptId }) => !priority.includes(conceptId)),
  ]
  return orderedChecks.flatMap((check) => {
    const concept = lesson.concepts.find(({ id }) => id === check.conceptId)!
    const history = previous.filter(({ conceptId }) => conceptId === concept.id)
    const last = history.at(-1)
    const related = state.attempts.filter((item) => item.lessonId === lesson.id && item.conceptId === concept.id)
    if (phase === 'foundation') {
      const foundation = check.foundation
      if (!foundation || last) return []
      const triggered = related.some(({ context, answer, evidence }) =>
        (context === 'transfer' || context === 'lesson') && evidence.outcome === 'incorrect' &&
        typeof answer === 'string' && foundation.errorAnswers.some((key) =>
          key.toLowerCase() === answer.toLowerCase().trim().replace(/[.!?]+$/, '')))
      return triggered ? [task(foundation.exercise, concept.id, 'Ön koşulu yeniden çalış')] : []
    }
    const latest = related.filter(({ context }) => context === 'transfer' || context === 'lesson').at(-1)
    const needsSpeakingCheck = priority.includes(concept.id)
    if (latest === last && independentCorrect(last) && !needsSpeakingCheck) return []
    const guided = related.filter(({ context }) => context === 'lesson')
    if (lesson.teaching && guided.length && !guided.some(({ evidence }) => evidence.outcome === 'correct')) return []
    const fresh = freshExercise(check.transfer, history)
    return fresh ? [task(fresh, concept.id, concept.label)] : []
  })
}

export function pedagogyPlan(state: LearningState, course: Course, lesson: Lesson, now: string, ready: boolean,
  load?: VocabularyLoad, deferListening = false): Extract<StudyPlan, { kind: 'pedagogy' }> | undefined {
  const phase = (phase: PedagogyPhase, reason: string) => ({ kind: 'pedagogy' as const, phase, lessonId: lesson.id, reason,
    minutes: phaseMinutes[phase] })
  const vocabulary = (reason: string, includeSupplemental: boolean) => {
    if (!load) return phase('vocabulary', reason)
    const index = vocabularyIndex(course)
    const candidates = wordPreparation(state, lesson)
      .filter(({ prepared, card }) => !prepared && (includeSupplemental || !card.supplemental))
    const selected: string[] = []
    const newSenses = new Set<string>()
    // Route lesson vocabulary stays in short teaching batches. The larger
    // adaptive batch is reserved for independent pool practice.
    const limit = Math.min(3, load.batchSize)
    for (const { card } of candidates) {
      if (selected.length >= limit) break
      const senseId = index.get(card.id)?.senseId ?? card.id
      const isNew = !load.seen.has(senseId) && !newSenses.has(senseId)
      if (isNew && newSenses.size >= load.availableNew) continue
      if (isNew) newSenses.add(senseId)
      selected.push(card.id)
    }
    return selected.length ? { ...phase('vocabulary', reason), minutes: vocabularyMinutes(selected.length), vocabularyCardIds: selected } : undefined
  }
  const foundation = phaseTasks(state, lesson, 'foundation', now)[0]
  if (foundation) {
    const id = lesson.pedagogy?.checks.find(({ conceptId }) => conceptId === foundation.conceptId)?.foundation?.conceptId
    const prior = course.unit.lessons.find((item) => item.concepts.some((concept) => concept.id === id))
    return phase('foundation', `Yanıtın önceki kazanımda bir eksik gösterdi. Önce “${prior?.title}” konusuna dön.`)
  }
  const hasGuided = lesson.concepts.every(({ id }) => state.attempts.some(({ lessonId, conceptId, context, evidence }) =>
    lessonId === lesson.id && conceptId === id && ['lesson', 'transfer'].includes(context) && evidence.outcome === 'correct'))
  if ((hasGuided || canAccelerate(state, course, lesson)) && !wordsPrepared(state, lesson)) {
    return vocabulary('Kendi mesajından önce gerekli ifadeleri bağlamda gör ve hatırlamayı dene.', false)
  }
  const triedTransfer = state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && context === 'transfer')
  const guidedReady = !lesson.teaching || triedTransfer || canAccelerate(state, course, lesson) ||
    lesson.concepts.every(({ id }) => state.attempts.some(({ lessonId, conceptId, context, evidence }) =>
      lessonId === lesson.id && conceptId === id && context === 'lesson' &&
      evidence.observation === 'controlled_production' && evidence.outcome === 'correct'))
  const transfer = guidedReady ? phaseTasks(state, lesson, 'transfer', now) : []
  if (transfer.length) {
    const relevant = new Set(transfer.map(({ conceptId }) => conceptId))
    const previous = state.attempts.filter(({ lessonId, conceptId, context }) => lessonId === lesson.id &&
      relevant.has(conceptId) && (context === 'lesson' || context === 'transfer')).at(-1)
    const reportError = pendingSpeakingCorrections(state, lesson).find(({ conceptId }) => relevant.has(conceptId))
    if (reportError) return phase('transfer', `Konuşma raporunda şu gözlem var: ${reportError.description} Aynı yapıyı yeni bağlamda dene.`)
    const activity = activityReason(transfer.map(({ exercise }) => exercise))
    if (activity && previous && usedAnswerSupport(previous)) {
      return { ...phase('transfer', `Önceki denemede destek kullandın. Yeni bağlamı bu kez yardımsız dene. ${activity}.`),
        evidenceId: previous.id }
    }
    if (previous?.evidence.outcome === 'incorrect') {
      return { ...phase('transfer', `Önceki yanıtın “${String(previous.answer)}”. Bu yapıyı başka bir durumda dene.${activity ? ` ${activity}.` : ''}`),
        evidenceId: previous.id }
    }
    return phase('transfer', canAccelerate(state, course, lesson) &&
      !state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && (context === 'lesson' || context === 'transfer'))
      ? 'Başlangıçta hem tanıma hem üretim kanıtın var. Doğrudan yeni bağlamda dene.'
      : activity ? `Kazanımı bağımsız bir bağlamda kullan. ${activity}.` : 'Kazanımı yeni bir bağlamda, seçenek yardımı olmadan kullan.')
  }
  if (!ready) return
  const delayedActivity = activityReason(phaseTasks(state, lesson, 'delayed', now).map(({ exercise }) => exercise))
  if (delayedActivity) return phase('delayed', `Yardımsız aktarımın üzerinden en az 24 saat geçti. ${delayedActivity}.`)
  const phases = [
    ['reading', 'Yapıyı kısa bir metinde anlamlandır.'],
    ['listening', 'Ana fikri ve bir ayrıntıyı metni görmeden yakala.'],
    ['vocabulary', 'Kelimeleri bağlam içinde öğren, sonra hatırla ve bir cümlede kullan.'],
    ...(state.attempts.some(({ exerciseId }) => exerciseId === lesson.production.id)
      ? [['revision', 'İlk yazını rubrikle gözden geçir ve yeni sürümünü kaydet.'] as const] : []),
    ['delayed', 'Önceki üretimin üzerinden en az bir gün geçti. Farklı bir bağlamda hatırla.'],
  ] as const
  const listeningSample = state.attempts.filter(({ context, evidence }) =>
    context === 'diagnostic' && evidence.skill === 'listening').at(-1)
  const readingTried = state.attempts.some(({ lessonId, context }) => lessonId === lesson.id && context === 'reading')
  const prioritizeListening = !readingTried && listeningSample?.evidence.outcome === 'incorrect'
  const ordered = prioritizeListening ? [phases[1], phases[0], ...phases.slice(2)] : phases
  for (const [key, reason] of ordered) {
    if (key === 'listening' && deferListening && lesson.teaching?.audioMode !== 'script-practice') continue
    if (!phaseTasks(state, lesson, key, now).length) continue
    if (key === 'vocabulary') {
      const task = vocabulary(reason, true)
      if (task) return task
      continue
    }
    const previous = key === 'reading' || key === 'listening' ? receptionTask(state, lesson, key)?.previous[0] : undefined
    return previous ? { ...phase(key, `Önceki yanıtın “${String(previous.answer)}”. İlgili ipucunu incele ve başka bir kaynakla dene.`),
      evidenceId: previous.id } : key === 'listening' && prioritizeListening
      ? { ...phase(key, 'Başlangıç dinleme örneğinde ayrıntıyı kaçırdın. Önce ana fikri, sonra ayrıntıyı dinle.'), evidenceId: listeningSample.id }
      : phase(key, reason)
  }
}

export function gradeVocabularyRecall(exercise: Exercise, answer: string, language: Course['language'], rules: AssessmentRules = 'current') {
  return assess(exercise, answer, language, rules).outcome === 'correct' ? 'remembered' : 'again'
}
