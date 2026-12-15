import { vocabularyIndex } from '../content/vocabulary'
import { dueCards } from '../domain/progress'
import { openReviewStatus } from '../domain/open-review'
import { useState, type ReactNode } from 'react'
import type { Course } from '../content/schema'
import { assessmentItem, familiarPlacementItems, shortPlacementProgress } from '../domain/adaptive-placement'
import { activityLabel } from '../domain/daily-program'
import { skillSchema, type Answer, type Skill, type StudyPlan } from '../domain/model'
import { usesShortPlacement, type PlacementTrack } from '../domain/placement-state'
import { skillProfile, type SkillRow } from '../domain/skill-profile'
import type { LearningState } from '../domain/state'
import { workingPlacement, workingLevelIndex } from '../domain/working-placement'
import { languageLabels, skillLabels } from './labels'
import { LearningIcon } from './LearningIcon'

const shortDate = (timeZone: string) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone })
const coreSkills = ['grammar', 'vocabulary', 'reading'] as const
const answerText = (answer: Answer) => typeof answer === 'string' ? answer : answer.join(' · ')

export function progressPlacementRuns(state: LearningState) {
  const tracks = [...(state.placementHistory ?? []), ...(state.placementTrack ? [state.placementTrack] : [])]
  return tracks.filter((track) => track.completedAt || track.finishedAt || (track !== state.placementTrack && track.samples.length))
}

function resultLine(track: PlacementTrack, timeZone: string) {
  const correct = track.samples.filter(({ result }) => result === 'correct').length
  return `${shortDate(timeZone).format(new Date(track.completedAt ?? track.finishedAt ?? track.startedAt))} · ${track.samples.length} soru · ${correct} doğru`
}

function assessmentRows(track: PlacementTrack) {
  return track.samples.flatMap((sample) => {
    const item = assessmentItem(sample.itemId)
    return item ? [{ item, sample }] : []
  })
}

function topicSummary(rows: ReturnType<typeof assessmentRows>) {
  const topics = (correct: boolean) => [...new Set(rows.filter(({ sample }) => correct ? sample.result === 'correct' && !sample.guessed :
    sample.result === 'incorrect' || sample.status === 'unknown').map(({ item }) => item.focus))].slice(0, 3)
  return { strengths: topics(true), gaps: topics(false) }
}

function studySkill(task: StudyPlan): Skill {
  if (task.kind === 'listening-practice') return 'listening'
  if (task.kind === 'speaking') return 'speaking'
  if (task.kind === 'review' || task.kind === 'vocabulary') return 'vocabulary'
  if (task.kind === 'pedagogy') {
    if (task.phase === 'reading' || task.phase === 'listening' || task.phase === 'vocabulary') return task.phase
    if (task.phase === 'revision') return 'writing'
  }
  return 'grammar'
}

export function PlacementResultSummary({ state, timeZone, track, latest }: {
  state: LearningState; timeZone: string; track?: PlacementTrack; latest: boolean
}) {
  if (!track) return <p>Kayıtlı bir tarama özeti yok.</p>
  const familiar = familiarPlacementItems(state, track)
  const rows = assessmentRows(track)
  const levels = [...new Set(rows.map(({ item }) => item.band))].sort((a, b) => workingLevelIndex(a) - workingLevelIndex(b))
  const guesses = rows.filter(({ sample }) => sample.guessed).length
  const repeated = rows.filter(({ item }) => familiar.has(item.id)).length
  const { strengths, gaps } = topicSummary(rows.filter(({ item }) => !familiar.has(item.id)))
  const position = latest ? workingPlacement(state) : undefined
  return <>
    <p>{resultLine(track, timeZone)}</p>
    {levels.length > 0 && <p>Denediğin düzeyler · {levels.join(', ')}</p>}
    {guesses > 0 && <p>Tahmin olarak işaretlenen {guesses} yanıt düzey kanıtına eklenmedi.</p>}
    {repeated > 0 && <p>Daha önce gördüğün {repeated} soru seviye için yeni kanıt sayılmadı.</p>}
    {usesShortPlacement(track) && shortPlacementProgress(state, track).reason === 'insufficient' &&
      <p>Bu taramada düzeyi doğrulamak için yeterli yeni örnek birikmedi.</p>}
    <ul className="profile-assessment-skills">{coreSkills.map((skill) => {
      const samples = rows.filter(({ item }) => item.skill === skill)
      const passed = samples.filter(({ sample }) => sample.result === 'correct').length
      return <li key={skill}><strong>{skillLabels[skill]}</strong> · {samples.length ? `${passed} / ${samples.length} doğru` : 'Bu taramada sorulmadı'}</li>
    })}</ul>
    {position && <p><strong>Çalışma başlangıcı · {position.level}{position.source !== 'supported' && ' (geçici)'}</strong><br />{position.reason}</p>}
    {strengths.length > 0 && <p><strong>Doğru yanıtladığın konular</strong><br />{strengths.join(', ')}</p>}
    {gaps.length > 0 && <p><strong>Tekrar çalışabileceğin konular</strong><br />{gaps.join(', ')}</p>}
  </>
}

