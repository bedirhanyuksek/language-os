import { expect, test } from 'vitest'
import { writingPilotFor } from '../src/content/assessment/writing-pilot'
import { catalog } from '../src/content/catalog'
import { beginPlacementTrack, finishMiniPlacement, placementProfileEvidence } from '../src/domain/adaptive-placement'
import { dailyPlan } from '../src/domain/progress'
import { initialState } from '../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { buildWritingFeedbackRequest, parseWritingFeedbackText, saveWritingFeedback, writingFeedbackInput } from '../src/domain/writing-feedback'
import { finishWritingPilot } from '../src/domain/writing-pilot'
import { exportBackup, parseBackup } from '../src/persistence/repository'

const at = '2026-11-30T10:00:00.000Z'

function fixture(language: 'en' | 'ru') {
  const pilot = writingPilotFor(language)!
  const state = finishMiniPlacement(beginPlacementTrack(initialState({
    id: '68abb815-0856-4dc5-95be-862517eba186', language, estimate: 'A1', target: 'B1',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), at), at)
  const draft: StudyDraft = {
    id: crypto.randomUUID(), task: { kind: 'writing-pilot', pilotId: pilot.id }, contentVersion: 2,
    contentRevision: studyContentRevision(pilot), itemIds: [pilot.exercise.id], reason: 'new_assessment',
    budget: 15, minutes: 0, openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0,
    answers: { [pilot.exercise.id]: pilot.exercise.sample }, supports: { writingIndependent: true },
  }
  const submitted = finishWritingPilot(state, draft, at)
  const record = submitted.writingPilot!
  const request = buildWritingFeedbackRequest(language, record)
  const { output } = writingFeedbackInput(request)
  const report = { ...output,
    rubric: output.rubric.map(({ criterion }) => ({ criterion, observation: 'Bilgi ilk cümlede açıkça verilmiş.' })),
    corrections: [], revision: 'Son cümleyi okuyup bir ayrıntıyı daha açık yaz.' }
  return { pilot, submitted, record, request, report }
}

test.each(['en', 'ru'] as const)('%s feedback uses the authored task and rubric, and leaves skill evidence and plan untouched', (language) => {
  const { pilot, submitted, record, request, report } = fixture(language)
  const input = writingFeedbackInput(request)
  expect(input).toMatchObject({ targetLanguage: language, taskDifficulty: pilot.band,
    exercise: pilot.exercise.prompt, sentence: record.answer, rubric: pilot.rubric })
  expect(JSON.stringify(input)).not.toContain(submitted.profile.id)
  const zone = 'Europe/Istanbul'
  const updated = saveWritingFeedback(submitted, record, report, 'connected_chatgpt')
  expect(updated.writingPilot).toEqual({ ...record, feedback: { source: 'connected_chatgpt', report } })
  expect(placementProfileEvidence(updated)).toEqual(placementProfileEvidence(submitted))
  expect(dailyPlan(updated, catalog[language], at, zone)).toEqual(dailyPlan(submitted, catalog[language], at, zone))
  expect(updated.attempts).toEqual(submitted.attempts)
  expect(parseBackup(exportBackup(updated))).toEqual(updated)
  expect(() => saveWritingFeedback(updated, record, report, 'user_imported')).toThrow(/zaten/)
})

test('validates manual report format, reference, every criterion and quotes from the original', () => {
  const { record, request, report, submitted } = fixture('en')
  const fenced = '\x60\x60\x60json\n' + JSON.stringify(report) + '\n\x60\x60\x60'
  const parsed = parseWritingFeedbackText(fenced, request)
  expect(saveWritingFeedback(submitted, record, parsed, 'user_imported').writingPilot?.feedback?.source).toBe('user_imported')
  expect(() => parseWritingFeedbackText('açıklama', request)).toThrow(/JSON/)
  expect(() => parseWritingFeedbackText(JSON.stringify({ ...report, score: 100 }), request)).toThrow(/biçimi/)
  expect(() => saveWritingFeedback(submitted, { ...record, answer: 'Other' }, parsed, 'user_imported')).toThrow(/değişti/)
  expect(() => parseWritingFeedbackText(JSON.stringify({ ...report, reference: 'deadbeef' }), request)).toThrow(/eşleşmiyor/)
  expect(() => parseWritingFeedbackText(JSON.stringify({ ...report, rubric: report.rubric.map(() => report.rubric[0]) }), request))
    .toThrow(/rubriğinin/)
  expect(() => parseWritingFeedbackText(JSON.stringify({ ...report,
    corrections: [{ quote: 'not in the answer', correction: 'new', explanation: 'a reason' }] }), request)).toThrow(/alıntı/)
  const corrupt = JSON.parse(exportBackup(saveWritingFeedback(submitted, record, parsed, 'user_imported')))
  corrupt.state.writingPilot.answer += ' Edited afterward.'
  expect(() => parseBackup(JSON.stringify(corrupt))).toThrow(/Yazma pilotu/)
})
