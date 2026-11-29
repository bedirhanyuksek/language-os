import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { assessmentBank } from '../src/content/assessment/bank'
import { catalog } from '../src/content/catalog'
import { dailyPlan, finishLesson, finishPlacement, lessonTasks } from '../src/domain/progress'
import type { Skill } from '../src/domain/model'
import { initialState, type LearningState, type Profile } from '../src/domain/state'
import { parseBackup } from '../src/persistence/repository'
import { SkillProfile } from '../src/features/StudyViews'
import { sampleAnswers } from './teaching-fixture'

const now = '2026-11-30T10:00:00.000Z'
const profile = (overrides: Partial<Profile> = {}): Profile => ({
  id: 'eae98f2c-71e3-4a16-aac8-38b492a6bd2f', language: 'en', estimate: 'B1', target: 'B2',
  minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6], ...overrides,
})

function view(state: LearningState) {
  const course = catalog.en
  return renderToStaticMarkup(createElement(SkillProfile, {
    state, course, plan: dailyPlan(state, course, now, 'Europe/Istanbul'), now, timeZone: 'Europe/Istanbul',
    onSkill: () => undefined, availableSkills: new Set<Skill>(['grammar', 'vocabulary', 'reading', 'listening', 'writing', 'speaking']),
  }))
}

test('unassessed profiles separate a self estimate and goal without assigning a band to skills', () => {
  const state = initialState(profile({ selfEstimateUnknown: true }))
  const html = view(state)
  expect(html).toContain('Başlangıç tahmini')
  expect(html).toContain('Belirtilmedi')
  expect(html).toContain('Hedef seviyesi')
  expect(html).toContain('B2')
  expect(html).toContain('Henüz ölçülmedi')
  expect(html).not.toContain('skill-band-readout')
})

test('independent placement bands stay skill-specific and disclose limits', () => {
  const ids = ['en.assess.b1.g1', 'en.assess.b1.gp1', 'en.assess.b1.v1', 'en.assess.b1.vr1', 'en.assess.b1.r1', 'en.assess.b1.r3']
  const samples = ids.map((itemId) => {
    const item = assessmentBank.find((candidate) => candidate.id === itemId)!
    const exercise = item.exercise!
    return { itemId, at: now, stage: 'mini' as const, status: 'answered' as const,
      answer: sampleAnswers([{ exercise }])[exercise.id], result: 'correct' as const,
      mode: 'text' as const, timing: 'before_teaching' as const }
  })
  const state = { ...initialState(profile()), placementAt: now,
    placementTrack: { bankVersion: 1 as const, policy: 'adaptive-v1' as const, route: 'en-b1' as const,
      origin: 'existing' as const, startedAt: now, completedAt: now, targetAtStart: 'B2' as const, samples } }
  const html = view(state)
  expect(html.match(/class="skill-band-readout"/g)).toHaveLength(3)
  expect(html).toContain('Bağımsız örneklerle uyumlu başlangıç önerisi')
  expect(html).toContain('Dinleme, yazma ve konuşma için CEFR bandı henüz ölçülmüyor')
  const listeningCard = html.slice(html.indexOf('Dinleme</h3>'), html.indexOf('Yazma</h3>'))
  expect(listeningCard).not.toContain('skill-band-readout')
})

test('recent learning and a pending open response remain visible in learner language', () => {
  const course = catalog.en
  let state = finishPlacement(initialState(profile()), course, sampleAnswers(course.placement), now)
  const lesson = course.unit.lessons[0]
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), now)
  const html = view(state)
  expect(html).toContain('Son çalışma')
  expect(html).toContain('Seviye henüz belirlenmedi')
  expect(html).not.toContain('skill-band-readout')
  expect(html).toContain('Değerlendirme bekliyor')
  expect(html).toContain('Değerlendirme ayrıntıları')
  expect(html).toContain('Yazılı yanıt · Değerlendirme bekliyor')
  expect(html).toContain('Destek bilgisi yok')
  expect(html).not.toContain('<span>Başlangıç örneği ·')
})

test('v1-v5 backups preserve the profile estimate, target and assessment history for display', () => {
  const course = catalog.en
  const state = finishPlacement(initialState(profile()), course, sampleAnswers(course.placement), now)
  for (const schemaVersion of [1, 2, 3, 4, 5]) {
    const prior = schemaVersion === 1 ? { ...state, reviewHistory: undefined, skippedListening: undefined } : state
    const restored = parseBackup(JSON.stringify({ schemaVersion, state: prior }))
    expect(restored.profile).toMatchObject({ estimate: 'B1', target: 'B2' })
    expect(view(restored)).toContain('Başlangıç değerlendirmesi ayrıntıları')
  }
})
