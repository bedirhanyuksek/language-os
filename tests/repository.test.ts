import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { IDBObjectStore } from 'fake-indexeddb'
import { catalog, legacyCatalog } from '../src/content/catalog'
import { assessmentItem } from '../src/domain/adaptive-placement'
import type { Answer } from '../src/domain/model'
import { finishPlacement, finishReview } from '../src/domain/progress'
import { beginPlacementTrack, nextPlacementItem, recordPlacementSample } from '../src/domain/adaptive-placement'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IndexedLearningRepository, exportBackup, parseBackup } from '../src/persistence/repository'
import reportV1 from './fixtures/speaking-valid.json'
import reportV2 from './fixtures/speaking-coach.json'
import { initialState, type LearningState } from '../src/domain/state'

const name = 'language-os-test'
let repository: IndexedLearningRepository
const state = initialState({
  id: '2e145aef-9abf-42b4-98df-e4b3f94cca53', language: 'ru', estimate: 'A1', target: 'B1',
  minutes: 60, goals: ['general'], days: [1, 3, 5],
})

beforeEach(() => { repository = new IndexedLearningRepository(name) })
afterEach(() => repository.delete())

describe('IndexedDB and backup', () => {
  it('reopens data from another connection without an HTTP dependency', async () => {
    await repository.create(state)
    const secondConnection = new IndexedLearningRepository(name)
    try {
      expect(await secondConnection.read()).toEqual(state)
    } finally {
      secondConnection.close()
    }
  })
  it('switches and restores languages without sharing preferences or losing either history', async () => {
    const at = '2026-11-13T10:00:00.000Z'
    const placement = (language: 'en' | 'ru') => Object.fromEntries(catalog[language].placement.map(({ exercise }) =>
      [exercise.id, exercise.kind === 'open' ? exercise.sample :
        exercise.kind === 'fill' || exercise.kind === 'short' ? exercise.accepted[0] : exercise.accepted]))
    const russian = finishPlacement(state, catalog.ru, placement('ru'), at)
    await repository.create(russian)
    const en = initialState({ ...state.profile, id: 'a305fe5e-2213-45cd-b469-6c56330ef04f',
      language: 'en', target: 'C1', minutes: 15 })
    await expect(repository.switchLanguage(state.profile.id, 'en')).resolves.toBeUndefined()
    await expect(repository.switchLanguage(state.profile.id, 'en', en)).resolves.toEqual(en)
    await expect(repository.update(state.profile.id, (current) => current)).rejects.toThrow(/değişti/)
    const changed = await repository.update(en.profile.id, (current) => finishPlacement(
      { ...current, profile: { ...current.profile, minutes: 30 } }, catalog.en, placement('en'), at))
    await expect(repository.switchLanguage(en.profile.id, 'ru')).resolves.toEqual(russian)
    repository.close()
    await expect(repository.read()).resolves.toEqual(russian)
    await expect(repository.switchLanguage(state.profile.id, 'en')).resolves.toEqual(changed)
    const russianBackup = { ...russian, profile: { ...state.profile, minutes: 45 } }
    await expect(repository.restore(russianBackup, changed)).resolves.toEqual(russianBackup)
    await expect(repository.switchLanguage(state.profile.id, 'en')).resolves.toEqual(changed)
  })
  it('round trips backups and rejects an unknown version or orphaned data', () => {
    expect(parseBackup(exportBackup(state))).toEqual(state)
    expect(parseBackup(JSON.stringify({ schemaVersion: 4, state }))).toEqual(state)
    expect(() => parseBackup(exportBackup(state).replace('"schemaVersion": 2', '"schemaVersion": 99'))).toThrow()
    expect(() => parseBackup(exportBackup({ ...state, placementAt: new Date().toISOString() }))).toThrow(/tarama/)
  })
  it('round trips current Spanish profile data and accepted mixed-script Russian adaptive evidence', async () => {
    const spanish = initialState({ ...state.profile, id: '08a23f13-d80c-4e18-8047-36d9a20c88fb', language: 'es',
      estimate: 'A1', target: 'A2', minutes: 30 })
    const spanishAnswers = Object.fromEntries(catalog.es.placement.map(({ exercise }) => [exercise.id,
      exercise.kind === 'open' ? exercise.sample : exercise.kind === 'fill' || exercise.kind === 'short'
        ? exercise.accepted[0] : exercise.accepted])) as Record<string, Answer>
    const spanishPlaced = finishPlacement(spanish, catalog.es, spanishAnswers, '2026-11-13T10:00:00.000Z')
    const savedSpanish = await repository.create(spanishPlaced)
    expect(parseBackup(exportBackup(savedSpanish))).toEqual(savedSpanish)
    const restored = await repository.restore(savedSpanish, savedSpanish)
    expect(restored).toEqual(savedSpanish)

    const russianProfile = { ...state, profile: { ...state.profile, days: [0, 1, 2, 3, 4, 5, 6] } }
    const started = beginPlacementTrack(russianProfile, '2026-11-13T10:00:00.000Z')
    let russian: LearningState = { ...started, placementTrack: { ...started.placementTrack!, bankVersion: 1, policy: 'adaptive-v1' } }
    const first = nextPlacementItem(russian, '2026-11-13T10:00:00.000Z', 'Europe/Istanbul')!
    expect(first.id).toBe('ru.assess.a1.r1')
    russian = recordPlacementSample(russian, first.id, { status: 'answered', answer: 'МЕТРО' },
      '2026-11-13T10:00:00.000Z', 'Europe/Istanbul')
    const grammar = nextPlacementItem(russian, '2026-11-13T10:00:00.000Z', 'Europe/Istanbul')!
    expect(grammar.id).toBe('ru.assess.a1.g1')
    const grammarExercise = grammar.exercise
    if (grammarExercise?.kind !== 'single') throw new Error('Expected a Russian recognition question')
    russian = recordPlacementSample(russian, grammar.id, { status: 'answered', answer: grammarExercise.options[0] },
      '2026-11-13T10:01:00.000Z', 'Europe/Istanbul')
    const listening = nextPlacementItem(russian, '2026-11-13T10:01:00.000Z', 'Europe/Istanbul')!
    expect(listening.id).toBe('ru.assess.a1.l1')
    russian = recordPlacementSample(russian, listening.id, { status: 'unavailable' },
      '2026-11-13T10:02:00.000Z', 'Europe/Istanbul')
    const readingProbe = nextPlacementItem(russian, '2026-11-14T10:00:00.000Z', 'Europe/Istanbul')!
    expect(readingProbe.id).toBe('ru.assess.a1.r2m')
    russian = recordPlacementSample(russian, readingProbe.id, { status: 'unknown' },
      '2026-11-14T10:00:00.000Z', 'Europe/Istanbul')
    let next: ReturnType<typeof nextPlacementItem>
    let nextAt = ''
    for (let day = 1; day <= 10; day += 1) {
      const dayAt = new Date(Date.parse('2026-11-14T10:01:00.000Z') + day * 86_400_000).toISOString()
      nextAt = dayAt
      next = nextPlacementItem(russian, dayAt, 'Europe/Istanbul')
      for (let step = 0; next && next.id !== 'ru.assess.a1.g2' && step < 8; step += 1) {
        russian = recordPlacementSample(russian, next.id, { status: 'unknown' }, dayAt, 'Europe/Istanbul')
        nextAt = new Date(Date.parse(dayAt) + (step + 1) * 60_000).toISOString()
        next = nextPlacementItem(russian, nextAt, 'Europe/Istanbul')
      }
      if (next?.id === 'ru.assess.a1.g2') break
    }
    expect(next?.id).toBe('ru.assess.a1.g2')
    const mixedScriptAnswer = 'Мeня' // Latin e among otherwise Cyrillic letters.
    const grammarProduction = next!
    russian = recordPlacementSample(russian, grammarProduction.id, { status: 'answered', answer: mixedScriptAnswer },
      nextAt, 'Europe/Istanbul')
    expect(russian.placementTrack?.samples.at(-1)).toMatchObject({ itemId: grammarProduction.id, answer: mixedScriptAnswer, result: 'correct' })
    expect(assessmentItem(grammarProduction.id)?.exercise?.kind).toBe('short')
    const russianBackup = exportBackup(russian)
    expect(JSON.parse(russianBackup).schemaVersion).toBe(5)
    expect(parseBackup(russianBackup)).toEqual(russian)
  })
  it('serializes concurrent changes and rejects stale replacement', async () => {
    const current = await repository.create(state)
    await Promise.all([1, 1].map((delta) => repository.update(state.profile.id, (latest) =>
      ({ ...latest, profile: { ...latest.profile, minutes: latest.profile.minutes + delta } }))))
    expect((await repository.read())?.profile.minutes).toBe(62)
    await expect(repository.restore(state, current)).rejects.toThrow(/değişti/)
  })
  it('migrates an actual Dexie v1 row and an exported v1 backup without changing evidence', async () => {
    const course = legacyCatalog.ru
    const answers = Object.fromEntries(course.placement.map(({ exercise }) => [
      exercise.id, exercise.kind === 'open' ? exercise.sample : exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted,
    ])) as Record<string, Answer>
    const placed = finishPlacement(state, course, answers, '2026-11-13T10:00:00.000Z')
    const old = { ...placed, reviewHistory: undefined, skippedListening: undefined }
    const legacy = new Dexie(name)
    legacy.version(1).stores({ workspace: 'key' })
    await legacy.table('workspace').put({ key: 'active', state: JSON.parse(JSON.stringify(old)) })
    legacy.close()
    const migrated = await repository.read()
    expect(migrated).toEqual(placed)
    expect(parseBackup(JSON.stringify({ schemaVersion: 1, state: old }))).toEqual(migrated)
    expect(parseBackup(exportBackup(migrated!))).toEqual(migrated)
    const tampered = JSON.parse(exportBackup(migrated!))
    tampered.state.attempts[0].evidence.outcome = 'incorrect'
    expect(() => parseBackup(JSON.stringify(tampered))).toThrow(/eşleşmiyor/)
  })
  it('rolls back a rejected update', async () => {
    await repository.create(state)
    await expect(repository.update(state.profile.id, (latest) =>
      ({ ...latest, profile: { ...latest.profile, minutes: -1 } }))).rejects.toThrow()
    expect(await repository.read()).toEqual(state)
  })
})

