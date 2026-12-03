import 'fake-indexeddb/auto'
import { describe, expect, test } from 'vitest'
import { listeningPilotFor } from '../src/content/assessment/listening-pilot'
import { catalog } from '../src/content/catalog'
import { beginPlacementTrack, finishMiniPlacement, placementProfileEvidence } from '../src/domain/adaptive-placement'
import { finishListeningPilot } from '../src/domain/listening-pilot'
import { dailyPlan, finishPlacement } from '../src/domain/progress'
import { skillProfile } from '../src/domain/skill-profile'
import { initialState } from '../src/domain/state'
import { studyContentRevision, type StudyDefinition, type StudyDraft } from '../src/domain/study-session'
import { exportBackup, IndexedLearningRepository, parseBackup, studyCursor } from '../src/persistence/repository'
import { sampleAnswers } from './teaching-fixture'

const at = '2026-11-30T10:00:00.000Z'
const zone = 'Europe/Istanbul'
const start = (language: 'en' | 'ru') => initialState({
  id: 'ebe6a17d-dd03-4c5b-b716-5a9f7065a177', language, estimate: language === 'en' ? 'B2' : 'A1', target: 'B2',
  minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
})

function fixture(language: 'en' | 'ru') {
  const pilot = listeningPilotFor(language)!
  const state = finishMiniPlacement(beginPlacementTrack(start(language), at), at)
  const definition: StudyDefinition = { task: { kind: 'listening-pilot', pilotId: pilot.id },
    reason: 'new_assessment', contentVersion: 2, contentRevision: studyContentRevision(pilot),
    itemIds: pilot.questions.map(({ exercise }) => exercise.id), budget: 15, minutes: 0 }
  const draft: StudyDraft = { ...definition, id: crypto.randomUUID(), openedAt: at, updatedAt: at, revision: 0,
    step: 0, plays: 0, answers: {}, supports: {}, elapsedSeconds: 0 }
  const answers = Object.fromEntries(pilot.questions.map(({ exercise }) => [exercise.id, exercise.accepted]))
  return { pilot, state, definition, draft, answers }
}

describe.each(['en', 'ru'] as const)('%s listening pilot', (language) => {
  test('records a correct and an incorrect answer as one source and leaves other skills and the plan unchanged', () => {
    const { pilot, state, draft, answers } = fixture(language)
    const { exercise } = pilot.questions[1]
    answers[exercise.id] = exercise.options.find((option) => option !== exercise.accepted)!
    const result = finishListeningPilot(state, { ...draft, plays: 2 }, answers, at)
    expect(result.listeningPilot).toMatchObject({ pilotId: pilot.id, mode: 'audio', plays: 2,
      answers: [{ outcome: 'correct' }, { outcome: 'incorrect' }] })
    expect(placementProfileEvidence(result)).toEqual(placementProfileEvidence(state))
    expect(dailyPlan(result, catalog[language], at, zone)).toEqual(dailyPlan(state, catalog[language], at, zone))
    const skills = skillProfile(result, catalog[language], at)
    expect(skills.find(({ skill }) => skill === 'listening')?.rows).toMatchObject([
      { stage: '1 kayıt', help: 'Bağımsız dinleme · 2 tamamlanan dinleme', result: '1/2 doğru' },
    ])
    expect(skills.filter(({ skill }) => skill !== 'listening')).toEqual(
      skillProfile(state, catalog[language], at).filter(({ skill }) => skill !== 'listening'))
    expect(parseBackup(exportBackup(result))).toEqual(result)
    expect(() => finishListeningPilot(result, draft, answers, at)).toThrow(/tamamlandı/)
  })

  test('requires completed playback, or records explicit transcript help even after playback', () => {
    const { state, draft, answers } = fixture(language)
    expect(() => finishListeningPilot(state, { ...draft, supports: { audioUnavailable: true } }, answers, at)).toThrow(/tamamını dinle/)
    expect(state.listeningPilot).toBeUndefined()
    for (const plays of [0, 1]) {
      const result = finishListeningPilot(state, { ...draft, plays, supports: { 'opened:transcript': true } }, answers, at)
      expect(result.listeningPilot).toMatchObject({ mode: 'transcript', plays })
      expect(placementProfileEvidence(result).profiles.find(({ skill }) => skill === 'listening')?.band).toBeNull()
      expect(skillProfile(result, catalog[language], at).find(({ skill }) => skill === 'listening')?.rows[0].help)
        .toContain('Transkript yardımıyla')
    }
  })
})

test('a recording previously encountered in an older assessment remains familiar evidence', () => {
  const { pilot, state, draft, answers } = fixture('ru')
  const placementTrack = { ...state.placementTrack!, samples: [{
    itemId: pilot.sourceId, stage: 'followup', at, status: 'answered', timing: 'before_teaching',
    mode: 'transcript', answer: 'Павел', result: 'correct',
  }] } as const
  const result = finishListeningPilot({ ...state, placementTrack: { ...placementTrack, samples: [...placementTrack.samples] } },
    { ...draft, plays: 1 }, answers, at)
  expect(result.listeningPilot?.mode).toBe('familiar')
})

test('a skipped draft stays unscored, restores its answers and help, and commits once', async () => {
  const { state, definition, answers } = fixture('ru')
  const repository = new IndexedLearningRepository(`listening-pilot-${crypto.randomUUID()}`)
  try {
    await repository.create(state)
    const draft = await repository.openStudy(state.profile.id, definition, studyCursor(state), at)
    const edited = await repository.saveStudy(state.profile.id, draft.id, draft.revision, {
      plays: 0, answers: { [definition.itemIds[0]]: answers[definition.itemIds[0]] },
      supports: { 'opened:transcript': true, audioUnavailable: true },
    }, at)
    expect(edited.listeningPilot).toBeUndefined()
    const restored = parseBackup(exportBackup(edited))
    expect(restored.studyDrafts).toEqual(edited.studyDrafts)
    expect(await repository.openStudy(state.profile.id, definition, studyCursor(restored), at)).toEqual(restored.studyDrafts?.[0])
    const finish = () => repository.completeStudy(state.profile.id, draft.id, draft.revision + 1, 1,
      (current, stored) => finishListeningPilot(current, stored, answers, at))
    const result = await finish()
    expect(result.studyDrafts).toEqual([])
    expect(result.listeningPilot?.mode).toBe('transcript')
    await expect(finish()).rejects.toThrow(/tamamlanmış/)
  } finally {
    await repository.delete()
  }
})

test('reads v1–v5 backups and leaves existing open answers pending review', () => {
  const state = finishPlacement(start('en'), catalog.en, sampleAnswers(catalog.en.placement), at)
  for (const schemaVersion of [1, 2, 3, 4, 5]) {
    const oldState = schemaVersion === 1 ? { ...state, reviewHistory: undefined, skippedListening: undefined } : state
    const parsed = parseBackup(JSON.stringify({ schemaVersion, state: oldState }))
    expect(parsed).toEqual(state)
    expect(parsed.attempts.some(({ evidence }) => evidence.outcome === 'review_required')).toBe(true)
    expect(parsed.listeningPilot).toBeUndefined()
  }
})
