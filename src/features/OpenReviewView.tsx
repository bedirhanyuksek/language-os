import { useState } from 'react'
import type { Course } from '../content/schema'
import { vocabularyIndex } from '../content/vocabulary'
import type { ExerciseAttempt } from '../domain/model'
import { buildOpenReviewRequest, connectedOpenReview, followupSnapshot, nextOpenFollowup, openReviewFor, openReviewInput,
  openReviewRubric, openReviewStatus, phaseTitles, validateOpenReview, type OpenFollowupTask } from '../domain/open-review'
import { reviewStatus, type ReviewFeedback } from '../domain/review-contract'
import { isLocalTutorAvailable } from '../runtime'
import { ReviewTutor, type WritingFeedbackSource } from './WritingTutor'

export function OpenReviewView({ course, attempt, save, onSettings, at, onFollowup }: {
  course: Course; attempt: ExerciseAttempt; at: string; onSettings: () => void
  onFollowup: (phase: OpenFollowupTask['phase']) => void
  save: (request: ReturnType<typeof buildOpenReviewRequest>, report: ReviewFeedback, source: WritingFeedbackSource) => Promise<boolean>
}) {
  const [showTutor, setShowTutor] = useState<string>()
  const review = openReviewFor(course, attempt)
  if (!review) return <p>Bu eski yanıt kaydedildi. İnceleme için görev metni bulunamadı.</p>
  const next = nextOpenFollowup(course, attempt, at)
  function tutor(active: NonNullable<ExerciseAttempt['openReview']>, id: string,
    child?: NonNullable<NonNullable<ExerciseAttempt['openReview']>['followups']>[number]) {
    const request = buildOpenReviewRequest(course, attempt, active, child)
    const feedback = child ? child.feedback : review?.feedback
    let connected = true
    try { connectedOpenReview(course, request) } catch { connected = false }
    return showTutor === id || feedback ? <div key={id}>
      {!feedback && (!connected || !isLocalTutorAvailable()) && <p>Bu çalışma için raporu ChatGPT’den elle içe aktarabilirsin.</p>}
      <ReviewTutor feedback={feedback} language={course.language} request={request} prompt={openReviewInput(request, active, course)}
        validate={(raw) => validateOpenReview(raw, request)} connected={connected}
        save={(report, source) => save(request, report, source)} onSettings={onSettings} />
    </div> : <button type="button" className="secondary" onClick={() => setShowTutor(id)}>
      {child ? 'Bu metin için geri bildirim iste' : 'İnceleme iste'}</button>
  }
  const lesson = course.unit.lessons.find(({ id }) => id === attempt.lessonId)
  const lessonCriteria = (attempt.context === 'lesson' || attempt.context === 'revision') && lesson?.pedagogy?.rubric
  const word = attempt.context === 'vocabulary' ? vocabularyIndex(course).get(attempt.conceptId) : undefined
  const wordExercise = word?.learning?.use
  const wordReview = wordExercise?.kind === 'open' && wordExercise.id === attempt.exerciseId && wordExercise.prompt === review.prompt ? word : undefined
  return <section className="surface section">
    <h2>{openReviewStatus(course, attempt, at)}</h2>
    <p>{review.prompt}</p>
    {!attempt.openReview && <p>Bu eski kayıtta soru sürümü saklanmamış. Aşağıdaki örnek güncel görevden.</p>}
    <p lang={course.language}><strong>Yanıtın</strong> {String(attempt.answer)}</p>
    <p>Etkinlik tamamlandı. Açık yanıt incelemesi günlük çalışmayı durdurmaz ve beceri puanı üretmez.</p>
    <details><summary>{wordReview ? 'Kendi cümleni kontrol et' : 'Örnek çözüm ve ölçütler'}</summary>
      {wordReview && <>
        <p><strong lang={course.language}>{wordReview.card.term}</strong> · {wordReview.card.meaning}</p>
        <p>{wordReview.card.grammar}</p>
        <p>Örneği kendi yanıtınla karşılaştır. Önce mesajın istenen durumu anlatıyor mu, sonra ifade bu anlamı taşıyor mu diye bak.</p>
      </>}
      <p lang={course.language}>{review.sample}</p>
      {wordReview && wordExercise?.kind === 'open' ? <>
        <ul>
          <li>{wordExercise.explanation}</li>
          <li>İsim, edat ve fiil biçimini cümlendeki göreve göre kontrol et. Kendi örneğinde farklı bir biçim gerekebilir.</li>
        </ul>
        <p>Örneği kapatıp farklı bir yerde veya farklı biriyle aynı mesajı yeniden kur.</p>
      </> : <ul>{(lessonCriteria || openReviewRubric).map(({ criterion, example }) => <li key={criterion}>{criterion} · {example}</li>)}</ul>}
    </details>
    {tutor(review, attempt.id)}
    {review.followups?.map((child) => {
      const material = followupSnapshot(attempt.exerciseId, review, child.phase)
      if (!material) return null
      return <details className="section" key={child.id} open={!child.feedback && showTutor === child.id || undefined}>
        <summary>{phaseTitles[child.phase]} · {reviewStatus(child.feedback)}</summary>
        <p>{material.prompt}</p>
        <p lang={course.language}>{child.answer}</p>
        <p>{child.assistance === 'assisted' ? 'Destekli örnek' : 'Yardım kullanılmadığı bildirildi'} · {child.feedback ? 'Geri bildirim kaydedildi' : 'Değerlendirme bekliyor'}</p>
        {tutor(material, child.id, child)}
      </details>
    })}
    {next && <div className="button-row"><button type="button" className="primary" onClick={() => onFollowup(next)}>{phaseTitles[next]}</button></div>}
  </section>
}