export function PlacementAnswers({ state, track, back }: { state: LearningState; track: PlacementTrack; back: () => void }) {
  const familiar = familiarPlacementItems(state, track)
  return <>
    <header className="page-heading learning-heading"><h1>Tarama yanıtlarım</h1></header>
    <button className="link-button" onClick={back}>Tarama sonucuna dön</button>
    <section className="surface section">{assessmentRows(track).map(({ item, sample }) => <article className="profile-answer" key={item.id}>
      <h2>{skillLabels[item.skill]} · {item.band} · {item.focus}</h2>
      {item.passage && <blockquote lang={state.profile.language}>{item.passage}</blockquote>}
      <p>{item.exercise?.prompt}</p>
      <p>Yanıtın · {sample.answer === undefined ? 'Yanıt kaydedilmedi' : answerText(sample.answer)}</p>
      {sample.result === 'review_required' && <p>İnceleme bekliyor.</p>}
      {item.exercise && <>
        {'accepted' in item.exercise && <p>Beklenen yanıt · {answerText(item.exercise.accepted)}</p>}
        {item.exercise.kind === 'open' && <p>Örnek yanıt · {item.exercise.sample}</p>}
        <p>{item.exercise.explanation}</p>
      </>}
      {familiar.has(item.id) && <small>Daha önceki bir taramada görüldü.</small>}
    </article>)}</section>
  </>
}

export function ProgressHistory({ state, course, now, timeZone, onResult, back }: {
  state: LearningState; course: Course; now: string; timeZone: string; onResult: (index: number) => void; back: () => void
}) {
  const [filter, setFilter] = useState<Skill | ''>('')
  const [page, setPage] = useState(0)
  const pageSize = 10
  const runs = progressPlacementRuns(state).map((track, index) => ({ track, index })).reverse()
  const records = filter ? skillProfile(state, course, now).find(({ skill }) => skill === filter)?.rows.slice().reverse() ?? [] : []
  const count = filter ? records.length : runs.length
  return <>
    <header className="page-heading learning-heading"><h1>Değerlendirme geçmişim</h1></header>
    <button className="link-button" onClick={back}>Gelişimime dön</button>
    <section className="surface section progress-history">
      <label>Kayıt türü <select value={filter} onChange={(event) => {
        setFilter(skillSchema.safeParse(event.target.value).data ?? '')
        setPage(0)
      }}>
        <option value="">Başlangıç taramaları</option>
        {skillSchema.options.map((skill) => <option key={skill} value={skill}>{skillLabels[skill]}</option>)}
      </select></label>
      {count === 0 && <p>Bu bölümde henüz kayıt yok.</p>}
      <ul>{filter ? records.slice(page * pageSize, (page + 1) * pageSize).map((row) => <li key={row.id}>
        <span>{row.label} · {row.result}{row.help && ` · ${row.help}`}</span><time>{shortDate(timeZone).format(new Date(row.at))}</time>
      </li>) : runs.slice(page * pageSize, (page + 1) * pageSize).map(({ track, index }) => <li key={index}>
        <span>{resultLine(track, timeZone)}</span>
        <button className="link-button" onClick={() => onResult(index)}>Sonucu aç</button>
      </li>)}</ul>
      {count > pageSize && <div className="button-row">
        <button className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button>
        <button className="secondary" disabled={(page + 1) * pageSize >= count} onClick={() => setPage(page + 1)}>Sonraki</button>
      </div>}
    </section>
  </>
}

