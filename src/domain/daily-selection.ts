import type { Course, Lesson } from '../content/schema'
import { englishB2GeneralIds } from '../content/curriculum/b2-general-en'
import { contextActivityOf } from '../content/exercise-schema'
import { independentCorrect, usedAnswerSupport } from './assessment'
import type { ExerciseAttempt, Skill, StudyPlan } from './model'
import { phaseTasks } from './pedagogy'
import type { lessonTasks } from './progress'
import type { LearningState } from './state'
import { workingLevelIndex, type workingPlacement } from './working-placement'

type RoutedAction = Extract<StudyPlan, { lessonId: string; minutes: number }>
export type DailyCandidate = { lesson: Lesson; plan: RoutedAction }

function unresolvedChecks(state: LearningState, lesson: Lesson, now?: string) {
  const latest = new Map(state.attempts.filter((attempt) => attempt.lessonId === lesson.id && (!now || attempt.at <= now) &&
    (attempt.context === 'transfer' || attempt.context === 'lesson') && attempt.evidence.source === 'deterministic')
    .map((attempt) => [attempt.conceptId, attempt]))
  return [...latest.values()].filter((attempt) => !independentCorrect(attempt))
}

export function isReinforcement(state: LearningState, { lesson, plan }: DailyCandidate, now?: string) {
  if (plan.kind === 'pedagogy' && (plan.phase === 'delayed' || plan.phase === 'foundation')) return true
  if (plan.kind === 'practice' || (plan.kind === 'pedagogy' && plan.phase === 'transfer')) {
    return unresolvedChecks(state, lesson, now).length > 0
  }
  return plan.kind === 'pedagogy' && (plan.phase === 'reading' || plan.phase === 'listening') &&
    state.attempts.filter((attempt) => attempt.lessonId === lesson.id && attempt.context === plan.phase &&
      (!now || attempt.at <= now)).at(-1)?.evidence.outcome === 'incorrect'
}

function stage(plan: RoutedAction) {
  if (plan.kind === 'pedagogy') return plan.phase
  if (plan.kind === 'practice' && plan.minutes === 3) return 'writing'
  return plan.kind === 'lesson' || plan.kind === 'practice' ? 'guided' : plan.kind
}

function attemptStage(attempt: ExerciseAttempt) {
  return attempt.context === 'lesson' ? attempt.evidence.observation === 'free_production' ? 'writing' : 'guided' : attempt.context
}

function skillsIn({ lesson, plan }: DailyCandidate, state: LearningState, now: string): Skill[] {
  if (plan.kind === 'speaking') return ['speaking']
  if (plan.kind === 'pedagogy') {
    if (plan.phase === 'listening' && lesson.teaching?.audioMode === 'script-practice') return []
    return [...new Set(phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds).map(({ exercise }) => exercise.skill))]
  }
  return [...new Set(lesson.concepts.flatMap(({ variants }) => variants.map(({ skill }) => skill)))]
}

