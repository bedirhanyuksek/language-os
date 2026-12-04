import { episodeForSource } from '../content/assessment/spoken-episodes'
import { episodeListeningSource, episodeVoicePlan } from './spoken-episode-progress'
import { dailySpeakingPlan } from './speaking-plan'
import { canOpenListeningSource, listeningMinutes, nextListeningSource, listeningStage } from './listening-practice'
import { usedAnswerSupport } from './assessment'
import type { Course } from '../content/schema'
import type { StudyPlan } from './model'
import { canOpenPositionedReading, dailyPlan, dailyStudyProgress, dueCards, lessonTasks, masteryFor, poolVocabularyPlan, positionedReading } from './progress'
import type { LearningState } from './state'
import { phaseTasks } from './pedagogy'
import { wordsPrepared } from './instruction'
import { vocabularyLoad, vocabularyMinutes } from './vocabulary-load'

export function activityLabel(task: StudyPlan) {
  if (task.kind === 'pedagogy') return { foundation: 'Ön koşul onarımı',
    vocabulary: task.vocabularyCardIds ? `Kelime edinimi · ${task.vocabularyCardIds.length} ifade` : 'Kelime edinimi',
    reading: 'Okuma pratiği', listening: 'Dinleme pratiği', transfer: 'Yeni bağlamda kontrollü kullanım',
    delayed: 'Gecikmeli kontrol', revision: 'Yazıyı gözden geçirme' }[task.phase]
  if (task.kind === 'listening-practice') return 'Kayıttan anlama çalışması'
  if (task.kind === 'vocabulary') return `Serbest kelime pratiği · ${task.cardIds.length} ifade`
  return { lesson: 'Yeni konu ve rehberli pratik', practice: 'Uygulama', speaking: 'Konuşma görevi', review: 'Vadesi gelen tekrar',
    rest: 'Dinlenme', budget: 'Sonraki çalışma günü', complete: 'Yayımlanan rota sonu', assessment_gap: 'Öğrenme desteği gerekiyor',
    prerequisite_wait: 'Ön koşul bekleniyor', review_wait: 'Tekrar zamanı gelmedi', out_of_scope: 'İçerik açığı' }[task.kind]
}

// A forecast describes dependencies. It never answers a question or writes learner evidence.
export function followingStep(course: Course, task: StudyPlan) {
  if (task.kind === 'review') return 'Seçili tekrarlar bitince öğretim ve beceri çalışması için kalan plan yeniden hesaplanır.'
  if (task.kind === 'vocabulary') return 'İlk yazılı tekrar en az 24 saat sonra günlük plana açılır.'
  if (task.kind === 'speaking' && task.taskId) return 'Konuşmanı bitirdiğinde raporu aktarabilir veya daha sonra eklemek üzere günlük plana dönebilirsin.'
  if (task.kind === 'listening-practice' && episodeForSource(task.sourceId)) return 'Dinleme ve karar kaydedilir. Konuşmayı şimdi veya daha sonra yapabilirsin.'
  if (task.kind === 'listening-practice') return 'Kaydı tamamladıktan sonra günlük sıraya dönebilirsin.'
  if (!('minutes' in task)) return task.reason
  const lesson = course.unit.lessons.find(({ id }) => id === task.lessonId)!
  if (task.kind === 'lesson' || task.kind === 'practice') return 'Yanıtına göre önce eksik yapı onarımı veya gerekli kelime edinimi, ardından kendi mesajın açılır.'
  if (task.kind === 'pedagogy') {
    if (task.phase === 'vocabulary') return 'Gerekli ifadelerle çalıştıktan sonra kendi mesajını yaz; hatırlamadığın ifadeler destek olarak gösterilir.'
    if (task.phase === 'transfer') return 'Yeni bağlam denemesinden sonra okuma ve dinleme; hata varsa farklı örnekle onarım.'
    if (task.phase === 'reading') return 'Uygun dinleme, yazıyı gözden geçirme ve vadesi gelen kontrol.'
    if (task.phase === 'delayed') return 'Yeni kanıta göre sıradaki uygun kazanım veya hedefli onarım.'
  }
  return lesson.teaching?.bridge ?? lesson.recall
}

