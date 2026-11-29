import type { ReactNode } from 'react'

const strokes = {
  today: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18m-13 5h3" /></>,
  path: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" /></>,
  center: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5" /></>,
  progress: <><path d="M4 4v16h16m-12-4v-4m5 4V8m5 8V5" /></>,
  vocabulary: <><path d="M12 6v15m0-15C9 3 5 3 2 5v14c4-2 7-1 10 2 3-3 6-4 10-2V5c-3-2-7-2-10 1Z" /></>,
  grammar: <><path d="m3 19 5-14 5 14M5 14h6m4 1 2 3 4-6" /></>,
  speaking: <><rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3" /></>,
  listening: <><path d="M3 14v-2a9 9 0 0 1 18 0v2" /><rect x="3" y="12" width="4" height="8" rx="2" /><rect x="17" y="12" width="4" height="8" rx="2" /></>,
  writing: <><path d="m15 5 4 4M4 20l5-1L21 7l-4-4L5 15l-1 5Z" /></>,
  reading: <><path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6" /></>,
  target: <><path d="M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-4 0h4v4" /></>,
  locked: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4m-4 5v1" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  play: <path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke="none" />,
} satisfies Record<string, ReactNode>

export function LearningIcon({ name }: { name: keyof typeof strokes }) {
  return <svg className="learning-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{strokes[name]}</svg>
}