const skillVerification: Record<Skill, string> = {
  vocabulary: 'Farklı bağlamlarda anlam ve yazılı hatırlama',
  grammar: 'Farklı cümlelerde tanıma ve yazılı kullanım',
  reading: 'Farklı metinlerde anlama ve çıkarım',
  listening: 'Yardımsız farklı kayıtlar',
  writing: 'İncelenmiş bağımsız metinler',
  speaking: 'Bağımsız konuşma örnekleri',
}

function skillReadout(skill: Skill, measured: ReturnType<typeof workingPlacement>['skills'][number] | undefined,
  latest: SkillRow | undefined) {
  const label = measured?.band ? `${measured.band} · ${measured.confidence === 'medium' ? 'Orta güven' : 'Düşük güven'}` :
    'Henüz doğrulanmadı'
  const source = measured?.band ? `Başlangıç taraması · ${measured.evidenceIds.length} bağımsız örnek` :
    latest ? `${latest.stage}${latest.help ? ` · ${latest.help}` : ''}` : 'Henüz kayıt yok'
  const needed = measured?.band ? 'Yeni bağlamda doğrulama' : skillVerification[skill]
  return { label, source, needed }
}

export function ProgressSkill({ state, course, now, skill, action, back, onReview }: {
  state: LearningState; course: Course; now: string; skill: Skill; action: ReactNode; back: () => void; onReview?: (attemptId: string) => void
}) {
  const position = workingPlacement(state)
  const measured = position.skills.find((row) => row.skill === skill)
  const recent = skillProfile(state, course, now).find((row) => row.skill === skill)?.latest ?? []
  const readout = skillReadout(skill, measured, recent.at(-1))
  const familiar = position.track && familiarPlacementItems(state, position.track)
  const strengths = position.track ? topicSummary(assessmentRows(position.track)
    .filter(({ item }) => item.skill === skill && !familiar?.has(item.id))).strengths : []
  const gaps = [...new Set(position.gaps.filter((item) => item.skill === skill).map(({ focus }) => focus))].slice(0, 3)
  const queue = new Map<string, typeof state.attempts>()
  if (onReview) for (const attempt of state.attempts.slice().reverse()) {
    if (attempt.evidence.skill !== skill || attempt.evidence.outcome !== 'review_required') continue
    const status = openReviewStatus(course, attempt, now)
    const rows = queue.get(status) ?? []
    rows.push(attempt)
    queue.set(status, rows)
  }
  const queuePriority = ['Yeniden doğrulama açık', 'Geri bildirim hazır · Revizyon öneriliyor']
  const queueOrder = (status: string) => queuePriority.includes(status) ? queuePriority.indexOf(status) : queuePriority.length
  return <>
    <header className="page-heading learning-heading"><h1>{skillLabels[skill]}</h1></header>
    <button className="link-button" onClick={back}>Gelişimime dön</button>
    <section className="surface section">
      <p><strong>{readout.label}</strong></p><p>Kanıt · {readout.source}</p><p>Gerekli doğrulama · {readout.needed}</p>
      {strengths.length > 0 && <p>Doğru yanıtladığın konular · {strengths.join(', ')}</p>}
      {gaps.length > 0 && <p>Pekiştirilecek konular · {gaps.join(', ')}</p>}
      {action}
    </section>
    {onReview && queue.size > 0 && <details className="surface section"><summary>Açık yanıtlarım</summary>
      {[...queue].sort(([first], [second]) => queueOrder(first) - queueOrder(second))
        .map(([status, rows]) => <details key={status} open={status === queuePriority[0] || undefined}>
          <summary>{status} · {rows.length}</summary>
          <ul>{rows.map((attempt) => <li key={attempt.id}>
            <button type="button" className="link-button" onClick={() => onReview(attempt.id)}>
              {attempt.openReview?.prompt ?? String(attempt.answer).slice(0, 100)}
            </button>
          </li>)}</ul>
        </details>)}
    </details>}
    {recent.length > 0 && <section className="section"><h2>Son çalışmalar</h2>
      <ul>{recent.slice().reverse().map((row) => <li key={row.id}>{row.label} · {row.result}{row.help && ` · ${row.help}`}</li>)}</ul>
    </section>}
  </>
}

