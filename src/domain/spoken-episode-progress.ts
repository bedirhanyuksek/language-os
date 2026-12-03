import { listeningSources, type ListeningSource } from '../content/assessment/listening-practice'
import { episodeForLesson, episodeForSource, episodeForVoice } from '../content/assessment/spoken-episodes'
import { speakingTask } from '../content/assessment/speaking-practice'
import type { Course } from '../content/schema'
import type { ListeningPracticeResult } from './listening-practice'
import type { StudyPlan } from './model'
import { dayMs } from './review'
import type { SpeakingSession } from './speaking'
import type { LearningState } from './state'
import { workingLevelIndex, workingPlacement } from './working-placement'

type VoicePlan = Extract<StudyPlan, { kind: 'speaking' }>

export function episodeListeningSource(state: LearningState, course: Course, route: StudyPlan, now: string, canOpen: (source: ListeningSource) => boolean) {
  const recent = new Set(state.activity.filter(({ kind, at, minutes }) => kind === 'lesson' && minutes > 0 && at <= now).slice(-4).map(({ itemId }) => itemId))
  const band = Math.min(workingLevelIndex(workingPlacement(state).level), workingLevelIndex(state.profile.target))
  const relevant = new Set(course.unit.lessons.filter((lesson) =>
    (recent.has(lesson.id) || ('lessonId' in route && route.lessonId === lesson.id && 'minutes' in route)) &&
    episodeForLesson(lesson.id)).map(({ id }) => id))
  return listeningSources(course).find((source) => source.decision && workingLevelIndex(source.band) === band &&
    relevant.has(source.lessonId) && canOpen(source) &&
    !state.listeningPractice?.some(({ taskId }) => taskId === source.id))
}

function episodeSessions(state: LearningState, taskId: string, listeningResultId: string) {
  return state.speakingSessions.filter((session) => session.taskId === taskId && session.listeningResultId === listeningResultId)
}

function reportDate(state: LearningState, taskId: string, listeningResultId: string) {
  const sessions = episodeSessions(state, taskId, listeningResultId)
  return state.speakingAssessments.find(({ report }) => sessions.some(({ id }) => id === report.sessionId))?.importedAt
}

export function episodeVoicePlan(state: LearningState, result: ListeningPracticeResult, now: string): VoicePlan | undefined {
  const episode = episodeForSource(result.taskId)
  if (!episode || !result.decision || result.at > now) return
  const assessedAt = reportDate(state, episode.voiceId, result.id)
  if (assessedAt && Date.parse(now) - Date.parse(assessedAt) < dayMs) return
  const id = assessedAt ? episode.checkId : episode.voiceId
  if (reportDate(state, id, result.id)) return
  const task = speakingTask(id)
  if (!task || episodeSessions(state, id, result.id).some(({ reportedAt }) => reportedAt)) return
  return { kind: 'speaking', lessonId: episode.lessonId, taskId: id, minutes: task.minutes, listeningResultId: result.id,
    reason: assessedAt ? 'Konuşma raporunun ardından aynı beceriyi farklı bir durumda yeniden dene.'
      : result.answers.some(({ outcome }) => outcome === 'incorrect') || result.decision.outcome === 'incorrect'
        ? 'Yeniden dinlediğin ayrıntıyı konuşmada bir teyit sorusuyla kontrol et.'
        : 'Duyduğun bilgiyi konuşmada kullan ve yeni bir koşula cevap ver.' }
}

export function validSpeakingLink(state: LearningState, session: SpeakingSession) {
  const episode = episodeForVoice(session.taskId)
  if (!episode) return !session.listeningResultId
  const result = state.listeningPractice?.find(({ id }) => id === session.listeningResultId)
  if (!result || !result.decision || result.taskId !== episode.sourceId || result.at > session.createdAt) return false
  if (session.taskId === episode.voiceId) return true
  const assessedAt = reportDate(state, episode.voiceId, result.id)
  return Boolean(assessedAt && Date.parse(session.createdAt) - Date.parse(assessedAt) >= dayMs)
}