describe('storage diagnostics preserve existing records', () => {
  it('opens a v1 database that already contains a current record without replacing its history', async () => {
    const legacy = new Dexie(name)
    legacy.version(1).stores({ workspace: 'key' })
    const saved = { ...state, skippedListening: ['ru.intro'] }
    await legacy.table('workspace').put({ key: 'active', state: saved })
    legacy.close()
    expect(await repository.read()).toEqual(saved)
  })

  it('fills either missing v2 history independently and keeps the history already present', async () => {
    const old = new Dexie(name)
    old.version(1).stores({ workspace: 'key' })
    const course = legacyCatalog.ru
    const answers = Object.fromEntries(course.placement.map(({ exercise }) => [
      exercise.id, exercise.kind === 'open' ? exercise.sample : exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted,
    ])) as Record<string, Answer>
    const placed = finishPlacement(state, course, answers, '2026-11-13T10:00:00.000Z')
    const { reviewHistory: missing, ...partial } = { ...placed, skippedListening: ['ru.intro'] }
    expect(missing).toEqual([])
    await old.table('workspace').put({ key: 'active', state: partial })
    old.close()
    const migrated = await repository.openWorkspace()
    expect(migrated.state).toEqual({ ...partial, reviewHistory: [] })
    expect(migrated.quarantine).toEqual([])
    expect(parseBackup(JSON.stringify({ schemaVersion: 1, state: partial }))).toEqual(migrated.state)
  })

  it('quarantines a bad row without blocking the valid active record or exposing its values', async () => {
    const old = new Dexie(name)
    old.version(1).stores({ workspace: 'key' })
    const original = { key: 'secondary', state: { ...state, attempts: [{
      contentVersion: 2, id: 'fixture', context: 'lesson', conceptId: 'fixture', exerciseId: 'fixture',
      answer: 'private learner sentence', at: '2026-11-13T10:00:00.000Z',
      evidence: { observation: 'recognition', skill: 'grammar', source: 'deterministic', outcome: 'incorrect', confidence: 99 },
    }] } }
    await old.table('workspace').bulkPut([original, { key: 'active', state }])
    old.close()
    const snapshot = await repository.openWorkspace()
    expect(snapshot.state).toEqual(state)
    expect(snapshot.quarantine).toMatchObject([{ active: false, sourceVersion: 1, targetVersion: 3, issues: [{
      path: 'state.attempts.0.evidence.confidence', recordType: 'Alıştırma denemesi', contentVersion: 2, code: 'invalid_value',
    }] }])
    expect(JSON.stringify(snapshot.quarantine)).not.toContain('private learner sentence')
    const inspection = new Dexie(name)
    try {
      await inspection.open()
      expect((await inspection.table('quarantine').toArray())[0].original).toEqual(original)
      expect(await inspection.table('workspace').get('secondary')).toBeUndefined()
    } finally {
      inspection.close()
    }
    repository.close()
    repository = new IndexedLearningRepository(name)
    expect((await repository.openWorkspace()).quarantine).toHaveLength(1)
  })

  it('preserves an invalid active v2 record separately and can open with no active profile', async () => {
    const old = new Dexie(name)
    old.version(2).stores({ workspace: 'key' })
    const original = { key: 'active', state: { ...state, placementAt: 1 } }
    await old.table('workspace').put(original)
    old.close()
    expect(await repository.openWorkspace()).toMatchObject({ state: undefined,
      quarantine: [{ active: true, sourceVersion: 2, issues: [{ path: 'state.placementAt', code: 'invalid_type' }] }],
    })
    await repository.create(state)
    const db = new Dexie(name)
    try {
      await db.open()
      expect((await db.table('quarantine').toArray())[0].original).toEqual(original)
      expect(await repository.read()).toEqual(state)
    } finally {
      db.close()
    }
  })

  it.each([reportV1, reportV2])('preserves speaking report v$schemaVersion and diagnoses a damaged field without exposing quotes', async (report) => {
    const old = new Dexie(name)
    old.version(2).stores({ workspace: 'key' })
    const assessment = { report, importedAt: '2026-11-13T10:00:00.000Z', attemptCountAtImport: 0, source: 'external_report' }
    const active = { ...state, speakingAssessments: [assessment] }
    const damaged = { ...assessment, report: { ...report, confidence: 99 } }
    await old.table('workspace').bulkPut([
      { key: 'active', state: active },
      { key: 'damaged', state: { ...state, speakingAssessments: [damaged] } },
    ])
    old.close()
    const snapshot = await repository.openWorkspace()
    expect(snapshot.state).toEqual(active)
    expect(snapshot.quarantine).toMatchObject([{ sourceVersion: 2, issues: [{
      recordType: 'Konuşma raporu', reportVersion: report.schemaVersion, path: 'state.speakingAssessments.0.report.confidence', code: 'invalid_value',
    }] }])
    expect(JSON.stringify(snapshot.quarantine)).not.toContain('last May')
  })

  it('rolls back all migration writes when the quarantine store cannot be written', async () => {
    const old = new Dexie(name)
    old.version(1).stores({ workspace: 'key' })
    const original = { key: 'broken', state: { ...state, profile: null } }
    const partial = { key: 'active', state: { ...state, skippedListening: undefined } }
    await old.table('workspace').bulkPut([original, partial])
    old.close()
    const add = IDBObjectStore.prototype.add
    const fault = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'quarantine') throw new DOMException('simulated storage failure', 'QuotaExceededError')
      return add.apply(this, args)
    })
    try {
      await expect(repository.openWorkspace()).rejects.toMatchObject({ operation: 'upgrade' })
    } finally {
      fault.mockRestore()
    }
    const inspection = new Dexie(name)
    try {
      await inspection.open()
      expect(inspection.backendDB().version).toBe(10)
      expect(await inspection.table('workspace').get('active')).toEqual(partial)
      expect(await inspection.table('workspace').get('broken')).toEqual(original)
      expect(inspection.tables.map(({ name }) => name)).toEqual(['workspace'])
    } finally {
      inspection.close()
    }
  })

  it('distinguishes an invalid record from a newer database', async () => {
    const db = new Dexie(name)
    db.version(3).stores({ workspace: 'key', quarantine: '++id' })
    try {
      await db.table('workspace').put({ key: 'active', state: { ...state, placementAt: 1 } })
      await expect(repository.read()).rejects.toMatchObject({ operation: 'validate', cause: { name: 'ZodError' } })
      expect(await db.table('workspace').get('active')).toMatchObject({ state: { placementAt: 1 } })
    } finally {
      db.close()
    }
    repository.close()
    const newer = new Dexie(name)
    newer.version(6).stores({ workspace: 'key', quarantine: '++id' })
    try {
      await newer.open()
      repository = new IndexedLearningRepository(name)
      await expect(repository.read()).rejects.toMatchObject({ operation: 'open', cause: { name: 'VersionError' } })
    } finally {
      newer.close()
    }
  })
})