export function SkillProfile({ state, course, plan, timeZone, onEdit, onSkill, onResult, onHistory, onStart,
  alternatives = [], actions, now = new Date().toISOString() }: {
  state: LearningState; course: Course; plan: StudyPlan; timeZone: string
  onEdit?: () => void; onSkill: (skill: Skill) => void; onResult: () => void; onHistory: () => void
  onStart?: (plan: StudyPlan) => void; alternatives?: StudyPlan[]; actions?: ReactNode; now?: string
}) {
  const position = workingPlacement(state)
  const evidence = skillProfile(state, course, now)
  const due = dueCards(state, now)
  const [showDue, setShowDue] = useState(false)
  const assessment = progressPlacementRuns(state).at(-1)
  const recommendations = [plan, ...alternatives].filter((task) => 'minutes' in task || task.kind === 'assessment_gap').slice(0, 3)
  return <>
    <header className="page-heading learning-heading"><div><h1>Gelişimim</h1>
      <p className="eyebrow progress-language">{languageLabels[course.language]}</p></div></header>
    <section className="surface progress-position" aria-label="Çalışma başlangıcı">
      <div><h2>Önerilen çalışma başlangıcı</h2><strong className="progress-level-value">{position.level}</strong>
        <p>{position.reason}</p>
        <small>{position.source === 'supported' ? 'Bağımsız örneklerle destekleniyor' : 'Geçici çalışma önerisi'}</small>
        {position.measured.proposal && position.measured.proposal !== position.level && <p>Üç becerinin ortak ölçüm düzeyi · {position.measured.proposal}</p>}
      </div>
      <dl><div><dt>Başlangıç tahmini</dt><dd>{state.profile.selfEstimateUnknown ? 'Belirtilmedi' : state.profile.estimate}</dd></div>
        <div><dt>Hedef seviyesi</dt><dd>{state.profile.target}</dd></div>
        {onEdit && <div><button className="link-button" onClick={onEdit}>Hedef ve beceri önceliklerini düzenle</button></div>}
      </dl>
    </section>
    <section className="section progress-overview">
      <h2>Becerilerim</h2>
      <div className="skill-grid">{skillSchema.options.map((skill) => {
        const measured = position.skills.find((row) => row.skill === skill)
        const readout = skillReadout(skill, measured, evidence.find((row) => row.skill === skill)?.latest.at(-1))
        return <button className="surface skill-card progress-skill-link" key={skill} onClick={() => onSkill(skill)}>
          <span><LearningIcon name={skill} />{skillLabels[skill]}</span>
          <small>{readout.label}</small><small>{readout.source}</small><small>{readout.needed}</small>
        </button>
      })}</div>
    </section>
    <section className="section progress-metrics" aria-label="Çalışma ve tekrar">
      <div>Kaydedilen etkinlik <strong>{state.activity.length}</strong></div>
      {due.length > 0 && <details open={showDue} onToggle={(event) => setShowDue(event.currentTarget.open)}>
        <summary>Tekrar bekleyen {due.length} ifade</summary>
        {showDue && <ul>{due.map((id) => <li key={id}>{vocabularyIndex(course).get(id)?.card.term ?? 'Kelime tekrarı'}</li>)}</ul>}
      </details>}
    </section>
    <section className="section progress-route">
      <h2>Sıradaki çalışmalar</h2>
      {recommendations.length ? <div className="progress-recommendations">{recommendations.map((task, index) => {
        const lesson = 'lessonId' in task ? course.unit.lessons.find(({ id }) => id === task.lessonId) : undefined
        return <article className="surface" key={index}><h3>{lesson?.title ?? activityLabel(task)}</h3>
          <small>{skillLabels[studySkill(task)]}{'minutes' in task && ` · ${task.minutes} dk`}</small><p>{task.reason}</p>
          {onStart && <button className={index === 0 ? 'primary' : 'secondary'} onClick={() => onStart(task)}>Çalışmayı aç</button>}
        </article>
      })}</div> : <p>{plan.reason}</p>}
    </section>
    <section className="surface section progress-assessment">
      <h2>Son taramam</h2>
      {assessment ? <p>{resultLine(assessment, timeZone)}</p> : <p>Tarama özeti henüz yok.</p>}
      <div className="button-row">
        {assessment && <button className="secondary" onClick={onResult}>Tarama sonucunu aç</button>}
        <button className="link-button" onClick={onHistory}>Değerlendirme geçmişim</button>
        {actions}
      </div>
    </section>
  </>
}
