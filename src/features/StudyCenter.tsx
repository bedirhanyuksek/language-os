import type { SpeakingContext } from '../content/assessment/speaking-practice'
import { speakingOptions } from '../domain/speaking-plan'
import { useMemo, useRef, useState } from 'react'
import type { Course } from '../content/schema'
import { levelSchema, type CEFRLevel, type Skill, type StudyPlan } from '../domain/model'
import { buildStudyCenter, centerActivityLabel, centerBudgets, type CenterBudget } from '../domain/study-center'
import type { LearningState } from '../domain/state'
import { languageLabels } from './labels'
import { LearningIcon } from './LearningIcon'

const skillNames = {
  vocabulary: 'Kelime', grammar: 'Gramer', speaking: 'Konuşma',
  listening: 'Dinleme', writing: 'Yazma', reading: 'Okuma',
} satisfies Record<Skill, string>
const skills = Object.keys(skillNames) as Skill[]
const pageSize = 6
type Option = ReturnType<typeof buildStudyCenter>['options'][number]

export type CenterSelection = {
  view: 'start' | 'recommended' | 'skill' | 'topic'; skill: Skill; level: CEFRLevel
  group: string; query: string; page: number; minutes: CenterBudget; topicId?: string; activityId?: string
}

export function initialCenterSelection(profile: LearningState['profile']): CenterSelection {
  return { view: 'start', skill: 'vocabulary', level: profile.selfEstimateUnknown ? 'A1' : profile.estimate,
    group: '', query: '', page: 0, minutes: 10 }
}

function studyPurpose(option: Option) {
  const { plan } = option
  if (plan.kind === 'review' || (plan.kind === 'pedagogy' && plan.phase === 'delayed')) return 'Tekrar'
  if (option.reason.startsWith('Bu konudaki son yanıtlardan') || (plan.kind === 'pedagogy' && plan.phase === 'foundation')) {
    return 'Eksik konu'
  }
  return plan.kind === 'lesson' || plan.kind === 'vocabulary' || (plan.kind === 'pedagogy' && plan.phase === 'vocabulary')
    ? 'Yeni öğrenme' : 'Pratik'
}

function optionTitle(option: Option) {
  return option.plan.kind === 'vocabulary' ? 'Yeni kelimeler' : option.title
}

