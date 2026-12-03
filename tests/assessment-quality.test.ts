import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { assessmentBank, previousAssessmentItems } from '../src/content/assessment/bank'
import { catalog } from '../src/content/catalog'
import type { Exercise } from '../src/content/schema'
import { assessmentDraftItem, currentAssessmentAnswer, placementDraftContent, validPlacementTrack } from '../src/domain/adaptive-placement'
import { assess, assessmentMode } from '../src/domain/assessment'
import type { Language } from '../src/domain/model'
import { initialState } from '../src/domain/state'
import { studyContentRevision } from '../src/domain/study-session'
import { parseBackup, exportBackup } from '../src/persistence/repository'

function findItem(id: string) {
  return assessmentBank.find((item) => item.id === id)!
}

test('answers and explanations match the audited EN and RU prompts', () => {
  const lesson = catalog.en.unit.lessons.find(({ id }) => id === 'en.experience')!
  const captain = lesson.pedagogy!.checks[0].delayed[0]
  expect(assessmentMode(captain)).toBe('controlled_production')
  for (const form of ['has organised', '  Has organized! ']) expect(assess(captain, form, 'en').outcome).toBe('correct')
  for (const form of ['have organized', 'has organize', 'organized']) expect(assess(captain, form, 'en').outcome).toBe('incorrect')
  expect(captain.explanation).toContain('Our captain')
  expect(captain.explanation).toContain('So far')

  const look = findItem('en.assess.b1.v3').exercise!
  expect(assessmentMode(look)).toBe('fixed_response')
  expect(assess(look, 'Investigate the problem', 'en').outcome).toBe('correct')
  expect(assess(look, 'Tell the customer it is fixed', 'en').outcome).toBe('incorrect')
  expect(look.explanation).toContain('sorunu incelemek')
  const report = findItem('ru.assess.b1.g1').exercise!
  expect(assess(report, 'написала', 'ru').outcome).toBe('correct')
  expect(assess(report, 'писала', 'ru').outcome).toBe('incorrect')
  expect(report.explanation).toContain('o saate kadar yazıp bitirdiğini')
  expect(report.explanation).not.toMatch(/gönder/)

  const gate = catalog.en.unit.lessons.find(({ id }) => id === 'en.venue-rules')!.pedagogy!.checks[0].delayed[0]
  expect(assess(gate, 'You must not enter through the locked pool gate.', 'en').outcome).toBe('correct')
  expect(assess(gate, "You don't have to enter through the locked pool gate.", 'en').outcome).toBe('incorrect')
  expect(gate.explanation).toContain('havuz kapısından giriş yasak')
  const price = catalog.ru.unit.lessons.find(({ id }) => id === 'ru.market-basket')!.pedagogy!.checks[1].delayed[1]
  expect(assess(price, '90 рублей за 100 граммов.', 'ru').outcome).toBe('correct')
  expect(assess(price, '90 рублей за 200 граммов.', 'ru').outcome).toBe('incorrect')
  expect(price.explanation).toContain('yüz gram için')
  expect(assessmentMode(lesson.production)).toBe('open_production')
  expect(assess(lesson.production, 'One possible response.', 'en').outcome).toBe('review_required')
})

