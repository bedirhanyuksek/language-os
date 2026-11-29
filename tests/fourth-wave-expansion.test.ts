import { expect, test } from 'vitest'
import enWave from '../src/content/packs/en-mvp2b-fourth-wave.json'
import ruWave from '../src/content/packs/ru-mvp2b-fourth-wave.json'
import esWave from '../src/content/packs/es-mvp2b-fourth-wave.json'
import { catalog, createCatalog } from '../src/content/catalog'
import { packedLessons } from '../src/content/curriculum/packs'
import { vocabularyIndex } from '../src/content/vocabulary'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishPlacement, isUnlocked, masteryFor } from '../src/domain/progress'
import { initialState, type Profile } from '../src/domain/state'
import { sampleAnswers } from './teaching-fixture'

const waves = { en: enWave, ru: ruWave, es: esWave } as const
const profile: Profile = {
  id: '2b4c50e8-9392-4db1-a871-10d76752d700', language: 'en', estimate: 'B1', target: 'B2',
  minutes: 20, goals: ['general'], days: [1, 2, 3, 4, 5],
}
const at = '2026-11-30T10:00:00.000Z'
const day = 86_400_000

test('fourth-wave lessons have the planned bands, stable prerequisites, and separate practice stages', () => {
  for (const [language, wave] of Object.entries(waves)) {
    const ids = new Set(wave.lessons.map(({ id }) => id))
    const before = createCatalog(packedLessons.filter(({ language: packLanguage, entry }) =>
      packLanguage !== language || !ids.has(entry.id)))[language as keyof typeof catalog]
    const after = catalog[language as keyof typeof catalog]

    expect(wave.lessons).toHaveLength(language === 'en' ? 10 : 8)
    expect(after.unit.lessons.filter(({ id }) => !ids.has(id))).toEqual(before.unit.lessons)
    expect(after.placement).toEqual(before.placement)
    const normalize = (term: string) => term.normalize('NFC').trim().toLocaleLowerCase(language)
    const existingTerms = new Set(before.unit.lessons.flatMap(({ vocabulary }) =>
      vocabulary.map(({ term }) => normalize(term))))
    const index = vocabularyIndex(after)
    expect(wave.lessons.map(({ level }) => level).sort()).toEqual(
      (language === 'en'
        ? ['B1', 'B1', 'B1', ...Array(7).fill('B2')]
        : language === 'ru'
          ? ['A1', 'A1', ...Array(6).fill('A2')]
          : ['A1', 'A1', 'A1', ...Array(5).fill('A2')]).sort(),
    )

    for (const { id } of wave.lessons) {
      const lesson = after.unit.lessons.find((item) => item.id === id)!
      expect(lesson.prerequisites.length, id).toBeGreaterThan(0)
      for (const prerequisiteId of lesson.prerequisites) {
        expect(after.unit.lessons.some(({ objective }) => objective.id === prerequisiteId), `${id}: ${prerequisiteId}`).toBe(true)
      }
      expect(lesson.teaching?.audioMode, id).toBe('script-practice')
      expect(lesson.pedagogy?.reviewAfterHours, id).toBeGreaterThanOrEqual(24)
      expect(lesson.pedagogy?.checks.flatMap(({ transfer }) => transfer).length, id).toBeGreaterThan(0)
      expect(lesson.pedagogy?.checks.flatMap(({ delayed }) => delayed).length, id).toBeGreaterThan(0)
      expect(lesson.production.kind, id).toBe('open')
      expect(lesson.vocabulary).toHaveLength(3)
      for (const [wordIndex, card] of lesson.vocabulary.entries()) {
        const term = normalize(card.term)
        expect(existingTerms.has(term), `${id}: ${card.term}`).toBe(false)
        existingTerms.add(term)
        expect(card.id).toBe(`${id}.word.${wordIndex + 1}`)
        expect(index.get(card.id)?.sense, `${id}: ${card.id}`).toBeDefined()
        expect(index.get(card.id)?.sense?.links[0]).toMatchObject({
          cardId: card.id, lessonId: id, objectiveId: lesson.objective.id, band: lesson.objective.level,
        })
      }
    }
  }
})

