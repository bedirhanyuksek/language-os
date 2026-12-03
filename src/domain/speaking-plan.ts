import { episodeForVoice } from '../content/assessment/spoken-episodes'
import { speakingTasks, type SpeakingContext } from '../content/assessment/speaking-practice'
import type { Course } from '../content/schema'
import type { StudyPlan } from './model'
import { dayMs } from './review'
import { pendingSpeakingCorrections, speakingSuccesses } from './speaking'
import type { LearningState } from './state'
import { workingLevelIndex, workingPlacement } from './working-placement'

type VoicePlan = Extract<StudyPlan, { kind: 'speaking' }>

const relatedSocialVoice = new Map([
  ['en.weekend-compromise', 'en.negotiate.voice.library.v1'],
  ['en.club-debate', 'en.negotiate.voice.library.v1'],
])

export function speakingOptions(state: LearningState, course: Course, minutes: number, context?: SpeakingContext) {
  if (!state.placementAt) return []
  const band = Math.min(workingLevelIndex(workingPlacement(state).level), workingLevelIndex(state.profile.target))
  const taskBand = course.language === 'en' ? Math.min(band, workingLevelIndex('B2')) : band
  const preferred = context ?? (state.profile.goals.includes('professional') && !state.profile.goals.includes('general') ? 'professional' : 'social')
  const completed = new Map(state.speakingAssessments.map((assessment) => [assessment.report.sessionId, assessment]))
  const sessions = state.speakingSessions.filter(({ taskId }) => taskId)
  const prior = sessions.at(-1)?.taskId
  const recentLesson = state.activity.filter(({ itemId, kind, minutes }) => kind === 'lesson' && minutes > 0 && relatedSocialVoice.has(itemId)).at(-1)
  const relatedTask = preferred === 'social' && recentLesson && relatedSocialVoice.get(recentLesson.itemId)
  return speakingTasks(course).filter(({ lesson, entry }) => workingLevelIndex(lesson.objective.level) === taskBand &&
    !episodeForVoice(entry.id) && entry.minutes <= minutes && (!context || entry.context === context)).map(({ entry, lesson }) => {
    const missed = pendingSpeakingCorrections(state, lesson, false)[0]
    const lastForTask = sessions.filter(({ taskId }) => taskId === entry.id).at(-1)
    const active = lastForTask && !lastForTask.reportedAt && !completed.has(lastForTask.id)
    const ownReport = lastForTask && completed.get(lastForTask.id)?.report
    const ownSuccess = ownReport && speakingSuccesses(ownReport).length > 0
    const reason = active ? 'Hazırlanan konuşma oturumu devam edebilir.' : missed ?
      `Önceki konuşmada zorlandığın yapıyı farklı bir durumla yokla. ${missed.description}` :
      ownSuccess ? 'Daha önceki bağımsız örneğini yeni ayrıntılarla yeniden kullan.' : entry.independent
    const plan: VoicePlan = { kind: 'speaking', taskId: entry.id, lessonId: entry.lessonId, minutes: entry.minutes, reason }
    const rank = (active ? 20 : 0) + (missed ? 15 : 0) + (entry.context === preferred ? 3 : 0) +
      (entry.id === relatedTask && !lastForTask ? 2 : 0) -
      (lastForTask && !active ? 7 : 0) - (ownSuccess ? 3 : 0) - (entry.id === prior && !active ? 5 : 0)
    return { entry, lesson, plan, rank }
  }).sort((a, b) => b.rank - a.rank)
}

export function dailySpeakingPlan(state: LearningState, course: Course, now: string, day: string, timeZone: string,
  remaining: number): VoicePlan | undefined {
  if (state.dayChoices?.day === day && state.dayChoices.deferred?.includes('speaking')) return
  const reports = state.speakingAssessments
  const dates = [
    ...state.speakingSessions.flatMap(({ reportedAt }) => reportedAt ? [reportedAt] : []),
    ...reports.map(({ report, importedAt }) =>
      state.speakingSessions.find(({ id }) => id === report.sessionId)?.reportedAt ?? importedAt),
  ].filter((at) => at <= now).sort()
  const last = dates.at(-1)
  const local = (at: string) => new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at))
  if (last && local(last) === day) return
  const priority = state.profile.prioritySkills?.includes('speaking') ?? false
  const previous = reports.filter(({ importedAt }) => importedAt <= now).at(-1)
  const needsEvidence = !previous || speakingSuccesses(previous.report).length === 0
  const interval = priority && needsEvidence ? 1 : priority ? 2 : 3
  if (last && Date.parse(now) - Date.parse(last) < interval * dayMs) return
  return speakingOptions(state, course, remaining)[0]?.plan
}
