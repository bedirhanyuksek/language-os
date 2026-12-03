import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { writingPilotFor } from '../src/content/assessment/writing-pilot'
import { listeningPilotFor } from '../src/content/assessment/listening-pilot'
import { catalog } from '../src/content/catalog'
import { beginPlacementTrack, finishMiniPlacement, placementProfileEvidence } from '../src/domain/adaptive-placement'
import { finishListeningPilot } from '../src/domain/listening-pilot'
import { dailyPlan } from '../src/domain/progress'
import { skillProfile } from '../src/domain/skill-profile'
import { initialState } from '../src/domain/state'
import { studyContentRevision, type StudyDefinition, type StudyDraft } from '../src/domain/study-session'
import { buildWritingFeedbackRequest, saveWritingFeedback, writingFeedbackInput } from '../src/domain/writing-feedback'
import { finishWritingFollowup, nextWritingFollowup, writingFollowupMaterial } from '../src/domain/writing-followup'
import { finishWritingPilot } from '../src/domain/writing-pilot'
import { buildRevisionFeedbackRequest, revisionFeedbackInput, saveRevisionFeedback } from '../src/domain/writing-revision-feedback'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { WritingFollowupHistory, WritingFollowupView } from '../src/features/WritingFollowupView'
import { StudyContext } from '../src/features/study-session-context'

const at = '2026-11-30T10:00:00.000Z'
const next = '2026-11-30T10:05:00.000Z'
const later = '2026-11-30T10:10:00.000Z'
const zone = 'Europe/Istanbul'

const exercises = {
  en: { original: 'Sorry, I cannot attend on Saturday.', revised: 'I have a shift on Saturday. Are you free for lunch on Sunday?',
    transfer: 'Room 8 is available. Could we meet there at 4 p.m.?', focus: 'en-alternative' },
  ru: { original: 'Меня зовут Вера. Я из Тулы.', revised: 'Я Вера. Живу в Туле и люблю читать.',
    transfer: 'Встреча в субботу в четыре часа. Мы встречаемся в парке.', focus: 'ru-details' },
} as const

