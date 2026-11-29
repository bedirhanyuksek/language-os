import { useMemo, useState } from 'react'
import type { Course } from '../content/schema'
import { levelSchema, type CEFRLevel, type Skill, type StudyPlan } from '../domain/model'
import { buildStudyCenter, centerActivityLabel, centerBudgets, type CenterBudget } from '../domain/study-center'
import type { LearningState } from '../domain/state'
import { languageLabels, skillLabels } from './labels'

const skills: Skill[] = ['vocabulary', 'grammar', 'reading', 'listening', 'writing', 'speaking']
const views = [
  { id: 'recommended', label: 'Önerilen çalışmalar' },
  { id: 'skill', label: 'Beceriye göre çalışma' },
  { id: 'topic', label: 'Konuya göre çalışma' },
] as const
const pageSize = 6

export function StudyCenter({ course, state, now, timeZone, minutes, onMinutes, onStart }: {
  course: Course; state: LearningState; now: string; timeZone: string; minutes: CenterBudget
  onMinutes: (minutes: CenterBudget) => void
  onStart: (plan: StudyPlan) => void
}) {
  const [view, setView] = useState<typeof views[number]['id']>('recommended')
  const [skill, setSkill] = useState<Skill>('vocabulary')
  const [level, setLevel] = useState<CEFRLevel>(state.profile.selfEstimateUnknown ? 'A1' : state.profile.estimate)
  const [group, setGroup] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [historyLimit, setHistoryLimit] = useState(pageSize)
  const center = useMemo(() => buildStudyCenter(state, course, now, timeZone, minutes), [state, course, now, timeZone, minutes])
  const bandTopics = center.topics.filter((topic) => topic.level === level)
  const groups = [...new Set(bandTopics.map((topic) => topic.group))].sort()
  const search = query.trim().toLocaleLowerCase('tr')
  const topics = bandTopics.filter((topic) => (!group || topic.group === group) &&
    (!search || `${topic.title} ${topic.description}`.toLocaleLowerCase('tr').includes(search)))
  const options = view === 'skill' ? center.options.filter((option) => option.skills.includes(skill)) : center.options
  const alternatives = center.options.filter((option) => option.plan.minutes <= minutes)
  const fallback = alternatives.reduce<typeof alternatives[number] | undefined>((shortest, next) =>
    !shortest || next.plan.minutes < shortest.plan.minutes ? next : shortest, undefined)
  const visibleHistory = center.history.slice(0, historyLimit)

  function renderOption(option: typeof center.options[number], heading = true) {
    const label = centerActivityLabel(option.plan, course)
    return <div className={heading ? 'surface study-center-option' : 'study-center-action'} key={option.id}>
      {heading && <h3>{option.title}</h3>}
      <p>{label} · Yaklaşık {option.plan.minutes} dk</p>
      <p>{option.reason}</p>
      {option.plan.kind === 'speaking' && <p>Konuşma provası. Kanıt için gözden geçirilmiş bir rapor gerekir.</p>}
      {option.skills.includes('writing') && <p>Açık yanıtlar inceleme için kaydedilir.</p>}
      {label === 'Metin provası' && <p>Diyalog metniyle çalışılır. Dinleme sonucu kaydedilmez.</p>}
      <button className="primary" onClick={() => onStart(option.plan)} aria-label={`Başla · ${option.title} · ${label}`}>Başla</button>
    </div>
  }

  const count = view === 'topic' ? topics.length : options.length
  const currentPage = Math.min(page, Math.max(0, Math.ceil(count / pageSize) - 1))
  const first = currentPage * pageSize
  return <div className="study-center">
    <header className="page-heading"><div>
      <p className="eyebrow">{languageLabels[course.language]} · Hedef {state.profile.target}</p>
      <h1>Çalışma Merkezi</h1>
      <p>Bir etkinlik seç ve kendi hızında çalış. Ek çalışma günlük hedefinden ayrı kaydedilir.</p>
    </div></header>
    <section className="surface" aria-label="Ek çalışma ayarları">
      <label className="study-center-field">Ek çalışma süresi
        <select value={minutes} onChange={(event) => { onMinutes(Number(event.target.value) as CenterBudget); setPage(0) }}>
          {centerBudgets.map((budget) => <option key={budget} value={budget}>{budget} dakika</option>)}
        </select>
      </label>
      <div className="button-row" aria-label="Çalışma türü">
        {views.map(({ id, label }) => <button key={id} className={view === id ? 'primary' : 'secondary'}
          aria-pressed={view === id} onClick={() => { setView(id); setPage(0) }}>{label}</button>)}
      </div>
    </section>
    <section className="section" aria-labelledby="center-options">
      <h2 id="center-options">{views.find(({ id }) => id === view)!.label}</h2>
      {view === 'skill' && <div className="button-row" aria-label="Beceriler">
        {skills.map((id) => <button className={skill === id ? 'primary' : 'secondary'} key={id} aria-pressed={skill === id}
          onClick={() => { setSkill(id); setPage(0) }}>{skillLabels[id]}</button>)}
      </div>}
      {view === 'topic' && <div className="field-grid section">
        <label>Seviye<select value={level} onChange={(event) => { setLevel(event.target.value as CEFRLevel); setGroup(''); setPage(0) }}>
          {levelSchema.options.map((band) => <option key={band}>{band}</option>)}
        </select></label>
        <label>Konu grubu<select value={group} onChange={(event) => { setGroup(event.target.value); setPage(0) }}>
          <option value="">Tüm gruplar</option>
          {groups.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <label>Konu ara<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0) }} /></label>
      </div>}
      {!count && <div className="surface section" role="status">
        <p>{view === 'topic' ? 'Bu filtrelerle eşleşen yayımlanmış konu yok.' :
          view === 'skill' ? `Bu beceride şu anda ${minutes} dakikaya sığan veya ön koşulları tamamlanmış bir etkinlik yok.` :
            'Şu anda bu süreye sığan ve açılmış bir etkinlik yok. Ön koşullarını veya tekrar zamanlarını günlük plandan görebilirsin.'}</p>
        {view === 'skill' && skill === 'listening' && <p>Yazılı diyaloglar konu altında metin provası olarak görünür.</p>}
        {view !== 'recommended' && fallback && <>
          <p>Bu süreye sığan başka bir çalışma</p>
          {renderOption(fallback)}
        </>}
      </div>}
      {view === 'topic' ? <div className="study-center-grid section">
        {topics.slice(first, first + pageSize).map((topic) => <article className="surface study-center-option" key={topic.id}>
          <p className="eyebrow">{topic.level} · {topic.group}</p><h3>{topic.title}</h3><p>{topic.description}</p>
          {topic.unavailable ? <p>{topic.unavailable}</p> : topic.options.map((option) => renderOption(option, false))}
        </article>)}
      </div> : <div className="study-center-grid section">{options.slice(first, first + pageSize).map((option) => renderOption(option))}</div>}
      {count > pageSize && <div className="button-row">
        <button className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Önceki</button>
        <button className="secondary" disabled={first + pageSize >= count} onClick={() => setPage(currentPage + 1)}>Sonraki</button>
        <span>{first + 1}–{Math.min(count, first + pageSize)} / {count}</span>
      </div>}
    </section>
    <details className="surface section">
      <summary>Ek çalışma geçmişi</summary>
      {visibleHistory.length === 0 ? <p>Henüz tamamlanan ek çalışma yok.</p> :
        <ul>{visibleHistory.map((item) => <li key={item.id}>
          <strong>{item.title}</strong> · {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone }).format(new Date(item.at))} · {item.minutes} dk tahmini
          {item.elapsedSeconds !== undefined && ` · Ölçülen ${Math.floor(item.elapsedSeconds / 60)} dk ${item.elapsedSeconds % 60} sn`}
        </li>)}</ul>}
      {visibleHistory.length < center.history.length && <button className="secondary" onClick={() => setHistoryLimit(historyLimit + pageSize)}>Daha fazla göster</button>}
    </details>
  </div>
}