test.each(Object.entries(waves))('%s planner keeps fourth-wave lessons behind unmet prerequisites', (language, wave) => {
  const course = catalog[language as keyof typeof catalog]
  const learner: Profile = {
    ...profile, language: language as Profile['language'],
    estimate: language === 'en' ? 'B1' : 'A1', target: language === 'en' ? 'B2' : 'A2',
  }
  const state = initialState(learner)
  const newIds = new Set(wave.lessons.map(({ id }) => id))
  for (const { id } of wave.lessons) {
    const lesson = course.unit.lessons.find((item) => item.id === id)!
    expect(isUnlocked(state, course, lesson), id).toBe(false)
  }
  const plan = dailyPlan(state, course, at, 'Europe/Istanbul')
  if ('lessonId' in plan) expect(newIds.has(plan.lessonId)).toBe(false)
})

test.each(Object.entries(waves))('%s planner offers a fourth-wave lesson after its prerequisites are completed', (language, wave) => {
  const course = catalog[language as keyof typeof catalog]
  const learner: Profile = {
    ...profile, language: language as Profile['language'],
    estimate: language === 'en' ? 'B1' : 'A1', target: language === 'en' ? 'B2' : 'A2',
  }
  const target = course.unit.lessons.find(({ id }) => id === wave.lessons[0].id)!
  const closure = new Set<string>()
  const collect = (lesson: typeof target) => {
    for (const prerequisiteId of lesson.prerequisites) {
      const prerequisite = course.unit.lessons.find(({ objective }) => objective.id === prerequisiteId)
      if (!prerequisite) throw new Error(`${lesson.id} has an unpublished prerequisite ${prerequisiteId}`)
      if (closure.has(prerequisite.id)) continue
      closure.add(prerequisite.id)
      collect(prerequisite)
    }
  }
  collect(target)
  const ancestors = course.unit.lessons.filter(({ id }) => closure.has(id))
  const directPrerequisiteIds = new Set(target.prerequisites.flatMap((objectiveId) => {
    const prerequisite = course.unit.lessons.find(({ objective }) => objective.id === objectiveId)
    return prerequisite ? [prerequisite.id] : []
  }))
  const focusedCourse = { ...course, unit: { ...course.unit,
    lessons: course.unit.lessons.filter(({ id }) => directPrerequisiteIds.has(id) || id === target.id) } }
  let state = finishPlacement(initialState(learner), course, sampleAnswers(course.placement), at)

  for (const lesson of ancestors) {
    const conceptAttempts = lesson.concepts.map((concept) => {
      const exercise = concept.variants.find(({ kind }) => kind !== 'open')
      if (!exercise) throw new Error(`No closed assessment item for prerequisite ${lesson.id}`)
      const answer = sampleAnswers([{ exercise }])[exercise.id]
      return {
        id: `${lesson.id}.seed.${exercise.id}`, contentVersion: course.version as 1 | 2,
        exerciseId: exercise.id, conceptId: concept.id, context: 'lesson' as const, lessonId: lesson.id,
        answer, at, evidence: { outcome: 'correct' as const,
          observation: ['single', 'multiple', 'matching'].includes(exercise.kind) ? 'recognition' as const : 'controlled_production' as const,
          skill: exercise.skill, source: 'learner_text' as const, confidence: 'high' as const },
      }
    })
    const transferAttempts = (lesson.pedagogy?.checks ?? []).flatMap(({ conceptId, transfer }) => {
      const exercise = transfer.find(({ kind }) => kind !== 'open')
      if (!exercise) throw new Error(`No closed transfer item for prerequisite ${lesson.id}`)
      return [{
        id: `${lesson.id}.seed.${exercise.id}`, contentVersion: course.version as 1 | 2,
        exerciseId: exercise.id, conceptId, context: 'transfer' as const, lessonId: lesson.id,
        answer: sampleAnswers([{ exercise }])[exercise.id], at,
        evidence: { outcome: 'correct' as const, observation: 'controlled_production' as const,
          skill: exercise.skill, source: 'learner_text' as const, confidence: 'high' as const },
      }]
    })
    const vocabularyUseAttempts = (lesson.pedagogy?.vocabulary ?? []).map(({ cardId, use }) => ({
      id: `${lesson.id}.seed.${use.id}`, contentVersion: course.version as 1 | 2,
      exerciseId: use.id, conceptId: cardId, context: 'vocabulary' as const, lessonId: lesson.id,
      answer: sampleAnswers([{ exercise: use }])[use.id], at,
      evidence: { outcome: 'review_required' as const, observation: 'free_production' as const,
        skill: use.skill, source: 'learner_text' as const, confidence: 'low' as const },
    }))
    const productionAttempt = lesson.pedagogy ? [{
      id: `${lesson.id}.seed.${lesson.production.id}`, contentVersion: course.version as 1 | 2,
      exerciseId: lesson.production.id, conceptId: lesson.objective.id, context: 'lesson' as const, lessonId: lesson.id,
      answer: lesson.production.sample, at,
      evidence: { outcome: 'review_required' as const, observation: 'free_production' as const,
        skill: lesson.production.skill, source: 'learner_text' as const, confidence: 'low' as const },
    }] : []
    const readingAttempt = lesson.pedagogy ? [{
      id: `${lesson.id}.seed.${lesson.pedagogy.reading.question.id}`, contentVersion: course.version as 1 | 2,
      exerciseId: lesson.pedagogy.reading.question.id, conceptId: lesson.objective.id,
      context: 'reading' as const, lessonId: lesson.id,
      answer: sampleAnswers([{ exercise: lesson.pedagogy.reading.question }])[lesson.pedagogy.reading.question.id], at,
      evidence: { outcome: 'correct' as const, observation: 'recognition' as const, skill: 'reading' as const,
        source: 'learner_text' as const, confidence: 'high' as const },
    }] : []
    state = { ...state,
      attempts: [...state.attempts, ...conceptAttempts, ...transferAttempts, ...vocabularyUseAttempts, ...productionAttempt, ...readingAttempt],
      skippedListening: lesson.pedagogy ? [...state.skippedListening, lesson.id] : state.skippedListening,
      skippedSpeaking: lesson.speaking ? [...state.skippedSpeaking, lesson.id] : state.skippedSpeaking,
    }
    expect(isUnlocked(state, course, lesson), `${lesson.id} prerequisites`).toBe(true)
    expect(masteryFor(state, lesson).status, lesson.id).toBe('ready')
  }

  expect(isUnlocked(state, course, target)).toBe(true)
  const plan = dailyPlan(state, focusedCourse, at, 'Europe/Istanbul', false)
  expect('lessonId' in plan ? plan.lessonId : undefined).toBe(target.id)
})

