import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { assessmentItem, beginPlacementTrack, nextPlacementItem, recordPlacementSample, SHORT_PLACEMENT_LIMIT } from '../src/domain/adaptive-placement'
import { dailyPlan, finishPlacement } from '../src/domain/progress'
import { initialState, type LearningState, type Profile } from '../src/domain/state'
import { parseBackup } from '../src/persistence/repository'
import { PlacementAnswers, PlacementResultSummary, ProgressHistory, ProgressSkill, SkillProfile } from '../src/features/ProgressView'
import { sampleAnswers } from './teaching-fixture'

const now = '2026-11-30T10:00:00.000Z'
const timeZone = 'Europe/Istanbul'
const course = catalog.en
const noop = () => undefined
const profile = (overrides: Partial<Profile> = {}): Profile => ({
  id: 'eae98f2c-71e3-4a16-aac8-38b492a6bd2f', language: 'en', estimate: 'B1', target: 'B2',
  minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6], ...overrides,
})

function view(state: LearningState) {
  return renderToStaticMarkup(createElement(SkillProfile, {
    state, course, plan: dailyPlan(state, course, now, timeZone), timeZone,
    onSkill: noop, onResult: noop, onHistory: noop, onStart: noop,
  }))
}

function shortA1() {
  let state = beginPlacementTrack(initialState(profile({ estimate: 'A1' })), now)
  for (let step = 0; !state.placementAt && step < SHORT_PLACEMENT_LIMIT; step++) {
    const item = nextPlacementItem(state, now, timeZone)!
    state = recordPlacementSample(state, item.id, item.id === 'en.assess.start.g1'
      ? { status: 'answered', answer: 'is' } : { status: 'unknown' }, now, timeZone)
  }
  return state
}

test('the overview separates the self estimate and goal and displays six compact skill actions', () => {
  const html = view(initialState(profile({ selfEstimateUnknown: true })))
  expect(html).toContain('Başlangıç tahmini')
  expect(html).toContain('Belirtilmedi')
  expect(html).toContain('Hedef seviyesi')
  expect(html).toContain('Geçici çalışma önerisi')
  expect(html.match(/progress-skill-link/g)).toHaveLength(6)
  expect(html).not.toContain('Düşük güven')
  expect(html).not.toContain('<details')
})

test('independent placement bands stay skill-specific', () => {
  const ids = ['en.assess.b1.g1', 'en.assess.b1.gp1', 'en.assess.b1.v1', 'en.assess.b1.vr1', 'en.assess.b1.r1', 'en.assess.b1.r3']
  const samples = ids.map((itemId) => {
    const exercise = assessmentItem(itemId)!.exercise!
    return { itemId, at: now, stage: 'mini' as const, status: 'answered' as const,
      answer: sampleAnswers([{ exercise }])[exercise.id], result: 'correct' as const,
      mode: 'text' as const, timing: 'before_teaching' as const }
  })
  const state: LearningState = { ...initialState(profile()), placementAt: now,
    placementTrack: { bankVersion: 1, policy: 'adaptive-v1', route: 'en-b1',
      origin: 'existing', startedAt: now, completedAt: now, targetAtStart: 'B2', samples } }
  const html = view(state)
  expect(html.match(/B1 · Düşük güven/g)).toHaveLength(3)
  expect(html).toContain('Bağımsız örneklerle destekleniyor')
})

test('assessment summary and solutions render in separate views, with a startable recommendation on the overview', () => {
  const state = shortA1()
  const track = state.placementTrack!
  const overview = view(state)
  const result = renderToStaticMarkup(createElement(PlacementResultSummary, { state, timeZone, track, latest: true }))
  const answers = renderToStaticMarkup(createElement(PlacementAnswers, { state, track, back: noop }))
  const explanation = assessmentItem('en.assess.start.g1')!.exercise!.explanation
  expect(state.placementAt).toBe(now)
  expect(overview).toContain(`${track.samples.length} soru · 1 doğru`)
  expect(overview).toContain('Tarama sonucunu aç')
  expect(overview).toContain('İlk karşılaşmada kendini tanıt')
  expect(overview).not.toContain('Denediğin düzeyler')
  expect(overview).not.toContain(explanation)
  expect(result).toContain('Denediğin düzeyler · A1')
  expect(result).toContain('Tekrar çalışabileceğin konular')
  expect(result).not.toContain('Beklenen yanıt')
  expect(answers).toContain(explanation)
  expect(answers).toContain('Yanıtın · is')
})

test('twenty archived runs do not make the main view taller and history shows only one page', () => {
  const state = shortA1()
  const populated = { ...state, placementHistory: Array.from({ length: 20 }, (_, index) => {
    const at = new Date(Date.parse(now) - (index + 1) * 86_400_000).toISOString()
    return { ...state.placementTrack!, startedAt: at, completedAt: at, finishedAt: at, samples: [] }
  }) }
  expect(view(populated)).toBe(view(state))
  const history = renderToStaticMarkup(createElement(ProgressHistory, { state: populated, course, now, timeZone, onResult: noop, back: noop }))
  expect(history.match(/Sonucu aç/g)).toHaveLength(10)
  expect(history).toContain('Sonraki')
  expect(history).not.toContain('Beklenen yanıt')
})

test('pending writing stays on the relevant detail screen and in v1–v5 backups', () => {
  const state = finishPlacement(initialState(profile()), course, sampleAnswers(course.placement), now)
  for (const schemaVersion of [1, 2, 3, 4, 5]) {
    const prior = schemaVersion === 1 ? { ...state, reviewHistory: undefined, skippedListening: undefined } : state
    const restored = parseBackup(JSON.stringify({ schemaVersion, state: prior }))
    expect(restored.profile).toMatchObject({ estimate: 'B1', target: 'B2' })
    expect(restored.attempts).toEqual(state.attempts)
    expect(view(restored)).not.toContain('İnceleme bekliyor')
    const writing = renderToStaticMarkup(createElement(ProgressSkill, { state: restored, course, now, skill: 'writing',
      action: 'Yazma çalışmasını aç', back: noop }))
    expect(writing).toContain('İnceleme bekliyor')
    expect(writing).toContain('Yazma çalışmasını aç')
    expect(writing).not.toContain('Düşük güven')
  }
})

test.each(['en', 'ru', 'es'] as const)('%s shows an honest confidence, source and next evidence for all six skills', (language) => {
  const course = catalog[language]
  const state = initialState(profile({ language }))
  const html = renderToStaticMarkup(createElement(SkillProfile, {
    state, course, plan: dailyPlan(state, course, now, timeZone), timeZone, onSkill: noop, onResult: noop, onHistory: noop,
  }))
  expect(html.match(/Henüz doğrulanmadı/g)).toHaveLength(6)
  expect(html.match(/Henüz kayıt yok/g)).toHaveLength(6)
  expect(html).toContain('Yardımsız farklı kayıtlar')
  expect(html).toContain('İncelenmiş bağımsız metinler')
  expect(html).toContain('Bağımsız konuşma örnekleri')
})