function fixture(language: 'en' | 'ru') {
  const strings = exercises[language]
  const pilot = writingPilotFor(language)!
  const start = finishMiniPlacement(beginPlacementTrack(initialState({
    id: '68abb815-0856-4dc5-95be-862517eba186', language, estimate: 'A1', target: 'B1',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), at), at)
  const draft: StudyDraft = {
    id: crypto.randomUUID(), task: { kind: 'writing-pilot', pilotId: pilot.id }, contentVersion: 2,
    contentRevision: studyContentRevision(pilot), itemIds: [pilot.exercise.id], reason: 'new_assessment',
    budget: 15, minutes: 0, openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0,
    answers: { [pilot.exercise.id]: strings.original }, supports: { writingIndependent: true },
  }
  const listening = listeningPilotFor(language)!
  const heard = finishListeningPilot(start, { ...draft, task: { kind: 'listening-pilot', pilotId: listening.id },
    contentRevision: studyContentRevision(listening), plays: 1 },
  Object.fromEntries(listening.questions.map(({ exercise }) => [exercise.id, exercise.accepted])), at)
  const submitted = finishWritingPilot(heard, draft, at)
  const original = submitted.writingPilot!
  const request = buildWritingFeedbackRequest(language, original)
  const report = { ...writingFeedbackInput(request).output, revision: 'Eksik bir ayrıntıyı ekle.',
    corrections: [{ quote: strings.original, correction: 'Bir ayrıntı daha ekle.', explanation: 'Mesajda istenen bilgi eksik.' }] }
  const state = saveWritingFeedback(submitted, original, report, 'connected_chatgpt')
  function followup(record: NonNullable<typeof state.writingPilot>, phase: 'revision' | 'transfer', answer: string, assisted = false) {
    const task = nextWritingFollowup(record, phase)!
    const material = writingFollowupMaterial(pilot, record, task)!
    const draft: StudyDraft = {
      id: crypto.randomUUID(), task, contentVersion: 2, contentRevision: material.revision, itemIds: [material.exercise.id],
      reason: phase === 'revision' ? 'writing_revision' : 'new_assessment', budget: 15, minutes: 0,
      openedAt: next, updatedAt: next, revision: 0, step: 0, plays: 0, elapsedSeconds: 0,
      answers: { [material.exercise.id]: answer }, supports: assisted ? { writingAssisted: true } : { writingIndependent: true },
    }
    return { draft, material }
  }
  return { strings, pilot, state, followup }
}

test.each(['en', 'ru'] as const)('%s keeps the initial text, validates comparison and records a new open sample separately', (language) => {
  const { strings, pilot, state, followup } = fixture(language)
  const original = state.writingPilot!
  expect(nextWritingFollowup(original, 'transfer')).toBeUndefined()
  const { draft } = followup(original, 'revision', strings.revised)
  const revised = finishWritingFollowup(state, draft, next)
  expect(revised.writingPilot).toMatchObject({ ...original, revisions: [
    { answer: strings.revised, assistance: 'assisted', evidence: { outcome: 'review_required' } },
  ] })
  const revision = revised.writingPilot!.revisions![0]
  const request = buildRevisionFeedbackRequest(language, revised.writingPilot!, revision)
  const input = revisionFeedbackInput(request)
  expect(input).toMatchObject({ original: strings.original, sentence: strings.revised, firstFeedback: original.feedback?.report,
    taskDifficulty: pilot.band, rubric: pilot.rubric })
  expect(input.instructions.join(' ')).toContain('valid paraphrases')
  const report = {
    version: 1, reference: request.reference, previous: [{ index: 0, status: 'resolved', quote: strings.revised,
      explanation: 'Eksik bilgi yeni ifadeyle karşılanıyor.' }],
    newIssues: [], purpose: 'İstenen ayrıntılar verilmiş.', nextStep: 'Başka bir bağlamda kısa not yaz.', focus: strings.focus,
  }
  expect(() => saveRevisionFeedback(revised, request, { ...report, reference: 'incorrect' })).toThrow()
  expect(() => saveRevisionFeedback(revised, request, { ...report, previous: [] })).toThrow()
  expect(() => saveRevisionFeedback(revised, request, { ...report, previous: [
    { ...report.previous[0], quote: strings.original },
  ] })).toThrow(/alıntı/)
  expect(() => saveRevisionFeedback(revised, request, { ...report, focus: language === 'ru' ? 'en-alternative' : 'ru-details' })).toThrow()
  const reviewed = saveRevisionFeedback(revised, request, report)
  expect(() => saveRevisionFeedback(reviewed, request, report)).toThrow(/zaten/)
  const record = reviewed.writingPilot!
  const second = finishWritingFollowup(reviewed, followup(record, 'revision', strings.revised + ' More detail.').draft, later)
  expect(second.writingPilot?.revisions?.[0].feedback).toEqual(report)
  expect(second.writingPilot?.revisions).toHaveLength(2)
  expect(() => finishWritingFollowup(reviewed, followup(record, 'transfer', strings.revised.toUpperCase() + ' !!!').draft, later)).toThrow(/tekrar/)
  const { draft: newDraft, material } = followup(record, 'transfer', strings.transfer, language === 'ru')
  expect(material.exercise.prompt).not.toBe(pilot.exercise.prompt)
  expect(material.exercise.sample).toBe('')
  const currentDraft = { ...newDraft, answers: {} }
  const controlHtml = renderToStaticMarkup(createElement(StudyContext.Provider, {
    value: { draft: currentDraft, change: () => undefined, snapshot: () => currentDraft },
  }, createElement(WritingFollowupView, {
    pilot, result: record, material, transfer: true, busy: false, submit: async () => false, leave: () => undefined,
  })))
  expect(controlHtml).toContain(material.exercise.prompt)
  expect(controlHtml).toContain('Yardım almadım')
  expect(controlHtml).not.toContain(strings.original)
  expect(controlHtml).not.toContain(strings.revised)
  const completed = finishWritingFollowup(reviewed, newDraft, later)
  expect(completed.writingPilot?.transfer).toMatchObject({
    revisionId: revision.id, answer: strings.transfer, assistance: language === 'ru' ? 'assisted' : 'independent',
    evidence: { outcome: 'review_required' },
  })
  expect(completed.writingPilot?.answer).toBe(strings.original)
  expect(completed.listeningPilot).toEqual(state.listeningPilot)
  expect(completed.attempts).toEqual(state.attempts)
  expect(placementProfileEvidence(completed)).toEqual(placementProfileEvidence(state))
  expect(dailyPlan(completed, catalog[language], later, zone)).toEqual(dailyPlan(state, catalog[language], later, zone))
  expect(skillProfile(completed, catalog[language], later).filter(({ skill }) => skill !== 'writing'))
    .toEqual(skillProfile(state, catalog[language], later).filter(({ skill }) => skill !== 'writing'))
  expect(parseBackup(exportBackup(completed))).toEqual(completed)
  const history = renderToStaticMarkup(createElement(WritingFollowupHistory, {
    pilot, result: completed.writingPilot!, save: async () => false, onSettings: () => undefined,
  }))
  expect(history).toContain('AI düzelmiş olarak yorumladı')
  expect(history).toContain(strings.revised)
  expect(history).toContain('Yeni bağlamda kontrol')
  const invalid = JSON.parse(exportBackup(completed))
  invalid.state.writingPilot.revisions[0].answer += ' changed'
  expect(() => parseBackup(JSON.stringify(invalid))).toThrow(/Yazma pilotu/)
})

test('a pre-revision v5 backup with saved ChatGPT feedback offers a blank revision and resumes it', async () => {
  const { state: beforeRestore, pilot, followup } = fixture('en')
  const backup = JSON.parse(exportBackup(beforeRestore))
  expect(backup.schemaVersion).toBe(5)
  expect(backup.state.writingPilot).not.toHaveProperty('revisions')
  expect(backup.state.writingPilot).not.toHaveProperty('transfer')
  const state = parseBackup(JSON.stringify(backup))
  const record = state.writingPilot!
  const revisionTask = nextWritingFollowup(record, 'revision')
  expect(revisionTask).toMatchObject({ kind: 'writing-followup', phase: 'revision' })
  const history = renderToStaticMarkup(createElement(WritingFollowupHistory, {
    pilot, result: record, save: async () => false, onSettings: () => undefined,
    revise: revisionTask && (() => undefined),
  }))
  expect(history).toContain('Yazımı geliştir')
  const { draft, material } = followup(record, 'revision', 'I have a shift')
  const { task, itemIds, minutes, reason, budget, contentVersion, contentRevision } = draft
  const definition: StudyDefinition = { task, itemIds, minutes, reason, budget, contentVersion, contentRevision }
  const repository = new IndexedLearningRepository(`writing-followup-${crypto.randomUUID()}`)
  try {
    await repository.create(state)
    const opened = await repository.openStudy(state.profile.id, definition, studyCursor(state), next)
    expect(opened.answers).toEqual({})
    const editor = renderToStaticMarkup(createElement(StudyContext.Provider, {
      value: { draft: opened, change: () => undefined, snapshot: () => opened },
    }, createElement(WritingFollowupView, {
      pilot, result: record, material, transfer: false, busy: false, submit: async () => false, leave: () => undefined,
    })))
    expect(editor).toMatch(/<textarea[^>]*><\/textarea>/)
    const edited = await repository.saveStudy(state.profile.id, opened.id, opened.revision, { answers: draft.answers }, next)
    const restored = parseBackup(exportBackup(edited))
    expect(restored.writingPilot?.revisions).toBeUndefined()
    const resumed = await repository.openStudy(state.profile.id, definition, studyCursor(restored), next)
    expect(resumed).toEqual(restored.studyDrafts?.[0])
    const submit = () => repository.completeStudy(state.profile.id, resumed.id, resumed.revision, 0,
      (current, stored) => finishWritingFollowup(current, stored, later))
    const done = await submit()
    expect(done.writingPilot?.answer).toBe(record.answer)
    expect(done.writingPilot?.feedback).toEqual(record.feedback)
    expect(done.writingPilot?.revisions?.[0]).toMatchObject({ id: opened.id, answer: 'I have a shift' })
    await expect(submit()).rejects.toThrow()
  } finally {
    await repository.delete()
  }
})
