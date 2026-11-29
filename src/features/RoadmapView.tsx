import { useMemo, useRef, useState } from 'react'
import type { Course } from '../content/schema'
import type { CEFRLevel, StudyPlan } from '../domain/model'
import { hasPendingDelayedReview, phaseTasks } from '../domain/pedagogy'
import { masteryFor } from '../domain/progress'
import { buildRoadmap, type RoadmapEstimate, type RoadmapLesson } from '../domain/roadmap'
import { buildStudyCenter, type CenterBudget } from '../domain/study-center'
import type { LearningState } from '../domain/state'
import { languageLabels } from './labels'
import { LearningIcon } from './LearningIcon'

type Topic = ReturnType<typeof buildStudyCenter>['topics'][number]
const pageSize = 6

export function RoadmapView({ state, course, plan, now, timeZone, minutes, onToday, onTopic }: {
  state: LearningState; course: Course; plan: StudyPlan; now: string; timeZone: string; minutes: CenterBudget
  onToday: () => void; onTopic: (topic: Topic) => void
}) {
  const focusLessonId = 'lessonId' in plan ? plan.lessonId : undefined
  const roadmap = useMemo(() => buildRoadmap(state, course, focusLessonId), [state, course, focusLessonId])
  const center = useMemo(() => buildStudyCenter(state, course, now, timeZone, minutes), [state, course, now, timeZone, minutes])
  const initialLevel = roadmap.current?.level ?? roadmap.levels.find(({ published }) => published)?.level ?? 'A1'
  const [level, setLevel] = useState<CEFRLevel>(initialLevel)
  const [group, setGroup] = useState('')
  const [page, setPage] = useState(0)
  const groupHeading = useRef<HTMLHeadingElement>(null)
  const groupControls = useRef<HTMLDivElement>(null)
  const band = roadmap.levels.find((entry) => entry.level === level)!
  const topics = center.topics.filter((topic) => topic.level === level)
  const groups = [...new Set(topics.map((topic) => topic.group))].sort((a, b) => a.localeCompare(b, 'tr'))
  const selected = topics.filter((topic) => topic.group === group)
  const offset = page * pageSize
  function openGroup(name: string) {
    setGroup(name)
    setPage(0)
    requestAnimationFrame(() => groupHeading.current?.focus())
  }
  function backToGroups() {
    setGroup('')
    setPage(0)
    requestAnimationFrame(() => [...(groupControls.current?.querySelectorAll('button') ?? [])]
      .find((button) => button.getAttribute('aria-label') === group)?.focus())
  }

  return <div className="roadmap">
    <header className="page-heading learning-heading"><div>
      <h1>Öğrenme Yolum</h1>
      <p>{languageLabels[course.language]} · Hedefin {state.profile.target}</p>
    </div></header>
    <section className="section" aria-labelledby="roadmap-levels">
      <h2 id="roadmap-levels">Seviyeler ve konular</h2>
      <div className="learning-choices roadmap-bands" role="group" aria-label="Seviyeler">
        {roadmap.levels.map((entry) => <button key={entry.level}
          className="learning-choice" aria-pressed={entry.level === level}
          onClick={() => { setLevel(entry.level); setGroup(''); setPage(0) }}>{entry.level}</button>)}
      </div>
      <p>{band.published ? `${band.completed} / ${band.published} dersin hedefi tamamlandı.` : 'Bu seviyede ders henüz yayımlanmadı.'}</p>
      {!group && groups.length > 0 && <div className="roadmap-groups" ref={groupControls} role="group" aria-label="Konu grupları">
        {groups.map((name, index) => {
          const cluster = topics.filter((topic) => topic.group === name)
          const available = cluster.filter((topic) => topic.options.length).length
          const completed = cluster.filter((topic) => roadmap.byId.get(topic.id)?.status === 'completed').length
          const current = cluster.some((topic) => topic.id === roadmap.current?.id)
          const locked = cluster.every((topic) => roadmap.byId.get(topic.id)?.status === 'locked')
          return <button key={name} className="surface roadmap-group" data-current={current} aria-label={name}
            aria-describedby={`roadmap-count-${index}`} onClick={() => openGroup(name)}>
            <span className="roadmap-group-icon"><LearningIcon name={completed === cluster.length ? 'check' : current ? 'play' : locked ? 'locked' : 'path'} /></span>
            <span className="roadmap-group-title">
              <span className="roadmap-group-name"><strong>{name}</strong>
                {current && <span className="roadmap-active-label">Güncel</span>}
              </span>
              <small id={`roadmap-count-${index}`}>
                {current && <span className="visually-hidden">Güncel konu grubu</span>}
                <span>{completed} / {cluster.length} dersin hedefi tamamlandı</span>
                {available > 0 && <span>{available} konuda çalışma seçeneği var</span>}
                {!current && locked && <span>Ön koşul gerekli</span>}
              </small>
              <progress aria-hidden="true" value={completed} max={cluster.length} />
            </span>
            <LearningIcon name="arrow" />
          </button>
        })}
      </div>}
      {group && <section className="roadmap-group-panel" aria-labelledby="roadmap-group">
        <div className="roadmap-group-heading">
          <button className="link-button" onClick={backToGroups}><span aria-hidden="true">‹</span> Gruplara dön</button>
          <h3 id="roadmap-group" ref={groupHeading} tabIndex={-1}>{group}</h3>
        </div>
        <ol className="roadmap-lessons">
          {selected.slice(offset, offset + pageSize).map((topic) => {
            const lesson = course.unit.lessons.find(({ id }) => id === topic.id)!
            const row = roadmap.byId.get(topic.id)!
            const mastery = masteryFor(state, lesson).status
            const eligible = topic.options.length > 0
            const due = phaseTasks(state, lesson, 'delayed', now).length > 0
            const waiting = !due && hasPendingDelayedReview(state, lesson, now)
            const status = mastery === 'retained' ? 'Gecikmeli tekrar başarılı' :
              mastery === 'ready' ? 'Ders hedefi tamamlandı' : eligible ?
                (row.status === 'in_progress' ? 'Devam ediyor' : 'Çalışmaya açık') : waiting ? 'Tekrar zamanı bekleniyor' :
                  row.status === 'locked' ? 'Ön koşul bekleniyor' : 'Şu an çalışma yok'
            const current = topic.id === roadmap.current?.id
            return <li key={topic.id} className={`roadmap-lesson roadmap-${row.status}`} aria-current={current ? 'step' : undefined}>
              <div className="roadmap-lesson-copy">
                <p className="roadmap-title">{topic.title}</p>
                <div className="roadmap-lesson-meta">
                  <span className="learning-chip">{status}</span>
                  {current && <span className="learning-chip learning-chip-observed">Buradasın</span>}
                </div>
                {(waiting || due) && <p className="roadmap-note">{due ? 'Gecikmeli kontrolün zamanı geldi' : 'Gecikmeli kontrol bekleniyor'}</p>}
                <p className="roadmap-note">{topic.unavailable ?? topic.description}</p>
              </div>
              {eligible && <button className="link-button" onClick={() => onTopic(topic)}
                aria-label={`Bu konuda çalış · ${topic.title}`}>Bu konuda çalış <span aria-hidden="true">↗</span></button>}
            </li>
          })}
        </ol>
        {selected.length > pageSize && <div className="button-row">
          <button className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button>
          <button className="secondary" disabled={offset + pageSize >= selected.length}
            onClick={() => setPage(page + 1)}>Sonraki</button>
          <span>{offset + 1}–{Math.min(offset + pageSize, selected.length)} / {selected.length}</span>
        </div>}
      </section>}
    </section>
    <section className="roadmap-position surface section" aria-label="Rotadaki yerin">
      <div><h2>{focusLessonId ? 'Bugünkü ders' : 'Rotadaki yerin'}</h2>
        <p>{roadmap.current?.title ?? 'Yayımlanan rotada başlanabilecek yeni ders yok.'}</p>
        <button className="link-button" onClick={onToday}>Bugünkü plana dön <span aria-hidden="true">↗</span></button>
      </div>
      <div><h2>Rotada sırada</h2><p>{roadmap.next?.title ?? 'Yayımlanan rotada başka ders görünmüyor.'}</p>
        {roadmap.next?.status === 'locked' && <p className="roadmap-note">Ön koşullar tamamlandığında açılacak.</p>}
      </div>
    </section>
    <details className="surface section">
      <summary>Çalışma hızına göre rota tahmini</summary>
      <p>Günde {state.profile.minutes} dk × haftada {roadmap.studyDays} seçili çalışma günü = {roadmap.weeklyMinutes} dk/hafta.</p>
      <p className="roadmap-note">Bu tahmin derslerin kalan sürelerini ve ön koşulları kullanır. Tekrarlar, onarım ve gecikmeli kontrol bekleme süresi tahmine dahil değildir.</p>
      <div className="roadmap-estimates">
        <Estimate title="Bu hafta" estimate={roadmap.week} byId={roadmap.byId} />
        <Estimate title="Önümüzdeki 4 hafta" estimate={roadmap.fourWeeks} byId={roadmap.byId} />
      </div>
    </details>
  </div>
}

function Estimate({ title, estimate, byId }: { title: string; estimate: RoadmapEstimate; byId: Map<string, RoadmapLesson> }) {
  return <article className="surface roadmap-estimate">
    <h3>{title}</h3><p className="roadmap-capacity">{estimate.budgetMinutes} dk</p>
    <p>{estimate.lessonIds.length} dersin kalan çalışması bu süreye sığıyor.</p>
    {estimate.lessonIds.length > 0 && <details><summary>Tahmini ders sırası</summary>
      <ol>{estimate.lessonIds.map((id) => <li key={id}>{byId.get(id)!.title}</li>)}</ol>
    </details>}
    {estimate.partial && <p className="roadmap-note">Ayrıca “{byId.get(estimate.partial.lessonId)!.title}” dersine {estimate.partial.minutes} dk ayırabilirsin;
      kalan çalışma sonraki haftaya taşınır.</p>}
    {estimate.usedMinutes < estimate.budgetMinutes && <p className="roadmap-note">Hedefine kadar yayımlanan dersler için kalan çalışma {estimate.usedMinutes} dk.
      Artan zamanı tekrarlar için kullanabilirsin.</p>}
  </article>
}
