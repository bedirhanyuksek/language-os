import { activityReason } from './context-activities'
import type { Course, Lesson } from '../content/schema'
import { activityLabel } from './daily-program'
import { wordsPrepared } from './instruction'
import { levelSchema, type Skill, type StudyPlan } from './model'
import { phaseTasks } from './pedagogy'
import { dailyPlan, lessonTasks, masteryFor, poolVocabularyPlan, positionedReading, studyRouteAccess } from './progress'
import type { LearningState } from './state'
import { phaseMinutes } from './study-session'
import { vocabularyIndex } from '../content/vocabulary'

export const centerBudgets = [5, 10, 15, 30] as const
export type CenterBudget = typeof centerBudgets[number]

type Action = Extract<StudyPlan, { minutes: number }>
type Option = { id: string; title: string; plan: Action; skills: Skill[]; reason: string; reasonSkill?: Skill }
type Topic = { id: string; title: string; description: string; level: Lesson['objective']['level'];
  group: string; options: Option[]; unavailable?: string }

function groupFor(lesson: Lesson) {
  switch (lesson.speaking?.context) {
    case 'daily_conversation': return 'Günlük iletişim'
    case 'job_interviews': case 'workplace': case 'technical': return 'İş ve mesleki iletişim'
    case 'presentations': case 'discussion': return 'Sunum ve tartışma'
    case 'listening_interaction': return 'Dinleme ve etkileşim'
    case 'professional_writing': return 'Yazılı iletişim'
    default: return lesson.goals.includes('professional') ? 'İş ve mesleki iletişim' : 'Diğer müfredat konuları'
  }
}

function optionSkills(state: LearningState, lesson: Lesson | undefined, plan: Action, now: string): Skill[] {
  if (plan.kind === 'review' || plan.kind === 'vocabulary') return ['vocabulary']
  if (plan.kind === 'speaking') return ['speaking']
  if (!lesson) return []
  if (plan.kind === 'pedagogy' && plan.phase === 'listening' && lesson.teaching?.audioMode === 'script-practice') return []
  const tasks = plan.kind === 'pedagogy' ? phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds) : lessonTasks(state, lesson)
  return [...new Set(tasks.map(({ exercise }) => exercise.skill))]
}