export function dailyProgram(state: LearningState, course: Course, now: string, timeZone: string) {
  const progress = dailyStudyProgress(state, now, timeZone)
  const used = progress.targetMinutes
  const goalSeconds = state.profile.minutes * 60
  const targetReached = (progress.targetElapsedSeconds ?? 0) >= goalSeconds
  const remainingActiveSeconds = Math.max(0, goalSeconds - (progress.targetElapsedSeconds ?? 0))
  const dayChoices = state.dayChoices?.day === progress.day ? state.dayChoices : undefined
  const stopped = Boolean(dayChoices?.stopped)
  const goalClosed = targetReached || stopped
  const remaining = goalClosed ? 0 : Math.floor(remainingActiveSeconds / 60)
  const routePlan = dailyPlan(state, course, now, timeZone)
  const alreadyPracticedPool = progress.activity.some(({ kind }) => kind === 'vocabulary')
  const pool = goalClosed || routePlan.kind === 'rest' ||
    (routePlan.kind === 'budget' && routePlan.limit === 'repair') ? undefined :
    poolVocabularyPlan(state, course, now, timeZone, 'minutes' in routePlan ? routePlan.minutes : 0)
  const canOpenMedia = !goalClosed && routePlan.kind !== 'rest'
  const mediaBudget = Math.min(remaining, Math.floor(remainingActiveSeconds / 60))
  const listeningBudget = progress.targetElapsedSeconds === undefined ? Math.min(mediaBudget, state.profile.minutes - used) : mediaBudget
  const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone })
  const episodeAudio = canOpenMedia && listeningBudget >= listeningMinutes && !dayChoices?.deferred?.includes('listening') &&
    !state.listeningPractice?.some(({ at }) => at <= now &&
      localDay.format(new Date(at)) === progress.day) ? episodeListeningSource(state, course, routePlan, now, (source) => canOpenListeningSource(state, course, source)) : undefined
  const source = episodeAudio || (canOpenMedia && nextListeningSource(state, course, now, progress.day, timeZone, listeningBudget))
  const listening: StudyPlan | undefined = source ? { kind: 'listening-practice', sourceId: source.id, lessonId: source.lessonId,
    minutes: listeningMinutes, reason: source.decision ? 'İki konuşmacıyı dinle, bir iletişim kararı ver ve konuşma adımına hazırlan.' : listeningStage(state, source, now) === 'delayed'
      ? 'Daha önceki çalışmayı farklı bir kayıtla kontrol et.' : 'Kısa bir kayıttan ana fikri ve kritik bilgiyi çıkar.' } : undefined
  const listeningBeyondPlan = listening && listening.minutes > state.profile.minutes - used
  const prioritizeListening = listening && !listeningBeyondPlan && (episodeAudio && routePlan.kind === 'speaking' ||!('minutes' in routePlan) && routePlan.kind !== 'assessment_gap' ||
    routePlan.kind === 'pedagogy' && routePlan.phase === 'listening' ||
    progress.activity.some(({ extraDay }) => !extraDay) && state.profile.minutes >= 15 && routePlan.kind !== 'review' &&
      !(routePlan.kind === 'pedagogy' && (routePlan.phase === 'foundation' || routePlan.phase === 'delayed')))
  const linkedVoice = canOpenMedia && !dayChoices?.deferred?.includes('speaking') &&
    !progress.activity.some(({ kind }) => kind === 'speaking')
    ? state.listeningPractice?.slice().reverse().map((result) => episodeVoicePlan(state, result, now))
        .find((plan) => plan && plan.minutes <= mediaBudget) : undefined
  const speaking = linkedVoice ?? (canOpenMedia ? dailySpeakingPlan(state, course, now, progress.day, timeZone, mediaBudget) : undefined)
  const workedToday = progress.activity.some(({ extraDay }) => !extraDay)
  const shortVoiceDay = state.profile.minutes < 15 && !workedToday && state.activity.some(({ kind, extraDay, at, minutes }) =>
    kind === 'lesson' && minutes > 0 && !extraDay && at < now)
  const urgent = routePlan.kind === 'review' || routePlan.kind === 'pedagogy' && ['foundation', 'delayed'].includes(routePlan.phase)
  const prioritizeSpeaking = speaking && (routePlan.kind === 'speaking' || linkedVoice && !urgent ||
    (state.profile.prioritySkills?.includes('speaking') && (state.profile.minutes >= 15 ? workedToday : shortVoiceDay) &&
      routePlan.kind !== 'review' && !(routePlan.kind === 'pedagogy' && ['foundation', 'delayed'].includes(routePlan.phase))))
  // Independent vocabulary is an explicit option when route work is exhausted. It
  // must not become an automatic task that can keep the day open indefinitely.
  function chooseCurrent(): StudyPlan {
    if (prioritizeSpeaking && speaking) return speaking
    if (prioritizeListening && listening) return listening
    return routePlan
  }
  const planned = chooseCurrent()
  const current: StudyPlan = goalClosed && planned.kind !== 'rest' ? { kind: 'budget', limit: 'time', reason: 'Bugünkü çalışma kaydedildi.' } : planned
  const finishedTasks = progress.activity.filter(({ extraDay }) => !extraDay).length
  const noUnfinishedAction = !('minutes' in planned) && planned.kind !== 'assessment_gap' && planned.kind !== 'rest'
  const allowContinuation = current.kind !== 'rest' && (goalClosed || noUnfinishedAction || current.kind === 'assessment_gap')
  const continuationBudget = goalClosed ? 15 : Math.max(5, Math.min(15, Math.ceil(remainingActiveSeconds / 60)))
  const last = progress.activity.at(-1)
  const nextLesson = allowContinuation ? dailyPlan(state, course, now, timeZone, false, { minutes: continuationBudget }) : undefined
  const newLesson = allowContinuation ? dailyPlan(state, course, now, timeZone, false,
    { minutes: continuationBudget, newLessonOnly: true }) : undefined
  const skillRepair = allowContinuation ? dailyPlan(state, course, now, timeZone, false,
    { minutes: continuationBudget, repairOnly: true }) : undefined
  const dueReview = allowContinuation ? dailyPlan(state, course, now, timeZone, true, { minutes: continuationBudget, reviewOnly: true }) : undefined
  const freePractice = allowContinuation && !alreadyPracticedPool ? poolVocabularyPlan(state, course, now, timeZone, 0, undefined, continuationBudget) : undefined
  const lessonChoice = nextLesson && 'minutes' in nextLesson ? nextLesson : undefined
  const reviewChoice = dueReview?.kind === 'review' ? dueReview : undefined
  const measuredListening = noUnfinishedAction && listeningBeyondPlan ? listening : undefined
  const continuation = measuredListening ?? (last?.kind === 'review' ? lessonChoice ?? reviewChoice : reviewChoice ?? lessonChoice)
  const reinforcement = reviewChoice ?? (skillRepair && 'minutes' in skillRepair ? skillRepair : undefined)
  const continuationChoices: { label: string; task: StudyPlan }[] = []
  if (measuredListening) continuationChoices.push({ label: 'Kayıttan anlama çalışması', task: measuredListening })
  if (newLesson && 'minutes' in newLesson) continuationChoices.push({ label: 'Sonraki müfredat dersi', task: newLesson })
  if (reinforcement) continuationChoices.push({ label: 'Eksiklerimi pekiştir', task: reinforcement })
  if (freePractice) continuationChoices.push({ label: 'Serbest kelime pratiği', task: freePractice })
  const planComplete = finishedTasks > 0 && (targetReached ||
    ((noUnfinishedAction || current.kind === 'assessment_gap') && continuationChoices.length === 0))
  const continuationReason = allowContinuation && continuationChoices.length === 0
    ? 'Şu anda yeni uygun çalışma yok. Vadesi gelince tekrarlar ve hazır olan dersler burada açılır.' : undefined
  const learning = current.kind === 'review' ? dailyPlan(state, course, now, timeZone, false) : undefined
  const vocabulary = vocabularyLoad(state, course, now, timeZone, remaining)
  const sequence = [current]
  if (learning && 'minutes' in learning && current.kind === 'review' && current.minutes + learning.minutes <= remaining) sequence.push(learning)
  const alternatives: StudyPlan[] = []
  if (listening && !listeningBeyondPlan && current !== listening) alternatives.push(listening)
  if (speaking && current !== speaking) alternatives.push(speaking)
  if (current === speaking && 'minutes' in routePlan && routePlan.minutes <= remaining && routePlan.kind !== 'speaking') alternatives.push(routePlan)
  if (current === listening && 'minutes' in routePlan && routePlan.minutes <= remaining &&
    routePlan.kind !== 'speaking' && !(routePlan.kind === 'pedagogy' && routePlan.phase === 'listening')) alternatives.push(routePlan)
  if (pool && pool !== current && (!alreadyPracticedPool || 'minutes' in current)) alternatives.push(pool)
  if (learning && 'minutes' in learning && learning.minutes <= remaining) alternatives.push(learning)
  let reinforcementToday: StudyPlan | undefined
  if ('minutes' in current && current.kind !== 'review' && current.kind !== 'vocabulary' && remaining > 0) {
    const due = dailyPlan(state, course, now, timeZone, true, { minutes: remaining, reviewOnly: true })
    if (due.kind === 'review') reinforcementToday = due
    else if (state.attempts.slice(-16).some((attempt) => attempt.lessonId &&
      (attempt.evidence.outcome === 'incorrect' || usedAnswerSupport(attempt)))) {
      const repair = dailyPlan(state, course, now, timeZone, false, { minutes: remaining, repairOnly: true })
      if ('minutes' in repair && 'lessonId' in repair && repair.lessonId !== current.lessonId) reinforcementToday = repair
    }
  }
  const currentLesson = 'lessonId' in current ? course.unit.lessons.find(({ id }) => id === current.lessonId) : undefined
  const readingCheck = current.kind === 'pedagogy' && current.phase === 'reading' && currentLesson &&
    canOpenPositionedReading(state, course, currentLesson) &&
    !['ready', 'retained'].includes(masteryFor(state, currentLesson).status)
  const reading = current.kind !== 'rest' && remaining >= 2 ? positionedReading(state, course, now) : undefined
  if (reading && !(current.kind === 'pedagogy' && current.phase === 'reading' && current.lessonId === reading.lessonId)) {
    alternatives.unshift(reading)
  }
  if (!readingCheck && current.kind === 'pedagogy' && (current.phase === 'reading' || current.phase === 'listening')) {
    const lesson = course.unit.lessons.find(({ id }) => id === current.lessonId)!
    const other = current.phase === 'reading' ? 'listening' : 'reading'
    if ((other !== 'listening' || !dayChoices?.deferred?.includes('listening')) && phaseTasks(state, lesson, other, now).length) {
      const minutes = other === 'reading' ? 2 : 3
      if (minutes <= remaining) alternatives.push({ ...current, phase: other, minutes,
        reason: 'Aynı kazanım için erişilebilir diğer alımlama becerisini önce çalışabilirsin.' })
    }
  }
  const focus = sequence.at(-1)!
  const conditional: { label: string; minutes: number; dependency: string }[] = []
  const owner = 'lessonId' in focus ? course.unit.lessons.find(({ id }) => id === focus.lessonId) : undefined
  let reserved = sequence.reduce((sum, item) => sum + ('minutes' in item ? item.minutes : 0), 0)
  if (!readingCheck && owner && 'minutes' in focus && focus.kind !== 'listening-practice' && !(focus.kind === 'speaking' && focus.taskId)) {
    const blocks = [
      ...(!wordsPrepared(state, owner) && vocabulary.availableNew > 0 && !(focus.kind === 'pedagogy' && focus.phase === 'vocabulary')
        ? [{ label: 'Gerekli kelime ve kalıpları öğrenme', minutes: vocabularyMinutes(Math.min(vocabulary.availableNew,
          owner.vocabulary.filter((card) => !card.supplemental).length)), dependency: 'Rehberli yapı pratiği yeterli olduğunda' }] : []),
      ...(!state.attempts.some(({ exerciseId }) => exerciseId === owner.production.id) &&
        !(focus.kind === 'practice' && lessonTasks(state, owner).every(({ exercise }) => exercise.kind === 'open'))
        ? [{ label: 'Yeni bağlamda kendi mesajın', minutes: 3, dependency: 'Yapı ve kelime ön çalışması tamamlandığında' }] : []),
      ...(phaseTasks(state, owner, 'transfer', now).length && !(focus.kind === 'pedagogy' && focus.phase === 'transfer')
        ? [{ label: 'Farklı durumda kontrollü kullanım', minutes: 4, dependency: 'Gerekli öğretim ve ilk mesajdan sonra' }] : []),
      ...(['reading', 'listening'] as const).flatMap((phase) => {
        if ((focus.kind === 'pedagogy' && focus.phase === phase) || !phaseTasks(state, owner, phase, now).length) return []
        return [{ label: phase === 'reading' ? 'Okuma kaynağıyla uygulama' : 'Dinleme kaynağıyla uygulama',
          minutes: phase === 'reading' ? 2 : 3, dependency: 'Ön çalışma yeterli olduğunda; hata varsa önce onarım' }]
      }),
    ]
    for (const block of blocks) {
      if (reserved + block.minutes > remaining) break
      conditional.push(block)
      reserved += block.minutes
    }
  }
  const due = dueCards(state, now).length
  return { current, sequence, conditional, alternatives, reinforcementToday, used, remaining, remainingActiveSeconds, due, progress, targetReached,
    stopped, finishedTasks, planComplete, continuation, continuationReason, continuationChoices, continuationBudget,
    deferred: due - (current.kind === 'review' ? current.cardIds.length : 0),
    scheduled: reserved,
    next: readingCheck ? 'Bu metinden sonra sıradaki çalışma günlük planında güncellenir.' :
      followingStep(course, learning && sequence.includes(learning) ? learning : current) }
}
