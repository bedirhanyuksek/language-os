import { phaseTitles } from './open-review'
import { listeningSources } from '../content/assessment/listening-practice'
import { listeningResultLabel, listeningStageLabel } from './listening-practice'
import { reviewStatus } from './review-contract'
import { usedAnswerSupport } from './assessment'
import { dayMs } from './review'
import type { Course } from '../content/schema'
import { supersededVocabularySuccess, vocabularyIndex } from '../content/vocabulary'
import { skillSchema, type Skill, type ExerciseAttempt } from './model'
import type { LearningState } from './state'
import { assessmentItem, familiarPlacementItems } from './adaptive-placement'
import { listeningPilotModeLabel } from './listening-pilot'
import { writingAssistanceLabel } from './writing-pilot'

export type SkillRow = { id: string; at: string; label: string; stage: string; help: string; result: string; compare?: string; family?: string }
const resultLabel = { correct: 'Doğru', incorrect: 'Destek gerekiyor', review_required: 'İnceleme bekliyor', observed: 'Gözlem' }
export function assistance(attempt: ExerciseAttempt) {
  if (!attempt.study) return 'Yardım bilgisi bilinmiyor'
  return usedAnswerSupport(attempt) ? 'Destek kullanıldı' : 'Ek destek açılmadı'
}

