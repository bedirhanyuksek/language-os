import { z } from 'zod'
import { listeningSources, type ListeningSource } from '../content/assessment/listening-practice'
import { episodeForSource } from '../content/assessment/spoken-episodes'
import type { Course, Exercise } from '../content/schema'
import { assess } from './assessment'
import { dateSchema, idSchema, type Answer } from './model'
import { isUnlocked } from './progress'
import { dayMs } from './review'
import type { LearningState } from './state'
import { studyContentRevision, type StudyDraft } from './study-session'
import { workingLevelIndex, workingPlacement } from './working-placement'

export const listeningMinutes = 4
const listeningAnswer = z.strictObject({ itemId: idSchema, answer: z.string().trim().min(1).max(2000),
  outcome: z.enum(['correct', 'incorrect']) })
export const listeningPracticeResultSchema = z.strictObject({
  id: z.uuid(), taskId: idSchema, sourceId: z.string().min(1), at: dateSchema, openedAt: dateSchema,
  plays: z.number().int().nonnegative(), transcript: z.boolean(), familiar: z.boolean(),
  stage: z.enum(['practice', 'fresh', 'delayed']), hints: z.array(idSchema).max(2),
  answers: z.array(listeningAnswer).length(2),
  decision: listeningAnswer.optional(),
}).refine((result) => result.transcript || result.plays > 0)

export type ListeningPracticeResult = z.infer<typeof listeningPracticeResultSchema>

export function independentListening(result: ListeningPracticeResult) {
  return result.plays > 0 && !result.familiar && !result.transcript && result.hints.length === 0 &&
    result.answers.every(({ outcome }) => outcome === 'correct')
}

export function listeningSourceSeen(state: LearningState, source: ListeningSource, draftId?: string) {
  return Boolean(state.listeningPractice?.some(({ sourceId }) => sourceId === source.sourceId) ||
    state.attempts.some(({ exerciseId, context }) => context === 'listening' && source.legacyExerciseIds.includes(exerciseId)) ||
    state.studyDrafts?.some(({ task, id, plays, supports }) => id !== draftId &&
      (task.kind === 'listening-practice' && (task.sourceId === source.id ||
        source.sourceId === '/audio/ru.order.mp3' && task.lessonId === 'ru.order') ||
        source.legacyExerciseIds.length > 0 && task.kind === 'pedagogy' && task.phase === 'listening' && task.lessonId === source.lessonId) &&
      (plays > 0 || supports.audioStarted || supports.audioUnavailable || supports.transcript || supports['opened:transcript'])))
}

export function listeningStage(state: LearningState, source: ListeningSource, openedAt: string, draftId?: string) {
  if (listeningSourceSeen(state, source, draftId)) return 'practice'
  const previous = state.listeningPractice?.filter(({ at }) => at <= openedAt).at(-1)
  if (!previous) return 'practice'
  return Date.parse(openedAt) - Date.parse(previous.at) >= dayMs ? 'delayed' : 'fresh'
}

export function canOpenListeningSource(state: LearningState, course: Course, source: ListeningSource, resumeRevision?: string) {
  const lesson = course.unit.lessons.find(({ id }) => id === source.lessonId)
  return Boolean(state.placementAt && source.language === state.profile.language && lesson &&
    (isUnlocked(state, course, lesson) || resumeRevision === studyContentRevision(source) &&
      episodeForSource(source.id)?.lessonId === lesson.id))
}

export function nextListeningSource(state: LearningState, course: Course, now: string, day: string, timeZone: string, minutes: number) {
  if (!state.placementAt || minutes < listeningMinutes ||
    state.dayChoices?.day === day && state.dayChoices.deferred?.includes('listening')) return
  const sources = listeningSources(course)
  if (!sources.length) return
  const band = workingPlacement(state).level
  if (course.language === 'en' && band !== 'B1' && band !== 'B2' && band !== 'C1' || course.language === 'ru' && band !== 'A1') return
  const history = state.listeningPractice ?? []
  const last = history.at(-1)
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  if (last && (last.at > now || formatter.format(new Date(last.at)) === day)) return
  const elapsed = last ? Date.parse(now) - Date.parse(last.at) : Infinity
  const active = state.studyDrafts?.slice().reverse().find(({ task, contentRevision }) => task.kind === 'listening-practice' &&
    sources.some((source) => task.sourceId === source.id && task.lessonId === source.lessonId &&
      contentRevision === studyContentRevision(source) && canOpenListeningSource(state, course, source, contentRevision)))
  if (active) return sources.find(({ id }) => active.task.kind === 'listening-practice' && active.task.sourceId === id)

  const independent = history.filter(independentListening)
  const weak = last && !independentListening(last)
  const lastSource = sources.find(({ id }) => id === last?.taskId)
  const independentBands = independent.map(({ sourceId }) => sources.find((source) => source.sourceId === sourceId)?.band)
  const preferred = course.language === 'ru' ? 'A1' : weak ? lastSource?.band === 'C1' ? 'B2' : 'B1' :
    band === 'C1' || independentBands.filter((level) => level === 'B2').length >= 2 ? 'C1' :
      band === 'B2' || independentBands.filter((level) => level === 'B1').length >= 2 ? 'B2' : 'B1'
  if (!weak && independent.length >= 2 && elapsed < 2 * dayMs) return
  const missing = last && lastSource?.items.filter(({ exercise }) => last.hints.includes(exercise.id) ||
    last.answers.some(({ itemId, outcome }) => itemId === exercise.id && outcome === 'incorrect')).map(({ focus }) => focus)
  const eligible = sources.filter((source) => !source.decision &&
    workingLevelIndex(source.band) <= workingLevelIndex(state.profile.target) && canOpenListeningSource(state, course, source))
  const unseen = eligible.filter((source) => !listeningSourceSeen(state, source))
  const available = unseen.length ? unseen : elapsed >= 7 * dayMs ? eligible.filter(({ sourceId }) => sourceId !== last?.sourceId) : []
  const preferredLevel = Math.min(workingLevelIndex(preferred), workingLevelIndex(state.profile.target))
  const recentPractice = new Set(state.activity.filter(({ minutes }) => minutes > 0).slice(-6).filter(({ kind }) => kind === 'lesson').map(({ itemId }) => itemId))
  return available.map((source, index) => ({ source, index, score: Number(workingLevelIndex(source.band) === preferredLevel) * 6 +
    3 * source.items.filter(({ focus }) => missing?.includes(focus)).length +
    Number(recentPractice.has(source.lessonId)) + Number(Boolean(source.recording)) })).sort((a, b) => b.score - a.score || a.index - b.index)[0]?.source
}