export function balancedDailyChoice(state: LearningState, course: Course, candidates: DailyCandidate[],
  position: ReturnType<typeof workingPlacement>, entryId: string | undefined, now: string, guidedTasks: typeof lessonTasks) {
  const lessons = new Map(course.unit.lessons.map((lesson) => [lesson.id, lesson]))
  const recent = state.activity.filter(({ at, minutes }) => minutes > 0 && at <= now).slice(-6)
  const recentStages = recent.flatMap((item) => {
    if (item.kind !== 'lesson') return [item.kind]
    const attempt = state.attempts.filter(({ lessonId, at }) => lessonId === item.itemId && at === item.at).at(-1)
    return attempt ? [attemptStage(attempt)] : []
  })
  const exerciseById = new Map(course.unit.lessons.flatMap((lesson) => [
    ...lesson.concepts.flatMap(({ variants }) => variants),
    ...lesson.pedagogy?.checks.flatMap(({ transfer, delayed }) => [...transfer, ...delayed]) ?? [],
  ]).map((exercise) => [exercise.id, exercise]))
  const recentFamilies = state.attempts.filter(({ at }) => at <= now).slice(-6).map(({ exerciseId }) => {
    const exercise = exerciseById.get(exerciseId)
    return exercise && contextActivityOf(exercise)?.family
  })
  const lastContextFamily = recentFamilies.filter(Boolean).at(-1)
  const band = workingLevelIndex(position.level)
  const independentBand = position.skills.filter(({ skill, band: b }) =>
    ['grammar', 'reading', 'vocabulary'].includes(skill) && b && workingLevelIndex(b) >= band).length >= 2
  const started = new Set(state.attempts.filter(({ at }) => at <= now).map(({ lessonId }) => lessonId))
  const workingEntry = entryId && !started.has(entryId)
  const goals = state.profile.goals
  const generalB2 = course.language === 'en' && band === 3 && goals.includes('general') && !goals.includes('professional') &&
    course.unit.lessons.some(({ id }) => englishB2GeneralIds.has(id))
  const priorities = state.profile.prioritySkills ?? []
  const ranked = candidates.map((candidate) => {
    const { lesson, plan } = candidate
    const supported = unresolvedChecks(state, lesson, now).some(usedAnswerSupport)
    const kind = stage(plan)
    const due = kind === 'delayed'
    const repair = isReinforcement(state, candidate, now)
    const sameLesson = recent.slice(-3).filter(({ itemId }) => itemId === lesson.id).length
    const sameSituation = lesson.speaking?.context && recent.filter(({ itemId }) =>
      lessons.get(itemId)?.speaking?.context === lesson.speaking?.context).length
    const choiceTasks = plan.kind === 'pedagogy' ? phaseTasks(state, lesson, plan.phase, now, plan.vocabularyCardIds) :
      generalB2 && (plan.kind === 'lesson' || plan.kind === 'practice') ? guidedTasks(state, lesson) : []
    const choiceFamilies = choiceTasks.map(({ exercise }) => contextActivityOf(exercise)?.family)
    const repeatsFamily = choiceFamilies.some((family) =>
      family && recentFamilies.slice(-3).filter((value) => value === family).length >= 2)
    const repeatsOnlyFamily = generalB2 && Boolean(lastContextFamily) && choiceFamilies.length > 0 &&
      choiceFamilies.every((family) => family === lastContextFamily)
    const workplace = ['workplace', 'job_interviews', 'professional_writing', 'technical'].includes(lesson.speaking?.context ?? '') ||
      lesson.id === 'en.experience'
    const skills = skillsIn(candidate, state, now)
    const priority = priorities.findIndex((skill) => skills.includes(skill))
    const below = Math.max(0, band - workingLevelIndex(lesson.objective.level))
    const gap = position.gaps.some(({ lesson: id, skill }) => id === lesson.id && skills.includes(skill))
    const primary = due ? 115 : kind === 'foundation' ? 104 : repair ? 88 :
      workingEntry && lesson.id === entryId ? 99 :
      kind === 'transfer' || kind === 'vocabulary' || kind === 'writing' ? 64 : plan.kind === 'lesson' ? 57 :
      kind === 'guided' ? 61 : plan.kind === 'pedagogy' && plan.phase === 'reading' && !started.has(lesson.id) ? 67 : 47
    const sameGeneralB2Block = englishB2GeneralIds.has(lesson.id) && recent.slice(-3).some(({ itemId }) => itemId === lesson.id)
    const freshB2Context = generalB2 && englishB2GeneralIds.has(lesson.id) && !sameGeneralB2Block ? 5 : 0
    const goal = workplace && goals.includes('professional') ? 8 : !workplace && goals.includes('general') ? 7 :
      goals.includes('exam') && (kind === 'reading' || lesson.goals.includes('exam')) ? 7 : 0
    const diversity = Math.min(24, sameLesson * 8 + Math.max(0, Number(sameSituation || 0) - 1) * 4 +
      recentStages.slice(-3).filter((value) => value === kind).length * 3 + (repeatsOnlyFamily ? 9 : repeatsFamily ? 5 : 0))
    const urgent = due || kind === 'foundation' || repair
    const score = primary + goal + (urgent ? 0 : freshB2Context) + (gap ? 16 : 0) + (priority >= 0 ? Math.max(2, 10 - priority * 3) : 0) -
      (urgent ? 0 : diversity + below * (independentBand ? 26 : 9))
    const reason = due ? 'Yardımsız aktarımın ardından gecikmeli kontrolün zamanı geldi.' :
      repair && supported ? 'Destekli denemeden sonra yardımsız bir örneğe ihtiyaç var.' :
      gap ? 'Bu etkinlik taramada zorlandığın beceriyi çalıştırıyor.' :
      !urgent && sameLesson === 0 && recent.length >= 2 ? 'Ön koşulları hazır olan farklı bir konuya geçiyorsun.' : undefined
    return { ...candidate, score, plan: reason ? { ...plan, reason: `${reason} ${plan.reason}` } : plan }
  })
  return ranked.sort((a, b) => b.score - a.score)[0]
}