export function skillProfile(state: LearningState, course: Course, now: string) {
  const vocabulary = vocabularyIndex(course)
  const placementRuns = [...(state.placementHistory ?? []), ...(state.placementTrack ? [state.placementTrack] : [])]
    .map((run) => ({ run, familiar: familiarPlacementItems(state, run) }))
  return skillSchema.options.map((skill) => {
    const rows: SkillRow[] = state.attempts.filter(({ evidence }) => evidence.skill === skill).map((attempt) => {
      const lesson = course.unit.lessons.find(({ id }) => id === attempt.lessonId)
      const family = lesson?.pedagogy?.checks.find(({ conceptId }) => conceptId === attempt.conceptId)
      const controlled = attempt.evidence.observation === 'controlled_production'
      const stage = attempt.context === 'lesson' ? attempt.evidence.observation === 'free_production' ? 'Yeni metin örneği' :
        controlled ? 'Rehberli kontrollü uygulama' : 'Rehberli tanıma' :
        attempt.context === 'transfer' ? 'Yeni bağlamda kontrollü uygulama' :
        attempt.context === 'delayed' ? 'Gecikmeli kontrollü uygulama' :
        attempt.context === 'vocabulary' ? attempt.response === 'unknown' ? 'Bilmiyorum · öğretim gerekiyor' :
          attempt.evidence.observation === 'free_production' ? 'Yeni cümle örneği' :
          controlled ? 'Öğretim sonrası hatırlama' : 'Anlam tanıma' :
        attempt.context === 'revision' ? 'Destekli revizyon' :
        attempt.context === 'placement' || attempt.context === 'diagnostic' ? 'Eski başlangıç örneği' :
        skill === 'writing' ? 'Yeni metin örneği' : 'Kaynağa dayalı alımlama'
      const help = attempt.context === 'vocabulary' && attempt.study?.supports.includes('wordInstruction') && !usedAnswerSupport(attempt)
        ? 'Öğretim örneğiyle çalışıldı' : assistance(attempt)
      const comparable = family && ['transfer', 'delayed'].includes(attempt.context) && attempt.study && help === 'Ek destek açılmadı'
      const word = skill === 'vocabulary' ? vocabulary.get(attempt.conceptId) : undefined
      const label = word?.sense ? `${word.card.term} · ${word.sense.meaning}`
        : lesson?.concepts.find(({ id }) => id === attempt.conceptId)?.label ?? lesson?.title ?? 'Başlangıç örneği'
      return { id: attempt.id, at: attempt.at, label,
        stage, help, result: attempt.evidence.outcome === 'review_required' ? reviewStatus(attempt.openReview?.feedback) : resultLabel[attempt.evidence.outcome],
        family: comparable ? JSON.stringify([attempt.contentVersion, attempt.lessonId, attempt.conceptId, attempt.evidence.observation]) : undefined,
        compare: comparable ? attempt.exerciseId : undefined }
    })
    for (const attempt of state.attempts.filter(({ evidence }) => evidence.skill === skill)) {
      for (const followup of attempt.openReview?.followups ?? []) rows.push({
        id: followup.id, at: followup.at, label: attempt.openReview!.prompt, stage: phaseTitles[followup.phase],
        help: followup.assistance === 'assisted' ? 'Destekli örnek' : 'Yardım kullanılmadığı bildirildi',
        result: reviewStatus(followup.feedback),
      })
    }
    for (const { run, familiar } of placementRuns) for (const sample of run.samples) {
      const item = assessmentItem(sample.itemId)
      if (item?.skill !== skill) continue
      const observation = item.exercise?.kind === 'single' ? 'Tanıma' : item.exercise?.kind === 'open' ? 'Serbest üretim' : 'Kontrollü üretim'
      const assistance = sample.guessed ? 'Tahmin edildi' : sample.mode === 'transcript' ? 'Metin yardımıyla' : sample.mode === 'audio' ? 'Ses kaydıyla' :
        sample.mode === 'text' ? familiar.has(item.id) ? 'Daha önce görülen madde' : 'Bağımsız yanıt' : 'Yanıt yok'
      rows.push({ id: `${run.startedAt}:${sample.itemId}`, at: sample.at, label: item.focus,
        stage: `${sample.timing === 'before_teaching' ? 'Öğretim öncesi' : 'Öğretim sonrası'} · ${observation}`,
        help: assistance,
        result: sample.status === 'answered' ? resultLabel[sample.result!] :
          { unknown: 'Bilmiyorum', skipped: 'Ertelendi', unavailable: 'Ses erişilemedi', practiced: 'Puanlanmayan prova' }[sample.status] })
    }
    if (skill === 'listening' && state.listeningPilot) {
      const { pilotId, at, mode, plays, answers } = state.listeningPilot
      const correct = answers.filter(({ outcome }) => outcome === 'correct').length
      rows.push({ id: pilotId, at, label: 'Dinleme değerlendirmesi', stage: '1 kayıt',
        help: `${listeningPilotModeLabel[mode]} · ${plays} tamamlanan dinleme`, result: `${correct}/${answers.length} doğru` })
    }
    if (skill === 'listening') {
      const sources = listeningSources(course)
      for (const result of state.listeningPractice ?? []) {
        const source = sources.find(({ id }) => id === result.taskId)
        const correct = result.answers.filter(({ outcome }) => outcome === 'correct').length
        rows.push({ id: result.id, at: result.at,
          label: source ? course.unit.lessons.find(({ id }) => id === source.lessonId)?.title ?? 'Kayıttan anlama' : 'Kayıttan anlama',
          stage: listeningStageLabel[result.stage], help: `${listeningResultLabel(result)} · ${result.plays} tamamlanan dinleme`,
          result: `${correct}/${result.answers.length} doğru` })
      }
    }
    if (skill === 'writing' && state.writingPilot) {
      const { pilotId, at, assistance, feedback, revisions, transfer } = state.writingPilot
      rows.push({ id: pilotId, at, label: 'Yazma değerlendirmesi', stage: 'Gönderilen açık metin',
        help: writingAssistanceLabel[assistance] + (feedback ? ' · AI geri bildirimi kaydedildi' : ''), result: reviewStatus(feedback) })
      revisions?.forEach((revision, index) => rows.push({
        id: revision.id, at: revision.at, label: `${index + 1}. yazma revizyonu`, stage: 'Yardımlı revizyon',
        help: revision.feedback ? 'AI karşılaştırması kaydedildi' : 'İlk geri bildirimle çalışıldı',
        result: resultLabel[revision.evidence.outcome],
      }))
      if (transfer) rows.push({ id: transfer.id, at: transfer.at, label: 'Yeni bağlamda yazma kontrolü', stage: 'Yeni açık metin',
        help: writingAssistanceLabel[transfer.assistance], result: resultLabel[transfer.evidence.outcome] })
    }
    if (skill === 'vocabulary') for (const review of state.reviewHistory) {
      const word = vocabulary.get(review.cardId)
      const label = word?.sense ? `${word.card.term} · ${word.sense.meaning}` : word?.card.term ?? 'Kelime tekrarı'
      const superseded = review.result === 'remembered' && supersededVocabularySuccess(course, review.cardId, review.answer)
      rows.push({ id: `review-${rows.length}`, at: review.at, label,
        stage: state.reviews.some((card) => card.cardId === review.cardId &&
          Date.parse(review.at) - Date.parse(card.introducedAt) >= dayMs) ? 'Gecikmeli hatırlama' : 'Aynı gün pekiştirme', help: review.mode === 'typed' ? 'Yazılı hatırlama' : 'Öz bildirim',
        result: superseded ? 'Önceki sürümde hatırlandı · yeniden doğrulama gerekiyor' :
          review.result === 'remembered' ? 'Hatırlandı' : 'Tekrar gerekiyor' })
    }
    if (skill === 'speaking') for (const { report, importedAt } of state.speakingAssessments) {
      rows.push({ id: report.sessionId, at: importedAt, label: 'Kullanıcı onaylı konuşma raporu', stage: 'Dış rapor',
        help: 'Rapor içindeki yardım koşulları', result: 'Yerel bağımsız ölçüm bekleniyor' })
    }
    rows.sort((a, b) => a.at.localeCompare(b.at))
    const recent = rows.filter(({ at }) => Date.parse(at) <= Date.parse(now) && Date.parse(now) - Date.parse(at) <= 7 * 86_400_000)
    let comparison: { first: SkillRow; latest: SkillRow } | undefined
    for (const latest of [...recent].reverse()) {
      if (!latest.family) continue
      const first = recent.find((row) => row.family === latest.family && row.compare !== latest.compare && row.at < latest.at)
      if (first) { comparison = { first, latest }; break }
    }
    const instruction = course.unit.lessons.filter((lesson) =>
      (skill === 'vocabulary' ? lesson.vocabulary.length > 0 : lesson.concepts.some(({ variants }) => variants[0].skill === skill)) &&
      ((state.studyDrafts ?? []).some((draft) => 'lessonId' in draft.task && draft.task.lessonId === lesson.id &&
        (skill === 'vocabulary' ? draft.supports.wordInstruction : draft.supports.instruction)) ||
       state.attempts.some((attempt) => attempt.lessonId === lesson.id && attempt.evidence.skill === skill &&
        attempt.study?.supports.includes(skill === 'vocabulary' ? 'wordInstruction' : 'instruction'))))
      .map(({ title }) => title)
    const hasMeasured = rows.some(({ result }) => !['Bilmiyorum', 'Ertelendi', 'Ses erişilemedi', 'Puanlanmayan prova', 'Yerel bağımsız ölçüm bekleniyor'].includes(result))
    const next: Record<Skill, string> = {
      grammar: 'Hedef yapıyı farklı bir bağlamda kullan ve zamanı gelince yeni örnekle hatırla.',
      vocabulary: 'Öğretimden sonra ifadeyi kapalı ipucuyla hatırla; yeni cümlede kullanım ayrı incelenir.',
      reading: 'Aynı okuma amacını farklı bir kaynakta kontrol et.',
      listening: 'Farklı bir kayıtta metinsiz ana fikir ve ayrıntı örneği gerekiyor.',
      writing: 'Yeni metin, revizyon ve rubrik incelemesi ayrı tutulur; inceleme bekleyen örnek başarı sayılmaz.',
      speaking: 'İsteğe bağlı konuşma provası veya onaylı Speaking Coach raporu ekleyebilirsin.',
    }
    return { skill, rows, instruction, latest: rows.slice(-3), comparison, measured: hasMeasured, next: next[skill] }
  })
}
