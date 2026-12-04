import { activityLabels, contextActivityOf } from '../content/exercise-schema'
import { ContextSources, SourceSynthesisAnswer } from './ContextExercise'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { Exercise } from '../content/schema'
import { answerSchema, type Answer, type Language } from '../domain/model'
import { useStudySession } from './study-session-context'
import type { ExerciseTask } from '../domain/progress'
import { TextAnswer } from './TextAnswer'

const useNotes: Record<string, string> = {
  'en.pool-wave2-b1.advice.card.use': 'Tavsiyeyi kimin istediğini ve konuyu belirt. Could you give me some advice about choosing a course? doğal bir seçenektir. Advice sayılamaz, bu yüzden some advice kullanılır.',
  'en.pool-wave2-b1.assignment.card.use': 'Ödevin bireysel olup olmadığını Is this an individual assignment? diye sorabilirsin. Başka bir seçenek Should I do this assignment on my own? olur.',
}

export function OpenAnswerGuidance({ exercise }: { exercise: Extract<Exercise, { kind: 'open' }> }) {
  return <>
    <p className="expected"><strong>Örnek yanıt</strong> {exercise.sample}</p>
    <p>Metnin kaydedildi. Anlamı ve doğallığı otomatik puanlanmadı.</p>
    <p>{useNotes[exercise.id] ?? 'Örneğe bakıp istenen bilgiyi aktardığını ve kullandığın ifadenin bağlama uyduğunu kontrol et.'} Sonraki çalışmaya geçebilirsin.</p>
  </>
}

function ExerciseInput({ exercise, language, answer, change }: {
  exercise: Exercise
  language: Language
  answer: Answer | undefined
  change: (answer: Answer) => void
}) {
  const activity = contextActivityOf(exercise)
  const selection = Array.isArray(answer) ? answer : []
  const text = typeof answer === 'string' ? answer : ''
  switch (exercise.kind) {
    case 'single':
    case 'multiple':
      return <div className="options">
        {exercise.options.map((option) => <label key={option}>
          <input type={exercise.kind === 'single' ? 'radio' : 'checkbox'} name={exercise.id}
            checked={exercise.kind === 'single' ? text === option : selection.includes(option)}
            onChange={(event) => change(exercise.kind === 'single' ? option
              : event.target.checked ? [...selection, option] : selection.filter((value) => value !== option))} />
          <span>{option}</span>
        </label>)}
      </div>
    case 'matching':
      return <div className="matching">{exercise.prompts.map((prompt, index) => <label key={prompt}>
        <span lang={language}>{prompt}</span>
        <select required aria-label={prompt} value={selection[index] ?? ''}
          onChange={(event) => change(exercise.prompts.map((_, slot) => slot === index ? event.target.value : selection[slot] ?? ''))}>
          <option value="">Bir anlam seç</option>
          {exercise.options.map((option) => <option key={option} disabled={selection.includes(option) && selection[index] !== option}>{option}</option>)}
        </select>
      </label>)}</div>
    case 'sentence_order':
    case 'word_order':
      return <div>
        <ol className="order-selected" aria-label="Seçtiğin sıra">{selection.map((option) =>
          <li key={option}><button type="button" className="token" aria-label={`${option} öğesini kaldır`}
            onClick={() => change(selection.filter((value) => value !== option))}>{option} <span aria-hidden>×</span></button></li>)}</ol>
        <div className="tokens">{exercise.options.filter((option) => !selection.includes(option)).map((option) =>
          <button key={option} type="button" lang={language} className="token" onClick={() => change([...selection, option])}>{option}</button>)}</div>
      </div>
    case 'open':
      return <textarea aria-label="Yanıtın" lang={language} rows={4} maxLength={2000}
        placeholder="Cümleni yaz…" value={text} onChange={(event) => change(event.target.value)} />
    default:
      if (activity?.family === 'synthesis') {
        return <SourceSynthesisAnswer answer={text} language={language} labels={activity.fields} change={change} />
      }
      return <TextAnswer language={language} requireCyrillic={exercise.accepted.every((value) => /\p{Script=Cyrillic}/u.test(value))}
        placeholder="Yanıtını yaz…" value={text} onChange={change} />
  }
}

export function ExerciseForm({ tasks, language, busy, onSubmit, placement = false, submitLabel, initialAnswers, beforeSubmit, repairNotes }: {
  tasks: ExerciseTask[]
  language: Language
  busy: boolean
  onSubmit: (answers: Record<string, Answer>) => Promise<boolean>
  placement?: boolean
  submitLabel?: string
  initialAnswers?: Record<string, Answer>
  beforeSubmit?: ReactNode
  repairNotes?: Record<string, string>
}) {
  const { draft, change } = useStudySession()
  const answers = { ...initialAnswers, ...draft.answers }
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    const validated: Record<string, Answer> = {}
    for (const { exercise } of tasks) {
      const parsed = answerSchema.safeParse(answers[exercise.id])
      const incompleteSynthesis = contextActivityOf(exercise)?.family === 'synthesis' &&
        (typeof parsed.data !== 'string' || parsed.data.split(',').length !== 2 || parsed.data.split(',').some((part) => !part.trim()))
      if (!parsed.success || incompleteSynthesis || (['sentence_order', 'word_order', 'matching'].includes(exercise.kind) &&
        'options' in exercise && parsed.data.length !== exercise.options.length)) {
        setError('Sonuçları görmek için her soruyu tamamla.')
        document.getElementById(exercise.id)?.querySelector<HTMLElement>('input, textarea, select, button')?.focus()
        return
      }
      validated[exercise.id] = parsed.data
    }
    setError('')
    await onSubmit(validated)
  }
  return <form className="exercise-form" data-learning-language={language} onSubmit={submit}>
    {tasks.map(({ exercise, label }, index) => {
      const activity = contextActivityOf(exercise)
      const support = `activityHint:${exercise.id}`
      return <fieldset className="exercise" key={exercise.id} id={exercise.id}>
        <legend>{index + 1}. {activity ? activityLabels[activity.family] : label}</legend>
        {activity && <ContextSources activity={activity} />}
        <p className="exercise-prompt">{exercise.prompt}</p>
        <ExerciseInput exercise={exercise} language={language} answer={answers[exercise.id]}
          change={(answer) => change({ answers: { [exercise.id]: answer } })} />
        {(activity || repairNotes?.[exercise.id]) && <details open={draft.supports[support] ?? false} onToggle={(event) => {
          if (event.currentTarget.open !== Boolean(draft.supports[support])) {
            change({ supports: { [support]: event.currentTarget.open } })
          }
        }}><summary>İpucu</summary>
          {repairNotes?.[exercise.id] && <p>{repairNotes[exercise.id]}</p>}
          {activity && <p>{activity.cue}</p>}
        </details>}
      </fieldset>
    })}
    {beforeSubmit}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{submitLabel ?? (placement ? 'Beceri profilimi gör' : 'Yanıtları değerlendir')} <span aria-hidden>→</span></button>
  </form>
}
