import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import russianRecordings from '../src/content/russian-tts-recordings.json'
import { russianBeginnerGuides } from '../src/content/russian-beginner-guides'
import { catalog } from '../src/content/catalog'
import { phaseTasks } from '../src/domain/pedagogy'
import { lessonTasks } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import type { StudyDraft } from '../src/domain/study-session'
import { LessonStudy } from '../src/features/StudyViews'
import { StudyContext } from '../src/features/study-session-context'

const at = '2026-12-03T10:00:00.000Z'
test.each([
  ['en', 'en.return-process'], ['en', 'en.weekend-compromise'], ['en', 'en.schedule-uncertainty'],
  ['ru', 'ru.cyrillic'], ['ru', 'ru.weekend'], ['ru', 'ru.home'],
  ['es', 'es.saludos'], ['es', 'es.direcciones'], ['es', 'es.cafe'],
] as const)('%s %s has a supported entry and clear transitions into its existing exercises', (language, lessonId) => {
  const course = catalog[language]
  const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
  const state = initialState({ id: 'eae98f2c-71e3-4a16-aac8-38b492a6bd2f', language,
    estimate: 'A1', target: 'B2', minutes: 15, goals: ['general'], days: [1] })
  const tasks = lessonTasks(state, lesson)
  const draft: StudyDraft = { id: state.profile.id, task: { kind: 'lesson', lessonId }, itemIds: tasks.map(({ exercise }) => exercise.id),
    contentVersion: course.version, contentRevision: 'a', minutes: 5, reason: 'new_learning', budget: 15, openedAt: at,
    updatedAt: at, elapsedSeconds: 0, step: 0, answers: {}, plays: 0, revision: 0, supports: {} }
  const render = (draft: StudyDraft) => renderToStaticMarkup(createElement(StudyContext.Provider, {
    value: { draft, change: () => {}, snapshot: () => draft },
  }, createElement(LessonStudy, { lesson, state, tasks, busy: false, onSubmit: async () => true })))
  expect(render(draft)).toContain('Bu dersin hedefi')
  expect(render(draft)).toContain('Bilmiyorsan')
  expect(render({ ...draft, supports: { instruction: true } })).toContain(lesson.teaching!.models[0].explanation)
  const practice = render({ ...draft, step: lesson.teaching!.models.length })
  expect(practice).toContain('Kısa kontrol')
  expect(practice).toContain('Örneklerle yardım al')
  if (lessonId === 'ru.cyrillic') {
    const teaching = render({ ...draft, supports: { instruction: true } })
    expect(teaching).toContain('Рома́н · Ни́на · Со́ня')
    expect(teaching).toContain('<details class="russian-reading-help">')
    expect(practice).not.toContain('Vurgu ve yaklaşık okunuşu göster')
  }
  const example: Record<string, string> = {
    'en.schedule-uncertainty': 'The booking may fall through',
    'ru.home': 'Кни́га на по́лке',
    'es.cafe': 'Quisiera una botella de agua',
  }
  if (example[lessonId]) {
    expect(render({ ...draft, supports: { instruction: true } })).toContain(example[lessonId])
    expect(practice).not.toContain(example[lessonId])
  }
  const transfer = phaseTasks(state, lesson, 'transfer', at)
  const delayed = lesson.pedagogy!.checks.flatMap(({ delayed }) => delayed)
  expect(transfer.length).toBeGreaterThan(0)
  expect(delayed.length).toBeGreaterThan(0)
  expect(delayed.some(({ prompt }) => transfer.some(({ exercise }) => exercise.prompt === prompt))).toBe(false)
})

test.each([['en', 'en.return-process'], ['ru', 'ru.cyrillic'], ['es', 'es.saludos'],
  ['en', 'en.schedule-uncertainty'], ['ru', 'ru.home'], ['es', 'es.cafe']] as const)('%s %s moves through wrong answer, practice, transfer and delayed evidence', async (language, lessonId) => {
  const { finishLesson, finishPedagogy, finishPlacement } = await import('../src/domain/progress')
  const { completePrerequisites, sampleAnswers, teachWords } = await import('./teaching-fixture')
  const course = catalog[language]
  const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
  const initial = initialState({ id: 'eae98f2c-71e3-4a16-aac8-38b492a6bd2f', language,
    estimate: language === 'en' ? 'B1' : 'A1', target: language === 'en' ? 'B1' : 'A2', minutes: 30, goals: ['general'], days: [1] })
  let state = finishPlacement(initial, course, language === 'es' ? null : sampleAnswers(course.placement), at)
  state = completePrerequisites(state, course, lesson, at)
  const first = lessonTasks(state, lesson)
  state = finishLesson(state, course, lesson, { ...sampleAnswers(first), [first[0].exercise.id]: '???' }, at)
  expect(state.attempts.find(({ exerciseId }) => exerciseId === first[0].exercise.id)?.evidence.outcome).toBe('incorrect')
  const retry = lessonTasks(state, lesson)
  expect(retry.some(({ exercise }) => exercise.id !== first[0].exercise.id)).toBe(true)
  state = finishLesson(state, course, lesson, sampleAnswers(retry), at)
  state = teachWords(state, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  expect(state.attempts.some(({ exerciseId, evidence }) => exerciseId === lesson.production.id && evidence.outcome === 'review_required')).toBe(true)
  const transfer = phaseTasks(state, lesson, 'transfer', at)
  state = finishPedagogy(state, course, lesson, 'transfer', sampleAnswers(transfer), at)
  const tomorrow = '2026-12-04T10:00:00.000Z'
  expect(phaseTasks(state, lesson, 'delayed', '2026-12-04T09:59:59.999Z')).toHaveLength(0)
  const delayed = phaseTasks(state, lesson, 'delayed', tomorrow)
  expect(delayed.length).toBeGreaterThan(0)
  expect(delayed.every(({ exercise }) => transfer.every(({ exercise: prior }) => prior.id !== exercise.id))).toBe(true)
})


test('ten RU A1 teaching guides leave assessments intact and the two Silero recordings match their original exercise transcripts', () => {
  const lessons = catalog.ru.unit.lessons.filter(({ objective }) => objective.level === 'A1').slice(0, 10)
  expect(new Set(lessons.map(({ id }) => id))).toEqual(new Set(Object.keys(russianBeginnerGuides)))
  for (const guide of Object.values(russianBeginnerGuides)) {
    expect(guide?.note).toMatch(/[çğıöşü]/i)
    for (const [example, reading] of guide?.examples ?? []) {
      expect(example).toMatch(/\p{Script=Cyrillic}/u)
      expect(reading).not.toMatch(/\p{Script=Cyrillic}/u)
    }
  }
  for (const [path, item] of Object.entries(russianRecordings)) {
    const material = lessons.find(({ pedagogy }) =>
      pedagogy?.listening.audio.kind === 'recording' && pedagogy.listening.audio.src === path)?.pedagogy?.listening
    expect(material?.transcript).toBe(item.text)
    const file = new URL(`../src/content/audio/${item.file}`, import.meta.url)
    expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(item.sha256)
    expect(item.model.id).toBe('silero-v5-cis-base')
    expect(item.acousticReview).toBe('pending_human_review')
  }
})