export function finishListeningPractice(state: LearningState, source: ListeningSource, draft: StudyDraft, answers: Record<string, Answer>, at: string): LearningState {
  if (!state.placementAt || state.placementAt > draft.openedAt || draft.openedAt > at || draft.task.kind !== 'listening-practice' || draft.task.sourceId !== source.id ||
    draft.task.lessonId !== source.lessonId || source.language !== state.profile.language || draft.contentRevision !== studyContentRevision(source) ||
    state.listeningPractice?.some(({ id }) => id === draft.id)) throw new Error('Dinleme çalışması değişti veya tamamlandı.')
  const transcript = Boolean(draft.supports.transcript || draft.supports['opened:transcript'])
  if (!draft.plays && !transcript) throw new Error('Önce kaydın tamamını dinle veya metinle çalışmayı seç.')
  const score = (exercise: Exercise) => {
    const answer = answers[exercise.id]
    if (typeof answer !== 'string' || !answer.trim() || (exercise.kind === 'single' && !exercise.options.includes(answer))) {
      throw new Error(source.decision ? 'Çalışmadaki bütün soruları yanıtla.' : 'İki dinleme sorusunu da yanıtla.')
    }
    return { itemId: exercise.id, answer: answer.trim(), outcome: assess(exercise, answer, source.language).outcome }
  }
  const result = listeningPracticeResultSchema.parse({
    id: draft.id, taskId: source.id, sourceId: source.sourceId, at, openedAt: draft.openedAt, plays: draft.plays,
    transcript, familiar: listeningSourceSeen(state, source, draft.id), stage: listeningStage(state, source, draft.openedAt, draft.id),
    hints: source.items.filter(({ exercise }) => draft.supports[`listeningHint:${exercise.id}`]).map(({ exercise }) => exercise.id),
    answers: source.items.map(({ exercise }) => score(exercise)),
    ...(source.decision && { decision: score(source.decision) }),
  })
  return { ...state, listeningPractice: [...(state.listeningPractice ?? []), result],
    activity: [...state.activity, { id: `${state.profile.id}.study.${state.activity.length + 1}`,
      kind: 'lesson', itemId: source.lessonId, at, minutes: listeningMinutes }] }
}

export function validListeningPractice(state: LearningState, course: Course) {
  const sources = listeningSources(course)
  const history = state.listeningPractice ?? []
  const seen = new Set<string>()
  return history.every((result, index) => {
    const source = sources.find(({ id }) => id === result.taskId)
    const previous = history.slice(0, index).filter(({ at }) => at <= result.openedAt).at(-1)
    if (!source || !state.placementAt || state.placementAt > result.openedAt || result.openedAt > result.at ||
      source.sourceId !== result.sourceId || (index > 0 && history[index - 1].at > result.at) ||
      seen.has(result.sourceId) && !result.familiar || (result.familiar && result.stage !== 'practice') ||
      (result.stage !== 'practice' && !previous) ||
      (result.stage === 'delayed' && (!previous || Date.parse(result.openedAt) - Date.parse(previous.at) < dayMs)) ||
      new Set(result.hints).size !== result.hints.length ||
      result.hints.some((id) => !source.items.some(({ exercise }) => exercise.id === id))) return false
    seen.add(result.sourceId)
    const matches = (exercise: Exercise, answer: ListeningPracticeResult['answers'][number]) =>
      answer.itemId === exercise.id && (exercise.kind !== 'single' || exercise.options.includes(answer.answer)) &&
      assess(exercise, answer.answer, source.language).outcome === answer.outcome
    return source.items.every(({ exercise }, slot) => matches(exercise, result.answers[slot])) &&
      (source.decision ? Boolean(result.decision && matches(source.decision, result.decision)) : !result.decision)

  })
}


export const listeningStageLabel = { practice: 'Dinleme çalışması', fresh: 'Yeni kayıtla kontrol', delayed: 'Gecikmeli dinleme kontrolü' }

export function listeningResultLabel(result: ListeningPracticeResult) {
  if (result.transcript) return 'Metin desteğiyle'
  if (result.hints.length) return 'İpucu desteğiyle'
  if (result.familiar) return 'Tanıdık kayıt'
  return independentListening(result) ? 'Yardımsız anlama' : 'Yardımsız deneme'
}
