import type { ContextActivity } from '../content/exercise-schema'
import type { Language } from '../domain/model'
import { TextAnswer } from './TextAnswer'

export function ContextSources({ activity }: { activity: ContextActivity }) {
  return <div className="context-sources">
    {activity.sources.map(({ label, text }) => <section key={label}>
      <h3>{label}</h3>
      <p>{text}</p>
    </section>)}
  </div>
}

export function SourceSynthesisAnswer({ answer, language, labels, change }: {
  answer: string; language: Language; labels: [string, string]; change: (answer: string) => void
}) {
  const [first = '', second = ''] = answer.split(/, ?/, 2)
  return <div className="matching source-synthesis-answer">
    <div><span aria-hidden="true">{labels[0]}</span>
      <TextAnswer label={labels[0]} language={language} value={first} onChange={(value) => change(`${value.replaceAll(',', '')}, ${second}`)} />
    </div>
    <div><span aria-hidden="true">{labels[1]}</span>
      <TextAnswer label={labels[1]} language={language} value={second} onChange={(value) => change(`${first}, ${value.replaceAll(',', '')}`)} />
    </div>
  </div>
}