describe('study draft transactions', () => {
  const at = '2026-11-13T10:00:00.000Z'
  const definition = { task: { kind: 'placement' as const }, reason: 'new_assessment' as const, contentVersion: 2 as const, contentRevision: 'fixture-2026',
    itemIds: catalog.ru.placement.map(({ exercise }) => exercise.id), budget: 15, minutes: 0 }

  it('preserves a partial unscored draft in a v3 backup and still opens an older v2 without a draft', async () => {
    await repository.create(state)
    const draft = await repository.openStudy(state.profile.id, definition, '0:0:0', at)
    const edited = await repository.saveStudy(state.profile.id, draft.id, 0, {
      answers: { 'ru.placement.5': '  Меня зовут ' }, step: 1, supports: { rubric: true, 'opened:rubric': true },
    }, at)
    expect(edited.attempts).toEqual([])
    expect(edited.activity).toEqual([])
    const backup = exportBackup(edited)
    expect(JSON.parse(backup).schemaVersion).toBe(3)
    expect(parseBackup(backup)).toEqual(edited)
    expect(JSON.parse(exportBackup(state)).schemaVersion).toBe(2)
    expect(parseBackup(exportBackup(state))).toEqual(state)
  })

  it('keeps an incompatible material revision as a separate unscored draft', async () => {
    await repository.create(state)
    const older = await repository.openStudy(state.profile.id, definition, '0:0:0', at)
    const edited = await repository.saveStudy(state.profile.id, older.id, 0, { answers: { 'ru.placement.5': 'Старый ответ' } }, at)
    expect(await repository.openStudy(state.profile.id, definition, '0:0:0', at)).toEqual(edited.studyDrafts?.[0])
    const newer = await repository.openStudy(state.profile.id, { ...definition, contentRevision: 'edited-material' }, '0:0:0', at)
    expect(newer.id).not.toBe(older.id)
    expect(newer.answers).toEqual({})
    const backup = parseBackup(exportBackup((await repository.read())!))
    expect(backup.studyDrafts?.map(({ answers }) => answers)).toEqual([{ 'ru.placement.5': 'Старый ответ' }, {}])
    expect(backup.attempts).toEqual([])
    expect(backup.activity).toEqual([])
  })

  it('rejects a stale review even when the card is genuinely due again on the next day', async () => {
    const cardId = 'ru.cyrillic.word.1'
    const later = '2026-11-14T10:01:00.000Z'
    const course = catalog.ru
    const placed = finishPlacement(state, course, Object.fromEntries(course.placement.map(({ exercise }) =>
      [exercise.id, exercise.kind === 'open' ? exercise.sample :
        exercise.kind === 'short' || exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted])), at)
    const initial = { ...placed, reviews: [{ cardId, step: 0, introducedAt: '2026-11-12T10:00:00.000Z', dueAt: at }] }
    await repository.create(initial)
    const draft = await repository.openStudy(state.profile.id, {
      ...definition, task: { kind: 'review', cardId }, itemIds: [cardId], reason: 'due_review', minutes: 1,
    }, `${placed.attempts.length}:0:0`, at)
    const completed = await repository.completeStudy(state.profile.id, draft.id, 0, 9,
      (current) => finishReview(current, cardId, 'remembered', at))
    // The old screen called this grading operation directly. Once due again, it accepted the stale form.
    expect(finishReview(completed, cardId, 'remembered', later).reviewHistory).toHaveLength(2)
    await expect(repository.completeStudy(state.profile.id, draft.id, 0, 9,
      (current) => finishReview(current, cardId, 'remembered', later))).rejects.toThrow(/başka bir sekmede/)
    expect((await repository.read())?.reviewHistory).toHaveLength(1)
    expect((await repository.read())?.activity).toHaveLength(1)
  })

  it('keeps the newest saved edit and commits the same work once across two connections', async () => {
    await repository.create(state)
    const other = new IndexedLearningRepository(name)
    try {
      const [a, b] = await Promise.all([repository, other].map((repo) =>
        repo.openStudy(state.profile.id, definition, '0:0:0', at)))
      expect(a.id).toBe(b.id)
      const next = await repository.saveStudy(state.profile.id, a.id, a.revision, { elapsedSeconds: 8 }, at)
      await expect(other.saveStudy(state.profile.id, b.id, b.revision, { step: 4 }, at)).rejects.toThrow(/başka bir sekmede/)
      const payload = Object.fromEntries(catalog.ru.placement.map(({ exercise }) =>
        [exercise.id, exercise.kind === 'open' ? exercise.sample :
          exercise.kind === 'short' || exercise.kind === 'fill' ? exercise.accepted[0] : exercise.accepted]))
      const result = await Promise.allSettled([repository, other].map((repo) =>
        repo.completeStudy(state.profile.id, a.id, next.studyDrafts![0].revision, 12,
          (current) => finishPlacement(current, catalog.ru, payload, at))))
      expect(result.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
      expect((await repository.read())?.attempts).toHaveLength(catalog.ru.placement.length)
      expect((await repository.read())?.studyDrafts).toEqual([])
      await expect(other.openStudy(state.profile.id, definition, '0:0:0', at)).rejects.toThrow(/planı değişti/)
    } finally {
      other.close()
    }
  })
})