test('old placement selections and draft revisions remain recognizable', () => {
  const at = '2026-11-30T10:00:00.000Z'
  const current = findItem('en.assess.b1.v3')
  const previous = previousAssessmentItems.get(current.id)!
  const base = initialState({ id: '618c91a1-984b-4e77-a126-27cd70b6e75a', language: 'en', estimate: 'B1',
    target: 'B2', minutes: 20, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const track = { bankVersion: 2 as const, route: 'en-b1' as const, origin: 'new' as const, policy: 'adaptive-v1' as const,
    startedAt: at, finishedAt: at, targetAtStart: 'B2' as const, samples: [] }
  const revision = studyContentRevision(placementDraftContent(track, previous))
  expect(assessmentDraftItem(track, current, revision)).toBe(previous)
  expect(currentAssessmentAnswer(current, previous, 'Investigate what caused it')).toBe('Investigate the problem')
  const state = { ...base, placementAt: at, placementTrack: { ...track, samples: [{
    itemId: current.id, status: 'answered' as const, stage: 'followup' as const, mode: 'text' as const,
    timing: 'before_teaching' as const, at, answer: 'Investigate what caused it', result: 'correct' as const,
  }] } }
  expect(validPlacementTrack(state)).toBe(true)
  expect(parseBackup(exportBackup(state))).toEqual(state)
})

type FeedbackCandidate = { file: string; exercise: Exercise; language: Language }
function feedbackWarnings(items: FeedbackCandidate[]) {
  return items.flatMap(({ file, exercise, language }) => {
    if (exercise.kind !== 'fill' && exercise.kind !== 'short') return []
    const format = (value: string) => value.toLocaleLowerCase(language).normalize('NFC')
    const normalized = exercise.accepted.map(format)
    const duplicate = exercise.accepted.some((answer, index) => exercise.accepted.slice(index + 1)
      .some((later) => assess({ ...exercise, accepted: [answer] }, later, language).outcome === 'correct'))
    const mentionsSiblingAnswer = items.some(({ exercise: other }) =>
      other.id !== exercise.id && other.explanation === exercise.explanation &&
      (other.kind === 'fill' || other.kind === 'short') && other.accepted.map(format).some((answer) =>
        answer.length >= 8 && answer.includes(' ') && !normalized.some((value) => value.includes(answer)) &&
        !format(exercise.prompt).includes(answer) && format(exercise.explanation).includes(answer)))
    return [
      ...(duplicate ? [{ file, id: exercise.id, issue: 'Aynı karşılaştırma sonucunu veren cevaplar' }] : []),
      ...(mentionsSiblingAnswer ? [{ file, id: exercise.id, issue: 'Paylaşılan açıklama başka bir maddenin yanıtını içeriyor' }] : []),
    ]
  })
}

test('reports review candidates by source and item without treating them as semantic errors', () => {
  const groups: FeedbackCandidate[][] = []
  const root = 'src/content'
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|json)$/.test(file) && !file.startsWith('vocabulary'))
    .map((file) => join(root, file)).sort()
    .map((file) => ({ file, text: readFileSync(file, 'utf8') }))
  for (const language of ['en', 'ru'] as const) {
    const band = language === 'en' ? ['B1', 'B2'] : ['A1', 'B1']
    for (const lesson of catalog[language].unit.lessons.filter(({ objective }) => band.includes(objective.level))) {
      const key = lesson.id.replaceAll('.', '\\.')
      const declaration = new RegExp(`["']?(?:id|lessonId)["']?\\s*:\\s*["']${key}["']`)
      const lessonSource = sources.find(({ text }) => declaration.test(text))?.file ?? 'src/content/catalog.ts'
      groups.push((lesson.pedagogy?.checks ?? []).flatMap(({ transfer, delayed }) => [...transfer, ...delayed])
        .map((exercise) => ({
          file: sources.find(({ text }) => text.includes(exercise.id) && text.includes(exercise.explanation))?.file ?? lessonSource,
          exercise, language,
        })))
    }
    groups.push(assessmentBank.filter((item) => item.id.startsWith(language + '.') && band.includes(item.band))
      .flatMap(({ exercise }) => exercise ? [{ file: 'src/content/assessment/bank.ts', exercise, language }] : []))
  }
  const fixture: FeedbackCandidate[] = [{
    file: 'fixture/feedback.ts', language: 'en',
    exercise: { id: 'first', kind: 'fill', skill: 'grammar', prompt: 'I ___ the book.', accepted: ['have read', 'HAVE READ!'],
      explanation: 'Here use have read.' },
  }, {
    file: 'fixture/feedback.ts', language: 'en',
    exercise: { id: 'second', kind: 'fill', skill: 'grammar', prompt: 'She ___ the letter.', accepted: ['has opened'],
      explanation: 'Here use have read.' },
  }]
  expect(feedbackWarnings(fixture)).toEqual([
    { file: 'fixture/feedback.ts', id: 'first', issue: 'Aynı karşılaştırma sonucunu veren cevaplar' },
    { file: 'fixture/feedback.ts', id: 'second', issue: 'Paylaşılan açıklama başka bir maddenin yanıtını içeriyor' },
  ])
  expect(groups.flat().length).toBeGreaterThan(300)
  const warnings = groups.flatMap(feedbackWarnings)
  if (process.env.LANGUAGE_OS_FEEDBACK_REPORT === '1') console.table(warnings)
  expect(warnings.some(({ id }) => id === 'en.experience.overview.delayed.1')).toBe(false)
})