export function StudyCenter({ course, state, now, timeZone, selection, onSelection, onStart }: {
  course: Course; state: LearningState; now: string; timeZone: string; selection: CenterSelection
  onSelection: (patch: Partial<CenterSelection>) => void
  onStart: (plan: StudyPlan) => void
}) {
  const { view, skill, level, group, query, page, minutes, topicId, activityId } = selection
  const heading = useRef<HTMLHeadingElement>(null)
  const chooser = useRef<HTMLButtonElement>(null)
  const [speechContext, setSpeechContext] = useState<SpeakingContext>('social')
  const [historyLimit, setHistoryLimit] = useState(pageSize)
  const maxBudget = centerBudgets[centerBudgets.length - 1]
  // Browse the activities the existing planner can fit, then resolve the same activity at the chosen duration.
  const browse = useMemo(() => view === 'start' ? undefined : buildStudyCenter(state, course, now, timeZone, maxBudget),
    [state, course, now, timeZone, maxBudget, view])
  const current = useMemo(() => activityId && minutes !== maxBudget ? buildStudyCenter(state, course, now, timeZone, minutes) : browse,
    [state, course, now, timeZone, minutes, maxBudget, activityId, browse])
  const selected = activityId ? browse?.options.find(({ id }) => id === activityId) : undefined
  const ready = selected && current?.options.find(({ id }) => id === activityId)
  const bandTopics = browse?.topics.filter((topic) => topic.level === level) ?? []
  const groups = [...new Set(bandTopics.map((topic) => topic.group))].sort()
  const search = query.trim().toLocaleLowerCase('tr')
  const topics = bandTopics.filter((topic) => (!topicId || topic.id === topicId) && (!group || topic.group === group) &&
    (!search || `${topic.title} ${topic.description}`.toLocaleLowerCase('tr').includes(search)))
  const options = (browse?.options ?? []).filter((option) => view === 'skill' ? option.skills.includes(skill) :
    view === 'recommended' && ['Eksik konu', 'Tekrar'].includes(studyPurpose(option)))
  const speakable = view === 'skill' && skill === 'speaking' ? speakingOptions(state, course, maxBudget) : []
  const speechPanel = speakable.length > 0
  const speech = speakable.filter(({ entry }) => entry.context === speechContext && entry.minutes <= minutes)
  const count = view === 'topic' ? topics.length : options.length
  const lastPage = Math.max(0, Math.ceil(count / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const first = currentPage * pageSize

  function goTo(patch: Partial<CenterSelection>, focus: 'heading' | 'chooser' = 'heading') {
    onSelection(patch)
    requestAnimationFrame(() => (focus === 'heading' ? heading : chooser).current?.focus())
  }

  function renderChoice(option: Option, inTopic = false) {
    const label = centerActivityLabel(option.plan, course)
    const title = inTopic ? ({
      lesson: 'Dersi çalış', practice: 'Alıştırma yap', review: 'Tekrar et', vocabulary: 'Yeni kelimeler', speaking: 'Konuşma provası', 'listening-practice': 'Kayıttan anlama çalışması',
      pedagogy: option.plan.kind === 'pedagogy' ? ({
        foundation: 'Önceki konuyu çalış', vocabulary: 'Kelimeleri öğren', transfer: 'Yeni bir örnek dene',
        delayed: 'Öğrendiklerini hatırla', reading: 'Okuma', listening: label === 'Metin provası' ? 'Metin provası' : 'Dinleme',
        revision: 'Yazını gözden geçir',
      })[option.plan.phase] : label,
    })[option.plan.kind] : optionTitle(option)
    return <li key={option.id}>
      <button className="center-option" onClick={() => goTo({ activityId: option.id })}>
        <span><strong>{title}</strong><small>{studyPurpose(option)}{label === 'Metin provası' && !inTopic ? ' · Metin provası' : ''}</small></span>
        <span aria-hidden="true">›</span>
      </button>
    </li>
  }

  return <div className="study-center">
    <header className="page-heading learning-heading"><div>
      <h1>Çalışma Merkezi</h1>
      <p>{languageLabels[course.language]} · Ek çalışma</p>
    </div></header>
    <div className="center-layout">
      <section className="center-chooser" aria-labelledby="work-choice-title">
        <div className="center-chooser-heading">
          <h2 id="work-choice-title">Ne çalışmak istersin?</h2>
          <button className="link-button center-topic-link" aria-pressed={view === 'topic'}
            onClick={() => goTo({ view: 'topic', page: 0, activityId: undefined })}><LearningIcon name="path" />Konu bul</button>
        </div>
        <div className="center-choice-grid">
          <button ref={chooser} className="center-option center-recommended" aria-pressed={view === 'recommended'}
            onClick={() => goTo({ view: 'recommended', page: 0, activityId: undefined })}>
            <LearningIcon name="target" /><strong>Eksiklerimi çalış</strong>
          </button>
          {skills.map((id) => <button key={id} className="center-option" aria-pressed={view === 'skill' && skill === id}
            onClick={() => goTo({ view: 'skill', skill: id, page: 0, activityId: undefined })}>
            <LearningIcon name={id} /><strong>{skillNames[id]}</strong>
          </button>)}
        </div>
      </section>
      {view !== 'start' && <div className="surface center-panel">
        <div className="center-panel-heading">
          <h2 ref={heading} tabIndex={-1} id="center-step-title">
            {selected ? optionTitle(selected) : view === 'skill' ? skillNames[skill] :
              view === 'recommended' ? 'Eksiklerimi çalış' : 'Konuya göre çalışma'}
          </h2>
          <button className="link-button center-back" onClick={() => selected
            ? goTo({ activityId: undefined })
            : goTo({ view: 'start', activityId: undefined }, 'chooser')}>
            <span aria-hidden="true">‹</span> {selected ? 'Etkinliklere dön' : 'Başka çalışma seç'}
          </button>
        </div>
        {selected ? <section className="center-step" aria-labelledby="center-step-title">
          <fieldset className="center-duration">
            <legend>Ek çalışma süresi</legend>
            <div>{centerBudgets.map((budget) => <label key={budget}>
              <input type="radio" name="extra-duration" checked={minutes === budget} onChange={() => onSelection({ minutes: budget })} />
              {budget} dk
            </label>)}</div>
          </fieldset>
          <div className="center-start">
            {ready ? <p role="status">Yaklaşık {ready.plan.minutes} dk</p> : <p role="status">Bu süreye sığmıyor veya şu anda açık değil.</p>}
            <button className="primary" disabled={!ready} onClick={() => {
              if (!ready) return
              onSelection({ activityId: undefined })
              onStart(ready.plan)
            }}><LearningIcon name="play" />Başla</button>
          </div>
          <details><summary>Detaylar</summary>
            <p>{centerActivityLabel(selected.plan, course)}</p>
            <p>{selected.reason}</p>
            {selected.plan.kind === 'speaking' && <p>Konuşma provası. Kanıt için gözden geçirilmiş bir rapor gerekir.</p>}
            {selected.skills.includes('writing') && <p>Açık yanıtlar inceleme için kaydedilir.</p>}
            {centerActivityLabel(selected.plan, course) === 'Metin provası' && <p>Diyalog metniyle çalışılır. Dinleme sonucu kaydedilmez.</p>}
          </details>
        </section> : <section className="center-step" aria-labelledby="center-step-title">
          {view === 'topic' && (topicId ? <button className="link-button"
            onClick={() => onSelection({ topicId: undefined, page: 0 })}>Gruptaki tüm konuları göster</button>
            : <div className="field-grid center-topic-filters">
              <label>Seviye<select value={level} onChange={(event) => onSelection({ level: event.target.value as CEFRLevel, group: '', page: 0 })}>
                {levelSchema.options.map((band) => <option key={band}>{band}</option>)}
              </select></label>
              <label>Konu grubu<select value={group} onChange={(event) => onSelection({ group: event.target.value, page: 0 })}>
                <option value="">Tüm gruplar</option>
                {groups.map((name) => <option key={name}>{name}</option>)}
              </select></label>
              <label>Konu ara<input type="search" value={query} onChange={(event) => onSelection({ query: event.target.value, page: 0 })} /></label>
            </div>)}
          {speechPanel && <section className="section" aria-label="Etkileşimli konuşma görevleri">
            <div className="field-grid center-topic-filters">
              <label>Konuşma bağlamı<select value={speechContext} onChange={(event) => setSpeechContext(event.target.value as SpeakingContext)}>
                <option value="social">Günlük ve sosyal</option><option value="professional">Profesyonel ve hizmet</option>
              </select></label>
              <label>Konuşma süresi<select value={minutes} onChange={(event) => onSelection({ minutes: Number(event.target.value) as CenterBudget })}>
                {centerBudgets.map((budget) => <option key={budget} value={budget}>{budget} dk</option>)}
              </select></label>
            </div>
            {speech.length ? <ul className="center-list">{speech.map(({ entry, lesson, plan }) => <li key={entry.id}>
              <button className="center-option" onClick={() => onStart(plan)}>
                <span><strong>{entry.title}</strong><small>{lesson.objective.level} · {entry.minutes} dk · {plan.reason}</small></span>
              </button>
            </li>)}</ul> : <p>Bu bağlamda seçtiğin süreye sığan konuşma görevi yok.</p>}
          </section>}
          {!count && !speechPanel && <p role="status">{view === 'topic' ? 'Bu seçimle eşleşen konu yok.' :
            view === 'skill' ? 'Bu beceride şu anda açılabilecek etkinlik yok.' : 'Şu anda bekleyen tekrar veya eksik konu yok.'}</p>}
          {view === 'topic' ? topics.slice(first, first + pageSize).map((topic) => <article className="center-topic" key={topic.id}>
            <h3>{topic.title}</h3>
            {topic.unavailable ? <p>{topic.unavailable}</p> : <ul className="center-list">{topic.options.map((option) => renderChoice(option, true))}</ul>}
          </article>) : <ul className="center-list">{options.slice(first, first + pageSize).map((option) => renderChoice(option))}</ul>}
          {count > pageSize && <div className="button-row">
            <button className="link-button" disabled={currentPage === 0} onClick={() => goTo({ page: currentPage - 1 })}>Önceki</button>
            <button className="link-button" disabled={currentPage >= lastPage} onClick={() => goTo({ page: currentPage + 1 })}>Sonraki</button>
            <span>{first + 1}–{Math.min(count, first + pageSize)} / {count}</span>
          </div>}
        </section>}
      </div>}
    </div>
    {state.activity.some(({ extraDay, minutes }) => extraDay && minutes > 0) && <details className="section">
      <summary>Ek çalışma geçmişi</summary>
      <CenterHistory state={state} course={course} now={now} timeZone={timeZone} limit={historyLimit}
        existing={browse?.history} onMore={() => setHistoryLimit(historyLimit + pageSize)} />
    </details>}
  </div>
}

function CenterHistory({ state, course, now, timeZone, limit, existing, onMore }: {
  state: LearningState; course: Course; now: string; timeZone: string; limit: number; existing?: ReturnType<typeof buildStudyCenter>['history']; onMore: () => void
}) {
  // The selector already maps activity IDs to user-facing titles.
  const history = useMemo(() => existing ?? buildStudyCenter(state, course, now, timeZone, 5).history, [existing, state, course, now, timeZone])
  const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone })
  return <>
    <ul>{history.slice(0, limit).map((item) => <li key={item.id}>
      <strong>{item.title}</strong> · {date.format(new Date(item.at))} · {item.minutes} dk tahmini
      {item.elapsedSeconds !== undefined && ` · Ölçülen ${Math.floor(item.elapsedSeconds / 60)} dk ${item.elapsedSeconds % 60} sn`}
    </li>)}</ul>
    {history.length > limit && <button className="link-button" onClick={onMore}>Daha fazla göster</button>}
  </>
}