export function buildStudyCenter(state: LearningState, course: Course, now: string, timeZone: string, minutes: CenterBudget) {
  const access = studyRouteAccess(state, course)
  const byObjective = new Map(course.unit.lessons.map((lesson) => [lesson.objective.id, lesson]))
  const allowedIds = new Set(access.eligible.map(({ id }) => id))
  const openIds = new Set(access.unlocked.map(({ id }) => id))
  const level = levelSchema.options
  const targetIndex = level.indexOf(state.profile.target)
  const priorities = state.profile.prioritySkills ?? []
  const estimatedLevel = access.position.track ? access.position.level :
    course.unit.lessons.find(({ id }) => id === access.entry?.id)?.objective.level ??
      (!state.profile.selfEstimateUnknown ? state.profile.estimate : undefined)
  const reading = positionedReading(state, course, now)
  const recentAnswers = new Map<string, LearningState['attempts'][number]>()
  for (const attempt of state.attempts) {
    if (attempt.at <= now && attempt.lessonId && ['correct', 'incorrect'].includes(attempt.evidence.outcome)) {
      recentAnswers.set(JSON.stringify([attempt.lessonId, attempt.conceptId, attempt.evidence.skill]), attempt)
    }
  }
  const errors = new Map<string, Set<Skill>>()
  for (const { lessonId, evidence } of recentAnswers.values()) if (lessonId && evidence.outcome === 'incorrect') {
    const skills = errors.get(lessonId) ?? new Set<Skill>()
    skills.add(evidence.skill)
    errors.set(lessonId, skills)
  }
  for (const { lesson, skill } of access.position.gaps) {
    const skills = errors.get(lesson) ?? new Set<Skill>()
    skills.add(skill)
    errors.set(lesson, skills)
  }

  const ranks = new Map<string, number>()
  function option(plan: Action, lesson?: Lesson): Option {
    const phase = plan.kind === 'pedagogy' ? plan.phase : plan.kind
    const id = lesson ? `${lesson.id}:${phase}` : plan.kind
    const mastery = lesson && masteryFor(state, lesson).status
    const skills = optionSkills(state, lesson, plan, now)
    const supportingError = lesson && skills.find((skill) => errors.get(lesson.id)?.has(skill))
    const priority = skills.find((skill) => priorities.includes(skill))
    const title = lesson?.title ?? (plan.kind === 'review' ? 'Vadesi gelen kelimeler' : 'Bağımsız kelime çalışması')
    const score = (plan.kind === 'review' ? 100 : 0) + (supportingError ? 45 : 0) + (priority ? 20 : 0) +
      (mastery === 'developing' ? 12 : mastery === 'ready' ? 8 : 0) +
      (lesson && estimatedLevel ? 7 - Math.abs(level.indexOf(lesson.objective.level) - level.indexOf(estimatedLevel)) : 6)
    ranks.set(id, score)
    const activity = lesson && activityReason((plan.kind === 'pedagogy'
      ? phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds) : lessonTasks(state, lesson)).map(({ exercise }) => exercise))
    const reason = plan.kind === 'review' ? 'Tekrar zamanı gelen kartları çalış.' :
      supportingError ? `Bu konudaki son yanıtlardan biri bu beceride destek gerektiğini gösterdi.${activity ? ` ${plan.reason}` : ''}` :
      activity ? plan.reason : priority ? 'Beceri önceliklerinden biriyle eşleşiyor.' :
      mastery === 'developing' || mastery === 'ready' ? 'Bu konunun sıradaki adımı açıldı.' :
      lesson ? `${lesson.objective.level} rotanda ön koşulları karşılanan bir çalışma.` : plan.reason
    return { id, plan, title, skills, reason, reasonSkill: supportingError || priority }
  }

  const topics: Topic[] = course.unit.lessons.map((lesson) => {
    const { id, title, objective } = lesson
    const topic: Topic = { id, title, description: objective.description, level: objective.level, group: groupFor(lesson), options: [] }
    if (level.indexOf(objective.level) > targetIndex) {
      return { ...topic, unavailable: 'Hedef seviyenin üzerinde.' }
    }
    if (!openIds.has(id) && reading?.lessonId === id) {
      return { ...topic, options: [{ ...option(reading, lesson), reason: reading.reason }] }
    }
    const missing = lesson.prerequisites.flatMap((prerequisite) => {
      const owner = byObjective.get(prerequisite)
      return owner && ['ready', 'retained'].includes(masteryFor(state, owner).status) && wordsPrepared(state, owner)
        ? [] : [owner?.title ?? prerequisite]
    })
    if (missing.length && !openIds.has(id)) return { ...topic, unavailable: `Önce tamamla: ${missing.join(', ')}.` }
    if (!allowedIds.has(id)) return { ...topic, unavailable: 'Bu konu mevcut başlangıç rotanda yer almıyor.' }
    if (!openIds.has(id)) return { ...topic, unavailable: access.entryBlocker
      ? `Önce başlangıç çalışmasını tamamla: ${access.entryBlocker.title}.` : 'Bu konu için önceki çalışma tamamlanmalı.' }

    const plan = dailyPlan(state, course, now, timeZone, false, { minutes, lessonId: id, access })
    if (!('minutes' in plan)) return { ...topic, unavailable: plan.kind === 'budget' && plan.limit === 'time'
      ? 'Sıradaki etkinlik seçilen süreye sığmıyor.' : plan.reason }
    topic.options.push(option(plan, lesson))
    if (plan.kind === 'pedagogy' && (plan.phase === 'reading' || plan.phase === 'listening')) {
      const alternate = plan.phase === 'reading' ? 'listening' : 'reading'
      if (phaseMinutes[alternate] <= minutes && phaseTasks(state, lesson, alternate, now).length) {
        topic.options.push(option({ ...plan, phase: alternate, minutes: phaseMinutes[alternate] }, lesson))
      }
    }
    return topic
  })

  const review = dailyPlan(state, course, now, timeZone, true, { minutes, reviewOnly: true, access })
  const pool = poolVocabularyPlan(state, course, now, timeZone, 0, undefined, minutes)
  const options = [...(review.kind === 'review' ? [option(review)] : []), ...(pool ? [option(pool)] : []),
    ...topics.flatMap((topic) => topic.options)]
    .sort((a, b) => ranks.get(b.id)! - ranks.get(a.id)!)
  const vocabulary = vocabularyIndex(course)
  const history = state.activity.filter(({ extraDay, minutes }) => extraDay && minutes > 0).slice().reverse().map((activity) => ({
    ...activity,
    title: activity.kind === 'lesson' ? course.unit.lessons.find(({ id }) => id === activity.itemId)?.title ?? 'Ders çalışması' :
      activity.kind === 'speaking' ? course.unit.lessons.find(({ id }) =>
        id === state.speakingSessions.find(({ id }) => id === activity.itemId)?.lessonId)?.title ?? 'Konuşma uygulaması' :
        activity.kind === 'review' ? `Kelime tekrarı · ${vocabulary.get(activity.itemId)?.card.term ?? 'Kart'}` : 'Bağımsız kelime çalışması',
  }))
  return { topics, options, history }
}

export function centerActivityLabel(plan: Action, course: Course) {
  if (plan.kind === 'pedagogy' && plan.phase === 'listening' &&
      course.unit.lessons.find(({ id }) => id === plan.lessonId)?.teaching?.audioMode === 'script-practice') return 'Metin provası'
  return activityLabel(plan)
}