test.each(Object.entries(waves))('%s fourth-wave delayed checks wait at least 24 hours', (language, wave) => {
  const course = catalog[language as keyof typeof catalog]
  for (const { id } of wave.lessons) {
    const lesson = course.unit.lessons.find((item) => item.id === id)!
    const transferAttempts = lesson.pedagogy!.checks.flatMap(({ conceptId, transfer }) => transfer.slice(0, 1).map((exercise) => ({
      id: `${id}.test.${exercise.id}`, contentVersion: course.version as 1 | 2,
      exerciseId: exercise.id, conceptId, context: 'transfer' as const, lessonId: id,
      answer: sampleAnswers([{ exercise }])[exercise.id], at,
      evidence: { outcome: 'correct' as const, observation: 'controlled_production' as const,
        skill: exercise.skill, source: 'learner_text' as const, confidence: 'high' as const },
    })))
    expect(transferAttempts.length, id).toBe(lesson.pedagogy!.checks.length)
    const afterTransfer = { ...initialState({
      ...profile, language: language as Profile['language'],
      estimate: language === 'en' ? 'B1' : 'A1', target: language === 'en' ? 'B2' : 'A2',
    }), attempts: transferAttempts }

    expect(phaseTasks(afterTransfer, lesson, 'delayed', new Date(Date.parse(at) + day - 1).toISOString()), id).toHaveLength(0)
    expect(phaseTasks(afterTransfer, lesson, 'delayed', new Date(Date.parse(at) + day).toISOString()).length, id)
      .toBeGreaterThan(0)
  }
})
