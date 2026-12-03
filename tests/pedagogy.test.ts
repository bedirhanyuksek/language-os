import { completePrerequisites, teachWords } from './teaching-fixture'
import { existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { baselineCatalog, catalog, publishCourse } from '../src/content/catalog'
import { previousCurriculumExercises } from '../src/content/curriculum/practice-history'
import { modelAudio } from '../src/content/teaching'
import type { Course, Exercise, Lesson } from '../src/content/schema'
import { bridgeLesson, nextDiagnostic } from '../src/domain/diagnostic'
import { assess, mapPlacement } from '../src/domain/assessment'
import type { Answer, PedagogyPhase } from '../src/domain/model'
import { canAccelerate, phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishDiagnostic, finishLesson, finishPedagogy, finishPlacement, finishTypedReview, isUnlocked, lessonTasks, masteryFor } from '../src/domain/progress'
import { initialState, type LearningState } from '../src/domain/state'
import { phaseMinutes, resolveExerciseStudy, studyContentRevision, type StudyDraft } from '../src/domain/study-session'
import { PedagogyResults } from '../src/features/PedagogyView'
import { exportBackup, parseBackup } from '../src/persistence/repository'

const at = '2026-11-13T10:00:00.000Z'
const next = '2026-11-14T10:00:00.000Z'
const later = '2026-11-15T10:00:00.000Z'
const en = catalog.en
const [first, second] = en.unit.lessons

function correct(exercise: Exercise): Answer {
  if (exercise.kind === 'open') return exercise.sample
  if (exercise.kind === 'fill' || exercise.kind === 'short') return exercise.accepted[0]
  return exercise.accepted
}

const answers = (items: { exercise: Exercise }[]) =>
  Object.fromEntries(items.map(({ exercise }) => [exercise.id, correct(exercise)]))

function start(course = en, changes = {}) {
  const state = initialState({
    id: '70cc9225-b0a1-41ef-8172-195d23e455c6', language: course.language, estimate: course.level,
    target: 'B2+', minutes: 180, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  })
  return finishPlacement(state, course, { ...answers(course.placement), ...changes }, at)
}

function runPhase(state: LearningState, lesson: Lesson, phase: PedagogyPhase, date = at, overrides = {}, course: Course = en) {
  return finishPedagogy(state, course, lesson, phase, { ...answers(phaseTasks(state, lesson, phase, date)), ...overrides },
    date, phase === 'listening' ? 'played' : undefined)
}

function write(state: LearningState, lesson = first) {
  state = teachWords(state, en, lesson, at)
  return finishLesson(state, en, lesson, { [lesson.production.id]: correct(lesson.production) }, at)
}

function teachFirst() {
  const state = start(en, { 'en.placement.1': 'have led' })
  const guided = finishLesson(state, en, first, answers(lessonTasks(state, first)), at)
  return runPhase(write(guided), first, 'transfer')
}

function finishInput(state: LearningState, lesson = first) {
  const read = runPhase(state, lesson, 'reading')
  const listen = runPhase(read, lesson, 'listening')
  return runPhase(listen, lesson, 'revision')
}

describe('adaptive evidence', () => {
  it('offers a next-day guided retry after two consecutive controlled misses without unlocking the child lesson', () => {
    const diagnosticMisses = Object.fromEntries(en.placement.filter(({ diagnosticConceptId }) => diagnosticConceptId)
      .map(({ exercise }) => [exercise.id, 'Bilmiyorum']))
    const placed = start(en, diagnosticMisses)
    const state = { ...placed, profile: { ...placed.profile, estimate: 'A1' as const, target: 'A2' as const } }
    const identity = en.unit.lessons.find(({ id }) => id === 'en.identity')!
    const child = en.unit.lessons.find(({ id }) => id === 'en.cafe')!

    expect(dailyPlan(state, en, at, 'Europe/Istanbul')).toMatchObject({ kind: 'lesson', lessonId: identity.id })
    expect(isUnlocked(state, en, child)).toBe(false)
    const firstTasks = lessonTasks(state, identity)
    expect(firstTasks.length).toBeGreaterThan(0)
    const firstAnswers = answers(firstTasks)
    firstAnswers[firstTasks[0].exercise.id] = 'Bilmiyorum'
    const firstMiss = finishLesson(state, en, identity, firstAnswers, at)
    expect(masteryFor(firstMiss, identity).status).toBe('developing')
    expect(isUnlocked(firstMiss, en, child)).toBe(false)

    const secondTasks = lessonTasks(firstMiss, identity)
    expect(secondTasks[0].conceptId).toBe(firstTasks[0].conceptId)
    expect(secondTasks[0].exercise.id).not.toBe(firstTasks[0].exercise.id)
    const secondAnswers = answers(secondTasks)
    secondAnswers[secondTasks[0].exercise.id] = 'Bilmiyorum'
    const secondMiss = finishLesson(firstMiss, en, identity, secondAnswers, next)
    expect(masteryFor(secondMiss, identity).status).toBe('developing')
    expect(isUnlocked(secondMiss, en, child)).toBe(false)

    expect(dailyPlan(secondMiss, en, later, 'Europe/Istanbul')).toMatchObject({ kind: 'practice', lessonId: identity.id })
    const retryTasks = lessonTasks(secondMiss, identity)
    expect(retryTasks.map(({ exercise }) => exercise.id)).toContain(firstTasks[0].exercise.id)
    const guided = finishLesson(secondMiss, en, identity, answers(retryTasks), later)
    expect(guided.attempts.filter(({ exerciseId }) => exerciseId === firstTasks[0].exercise.id)).toHaveLength(2)
    expect(parseBackup(exportBackup(guided))).toEqual(guided)
    expect(masteryFor(guided, identity).status).toBe('developing')
    expect(isUnlocked(guided, en, child)).toBe(false)

    const vocabulary = phaseTasks(guided, identity, 'vocabulary', later)
    expect(vocabulary.length).toBeGreaterThan(0)
    const prepared = finishPedagogy(guided, en, identity, 'vocabulary', answers(vocabulary), later)
    expect(isUnlocked(prepared, en, child)).toBe(false)
    expect(lessonTasks(prepared, identity).map(({ exercise }) => exercise.id)).toContain(identity.production.id)

    const drafted = finishLesson(prepared, en, identity, { [identity.production.id]: correct(identity.production) }, later)
    expect(isUnlocked(drafted, en, child)).toBe(false)
    const transfer = phaseTasks(drafted, identity, 'transfer', later)
    expect(transfer.map(({ exercise }) => exercise.id)).toEqual(expect.arrayContaining(
      identity.pedagogy!.checks.map(({ transfer: samples }) => samples[0].id)))
    const transferred = finishPedagogy(drafted, en, identity, 'transfer', answers(transfer), later)
    expect(masteryFor(transferred, identity).status).toBe('ready')
    expect(isUnlocked(transferred, en, child)).toBe(true)
  })

  it.each(Object.values(catalog))('requires guided production before an independent $language draft', (course) => {
    const changes = Object.fromEntries(course.placement.filter(({ diagnosticConceptId }) => diagnosticConceptId)
      .map(({ exercise }) => [exercise.id, 'Bilmiyorum']))
    const initial = start(course, changes)
    const plan = dailyPlan(initial, course, at, 'Europe/Istanbul')
    expect(plan.kind).toBe('lesson')
    if (plan.kind !== 'lesson') throw new Error('Expected a lesson')
    const lesson = course.unit.lessons.find(({ id }) => id === plan.lessonId)!
    const tasks = lessonTasks(initial, lesson)
    const draft = { [lesson.production.id]: correct(lesson.production) }
    expect(() => finishLesson(initial, course, lesson, { ...answers(tasks), ...draft }, at)).toThrow()
    const firstTask = tasks[0]
    const wrong = { ...answers(tasks), [firstTask.exercise.id]: 'Bilmiyorum' }
    const failed = finishLesson(initial, course, lesson, wrong, at)
    expect(dailyPlan(failed, course, next, 'Europe/Istanbul')).toMatchObject({ kind: 'practice', lessonId: lesson.id })
    expect(() => finishLesson(failed, course, lesson, draft, next)).toThrow()
    expect(() => runPhase(failed, lesson, 'transfer', next, {}, course)).toThrow(/rehberli/)
    const retry = lessonTasks(failed, lesson)
    expect(retry.map(({ exercise }) => exercise.id)).not.toContain(firstTask.exercise.id)
    const failedAgain = finishLesson(failed, course, lesson, { [retry[0].exercise.id]: 'Bilmiyorum' }, next)
    expect(dailyPlan(failedAgain, course, later, 'Europe/Istanbul')).toMatchObject({ kind: 'practice', lessonId: lesson.id })
    const supportedRetry = lessonTasks(failedAgain, lesson)
    expect(supportedRetry.map(({ exercise }) => exercise.id)).toContain(firstTask.exercise.id)
    const recovered = finishLesson(failedAgain, course, lesson, answers(supportedRetry), later)
    expect(masteryFor(recovered, lesson).status).toBe('developing')
    expect(lessonTasks(recovered, lesson)).toEqual([])
    expect(() => finishLesson(recovered, course, lesson, draft, later)).toThrow()
    const guided = finishLesson(failed, course, lesson, answers(retry), later)
    expect(lessonTasks(guided, lesson)).toEqual([])
    const repaired = teachWords(guided, course, lesson, later)
    expect(lessonTasks(repaired, lesson).map(({ exercise }) => exercise.id)).toEqual([lesson.production.id])
    const written = finishLesson(repaired, course, lesson, draft, later)
    expect(written.attempts.at(-1)?.evidence).toMatchObject({ observation: 'free_production', outcome: 'review_required' })
    expect(parseBackup(exportBackup(written))).toEqual(written)
  })

  it.each(Object.values(catalog))('uses recognition plus production to shorten the $language path', (course) => {
    const state = start(course)
    const lesson = course.unit.lessons[0]
    expect(canAccelerate(state, course, lesson)).toBe(true)
    expect(dailyPlan(state, course, at, 'Europe/Istanbul')).toMatchObject({ kind: 'pedagogy', phase: 'vocabulary' })
    const prepared = teachWords(state, course, lesson, at)
    const tested = runPhase(prepared, lesson, 'transfer', at, {}, course)
    expect(lessonTasks(tested, lesson).map(({ exercise }) => exercise.kind)).toEqual(['open'])
    expect(masteryFor(tested, lesson).status).toBe('ready')
  })

  it('does not accelerate on recognition alone and uses a new production example after an error', () => {
    const state = start(en, { 'en.diagnostic.2': 'led' })
    expect(canAccelerate(state, en, first)).toBe(false)
    expect(dailyPlan(state, en, at, 'Europe/Istanbul')).toMatchObject({ kind: 'lesson' })
    const guided = finishLesson(state, en, first, answers(lessonTasks(state, first)), at)
    const retry = runPhase(write(guided), first, 'transfer', at, { 'en.experience.overview.transfer.1': 'have lead' })
    expect(masteryFor(retry, first).status).toBe('developing')
    expect(phaseTasks(retry, first, 'transfer', at).map(({ exercise }) => exercise.id)).toEqual(['en.experience.overview.transfer.2'])
    const saved = runPhase(retry, first, 'transfer')
    expect(saved.attempts.find(({ exerciseId }) => exerciseId === first.production.id)?.evidence.outcome).toBe('review_required')
    expect(masteryFor(saved, first).status).toBe('ready')
  })

  it('routes a mapped previous-tense error to a prerequisite and returns to a new example', () => {
    const state = teachFirst()
    const guided = finishLesson(state, en, second, answers(lessonTasks(state, second)), at)
    const mistaken = runPhase(write(guided, second), second, 'transfer', at, { 'en.sequence.prior.transfer.1': 'have put' })
    expect(dailyPlan(mistaken, en, at, 'Europe/Istanbul', false)).toMatchObject({ phase: 'foundation', reason: expect.stringContaining(first.title) })
    const repaired = runPhase(mistaken, second, 'foundation')
    expect(phaseTasks(repaired, second, 'transfer', at)[0].exercise.id).toBe('en.sequence.prior.transfer.2')
  })

  it('waits 24 hours and uses a different context after a failed delayed check', () => {
    const state = finishInput(teachFirst())
    expect(phaseTasks(state, first, 'delayed', at)).toEqual([])
    const due = phaseTasks(state, first, 'delayed', next)
    expect(due.map(({ exercise }) => exercise.id)).toEqual(['en.experience.overview.delayed.1', 'en.experience.detail.delayed.1'])
    const missed = runPhase(state, first, 'delayed', next, { 'en.experience.detail.delayed.1': 'have left' })
    expect(masteryFor(missed, first).status).toBe('ready')
    expect(phaseTasks(missed, first, 'delayed', next)).toEqual([])
    expect(phaseTasks(missed, first, 'delayed', later).map(({ exercise }) => exercise.id)).toEqual(['en.experience.detail.delayed.2'])
    expect(masteryFor(runPhase(missed, first, 'delayed', later), first).status).toBe('retained')
  })
})

function prepareTransfer(course: Course, lesson: Lesson) {
  const unlocked = completePrerequisites(start(course), course, lesson, at)
  const guided = finishLesson(unlocked, course, lesson, answers(lessonTasks(unlocked, lesson)), at)
  const prepared = teachWords(guided, course, lesson, at)
  return finishLesson(prepared, course, lesson, answers(lessonTasks(prepared, lesson)), at)
}

describe('delayed checks in a new context', () => {
  it.each([
    {
      language: 'ru', lessonId: 'ru.contact-check', form: 'form.2', transferContext: '20',
      items: [
        { context: 'Spor salonunda', accepted: ['Последние две цифры — восемь и шесть. Правильно?'],
          rejected: ['Последние две цифры — шесть и восемь. Правильно?'], feedback: 'Правильно?', previous: null },
        { context: 'Kütüphanede', accepted: ['Последние две цифры — четыре и семь. Правильно?',
          'Две последние цифры — четыре и семь, верно?'],
        rejected: ['Последние две цифры — семь и четыре. Правильно?', 'Последние две цифры — четыре и восемь. Правильно?',
          'Последние две цифры — четыре и семь.', 'Это фамилия?'], feedback: 'четыре ve семь', previous: 'Это фамилия?' },
      ],
    },
    {
      language: 'en', lessonId: 'en.report', form: 'form.1', transferContext: 'invoice',
      items: [
        { context: 'Sergi girişinde', accepted: ['had paid', 'had already paid'], rejected: ['paid', 'would pay', 'was paying'],
          feedback: 'Bağlantı 09.00’da geldi', previous: 'had paid' },
        { context: 'Tiyatro görevlisi', accepted: ['had written', 'had already written'], rejected: ['wrote', 'would write', 'was writing'],
          feedback: 'Tatbikat 16.15’te başladığında kayıt zaten yazılmıştı', previous: 'had written' },
      ],
    },
    {
      language: 'en', lessonId: 'en.make-it-up', form: 'form.1', transferContext: 'Sorry I can’t',
      items: [
        { context: 'Mahalle kütüphanesindeki',
          accepted: ["I'm sorry I can't help today. I can put the chairs away tomorrow.", "Sorry I can't help today. I'll put the chairs away tomorrow."],
          rejected: ["Sorry I can't help today.", 'I can put the chairs away tomorrow.', "Sorry I can't call in the morning"],
          feedback: 'somut bir telafi', previous: "Sorry I can't call in the morning" },
        { context: 'pikniğe', accepted: ["I'm sorry I can't bring the cake. Can I bring some fruit instead?"],
          rejected: ["I'm sorry I can't bring the cake.", "I'm sorry I can't bring the cake. I'll bring chairs instead.", 'catch'],
          feedback: 'pasta yerine', previous: 'catch' },
      ],
    },
    {
      language: 'en', lessonId: 'en.make-it-up', form: 'form.2', transferContext: 'Could we ile başla',
      items: [
        { context: 'Mahalle korosunun',
          accepted: ["I'm sorry I can't make it tonight. Could we rehearse tomorrow at six?", "Sorry I can't come tonight. How about rehearsing tomorrow at six?"],
          rejected: ['Could we rehearse tomorrow at six?', "Sorry I can't come tonight. Could we rehearse tomorrow at seven?",
            "It's not my fault. Could we rehearse tomorrow at six?", 'Could we walk later instead'],
          feedback: 'grubun uygun olduğu tek zamanı', previous: 'Could we walk later instead' },
        { context: 'Komşuna',
          accepted: ["I'm sorry I can't meet you at the park. Could we meet at the library today?", "Sorry I can't come to the park. Can we meet at the library instead?"],
          rejected: ["Sorry I can't meet you at the park.", "Sorry I can't come to the park. Can we meet at the library next week?",
            'Could we wait outside instead'], feedback: 'aynı gün verebilmen', previous: 'Could we wait outside instead' },
      ],
    },
  ] as const)('assesses a fresh delayed scenario and preserves earlier versions for $lessonId ($form)', ({
    language, lessonId, form, transferContext, items,
  }) => {
    const course = catalog[language]
    const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
    const conceptId = `${lessonId}.${form}`
    const written = prepareTransfer(course, lesson)
    const transfer = phaseTasks(written, lesson, 'transfer', at).find((task) => task.conceptId === conceptId)!.exercise
    expect(transfer.prompt).toContain(transferContext)
    let state = runPhase(written, lesson, 'transfer', at, {}, course)
    state = runPhase(state, lesson, 'reading', at, {}, course)
    state = finishPedagogy(state, course, lesson, 'listening', {}, at, 'unavailable')
    state = runPhase(state, lesson, 'revision', at, {}, course)
    expect(state.attempts.at(-1)?.evidence.outcome).toBe('review_required')

    for (const [index, item] of items.entries()) {
      const date = index === 0 ? next : later
      const early = new Date(Date.parse(date) - 1).toISOString()
      expect(phaseTasks(state, lesson, 'delayed', early)).toEqual([])
      const tasks = phaseTasks(state, lesson, 'delayed', date)
      const { exercise } = tasks.find((task) => task.conceptId === conceptId)!
      expect(exercise.id).toBe(`${conceptId}.delayed.${index + 1}`)
      expect(exercise.prompt).toContain(item.context)
      expect(exercise.prompt).not.toContain(transferContext)
      if (lessonId === 'en.report') expect(exercise.prompt).not.toMatch(/past perfect/i)
      if (lessonId === 'en.make-it-up') expect(exercise.prompt).not.toMatch(/could we|sorry i can|instead/i)
      expect(exercise.explanation).toContain(item.feedback)
      for (const answer of item.accepted) expect(assess(exercise, answer, language).outcome, answer).toBe('correct')
      for (const answer of item.rejected) expect(assess(exercise, answer, language).outcome, answer).toBe('incorrect')
      const finished = runPhase(state, lesson, 'delayed', date, { [exercise.id]: item.accepted[0] }, course)
      expect(masteryFor(finished, lesson).status).toBe('retained')
      expect(parseBackup(exportBackup(finished)).attempts).toEqual(finished.attempts)

      if (item.previous) {
        const oldTasks = tasks.map((task) => ({ ...task, exercise: previousCurriculumExercises.get(task.exercise.id) ?? task.exercise }))
        const teaching = { ...lesson.teaching!, vocabulary: lesson.teaching!.vocabulary.filter(({ cardId }) =>
          !lesson.vocabulary.some((card) => card.id === cardId && card.supplemental)) }
        const context = [undefined, teaching, undefined]
        const contentRevision = studyContentRevision([oldTasks, ...context])
        const draft: StudyDraft = {
          id: '05a85747-9cdc-4e42-bee3-20e76e596eff', task: { kind: 'pedagogy', lessonId, phase: 'delayed' },
          reason: 'due_review', contentVersion: course.version, contentRevision, itemIds: oldTasks.map(({ exercise }) => exercise.id),
          minutes: phaseMinutes.delayed, budget: state.profile.minutes, openedAt: date, updatedAt: date, revision: 1,
          step: 0, plays: 0, elapsedSeconds: 10, supports: {}, answers: { [exercise.id]: item.previous },
        }
        const restored = parseBackup(exportBackup({ ...state, studyDrafts: [draft] }))
        expect(restored.studyDrafts).toEqual([draft])
        const archived = resolveExerciseStudy(lesson, tasks, context, contentRevision).previousLesson!
        expect(phaseTasks(restored, archived, 'delayed', date)).toEqual(oldTasks)
        expect(oldTasks.find((task) => task.exercise.id === exercise.id)!.exercise.prompt).not.toBe(exercise.prompt)
        const historical = runPhase(restored, archived, 'delayed', date, draft.answers, course)
        expect(historical.attempts.find(({ exerciseId }) => exerciseId === exercise.id)?.evidence.outcome).toBe('correct')
        expect(parseBackup(exportBackup(historical)).attempts).toEqual(historical.attempts)
        expect(phaseTasks(historical, lesson, 'delayed', later)).toEqual([])
      }
      state = runPhase(state, lesson, 'delayed', date, { [exercise.id]: item.rejected[0] }, course)
      expect(phaseTasks(state, lesson, 'delayed', date)).toEqual([])
    }
  })
})

describe('Russian exercise feedback', () => {
  it('matches each guided Cyrillic sequence to its own letters', () => {
    const course = catalog.ru
    const lesson = course.unit.lessons.find(({ id }) => id === 'ru.cyrillic')!
    const placed = start(course)
    const initial = lessonTasks(placed, lesson)
    const first = initial.find(({ exercise }) => exercise.id === 'ru.cyrillic.concept.2.1')!.exercise
    expect(assess(first, 'том', 'ru').outcome).toBe('correct')
    expect(assess(first, 'мот', 'ru').outcome).toBe('incorrect')
    expect(first.explanation).toContain('Т = t, О = o ve М = m')
    const missed = finishLesson(placed, course, lesson, { ...answers(initial), [first.id]: 'мот' }, at)
    const retry = lessonTasks(missed, lesson).find(({ exercise }) => exercise.id === 'ru.cyrillic.concept.2.2')!.exercise
    expect(assess(retry, 'ром', 'ru').outcome).toBe('correct')
    expect(assess(retry, 'том', 'ru').outcome).toBe('incorrect')
    expect(retry.explanation).toContain('Р = r, О = o ve М = m')
  })

  it.each([
    ['ru.cyrillic', 'transfer', '.concept.2.3', 'сом', 'сот', ['С = s', 'О = o', 'М = m', 'сом'], 'том'],
    ['ru.cyrillic', 'transfer', '.concept.2.4', 'нос', 'нот', ['Н = n', 'О = o', 'С = s', 'нос'], 'том'],
    ['ru.cyrillic', 'delayed', '.concept.2.5', 'рот', 'ром', ['Р = r', 'О = o', 'Т = t', 'рот'], 'том'],
    ['ru.cyrillic', 'delayed', '.concept.2.6', 'сон', 'сот', ['С = s', 'О = o', 'Н = n', 'сон'], 'том'],
    ['ru.account', 'delayed', '.form.1.delayed.1', 'готовил', 'ждали',
      ['дедушка', 'eril tekil', 'готовил', 'Пока', 'приехали'], 'süren eylemi ждали ile ver'],
    ['ru.pickup-handoff', 'transfer', '.form.2.transfer.2', 'Сообщите мне, когда заказ будет готов.',
      'Сообщите меня, когда заказ будет готов.', ['мне', 'yönelme hâli', 'заказ', 'özne', 'будет готов', 'gelecekte'], 'Teslim edilen nesne'],
  ] as const)('shows feedback for the actual item %s %s %s', (lessonId, phase, suffix, answer, wrong, feedback, misleading) => {
    const course = catalog.ru
    const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
    let state = prepareTransfer(course, lesson)
    const transferMiss = lessonId === 'ru.pickup-handoff' ? '.form.2.transfer.1' : '.concept.2.3'
    if (phase === 'transfer' && suffix !== '.concept.2.3') {
      state = runPhase(state, lesson, 'transfer', at, { [lessonId + transferMiss]: '?' }, course)
    } else if (phase === 'delayed') {
      state = runPhase(state, lesson, 'transfer', at, {}, course)
      state = runPhase(state, lesson, 'reading', at, {}, course)
      state = finishPedagogy(state, course, lesson, 'listening', {}, at, 'unavailable')
      state = runPhase(state, lesson, 'revision', at, {}, course)
      if (suffix === '.concept.2.6') {
        state = runPhase(state, lesson, 'delayed', next, { [lessonId + '.concept.2.5']: '?' }, course)
      }
    }
    const date = phase === 'transfer' ? at : suffix === '.concept.2.6' ? later : next
    const exerciseId = lessonId + suffix
    const { exercise } = phaseTasks(state, lesson, phase, date).find(({ exercise }) => exercise.id === exerciseId)!
    expect(assess(exercise, answer, 'ru').outcome).toBe('correct')
    expect(assess(exercise, wrong, 'ru').outcome).toBe('incorrect')
    for (const text of feedback) expect(exercise.explanation).toContain(text)
    for (const submitted of [answer, wrong]) {
      const finished = runPhase(state, lesson, phase, date, { [exerciseId]: submitted }, course)
      const attempt = finished.attempts.find((attempt) => attempt.exerciseId === exerciseId)!
      const html = renderToStaticMarkup(createElement(PedagogyResults, { renderOpenReview: () => null, lesson, phase, state: finished, attempts: [attempt], actions: null }))
      expect(html).toContain(exercise.prompt)
      expect(html).toContain(exercise.explanation)
      expect(html).not.toContain(misleading)
      expect(parseBackup(exportBackup(finished)).attempts).toEqual(finished.attempts)
    }
    if (lessonId === 'ru.account') {
      expect(assess(exercise, 'готовила', 'ru').outcome).toBe('incorrect')
    } else if (lessonId === 'ru.pickup-handoff') {
      expect(assess(exercise, 'Сообщите мне, когда заказ готов.', 'ru').outcome).toBe('correct')
    }
  })
})

describe('B1 assessment and feedback', () => {
  it.each([
    {
      language: 'en', lessonId: 'en.repair-request', phase: 'delayed', item: 'form.2.delayed.1',
      accepted: ['you'], rejected: ['you have', 'have you'], feedback: 'Could you check whether you have a spare part?',
    },
    {
      language: 'en', lessonId: 'en.venue-rules', phase: 'transfer', item: 'form.1.transfer.1',
      accepted: ["You mustn't use flash photography.", 'You must not use a flash.', 'You mustn’t use a flash.', 'Visitors must not use a flash.'],
      rejected: ["You don't have to use a flash.", 'You can use a flash.', 'You must use a flash.'], feedback: 'yasak',
    },
    {
      language: 'ru', lessonId: 'ru.clarify-intent', phase: 'transfer', item: 'form.1.transfer.2',
      accepted: ['Я правильно понимаю, что посылки доставляют к боковому входу?', 'Я правильно понимаю, что посылки привозят к боковому входу?',
        'Верно ли, что посылки привозят к боковому входу?', 'Посылки привозят к боковому входу, верно?'],
      rejected: ['Я правильно понимаю, что посылки не доставляют к боковому входу?',
        'Я правильно понимаю, что посылки доставляют к главному входу?', 'Доставьте посылки к боковому входу.'],
      feedback: 'yan girişe',
    },
  ] as const)('scores revised exercise $lessonId ($item) through the learner flow', ({ language, lessonId, phase, item, accepted, rejected, feedback }) => {
    const course = catalog[language]
    const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
    const exerciseId = `${lessonId}.${item}`
    let state = prepareTransfer(course, lesson)
    expect(state.attempts.at(-1)?.evidence.outcome).toBe('review_required')
    if (phase === 'delayed') {
      state = runPhase(state, lesson, 'transfer')
      state = runPhase(state, lesson, 'reading')
      state = finishPedagogy(state, course, lesson, 'listening', {}, at, 'unavailable')
      state = runPhase(state, lesson, 'revision')
      expect(state.attempts.at(-1)?.evidence.outcome).toBe('review_required')
      expect(phaseTasks(state, lesson, 'delayed', '2026-11-14T09:59:59.999Z')).toEqual([])
    } else if (language === 'ru') {
      state = runPhase(state, lesson, 'transfer', at, { [`${lessonId}.form.1.transfer.1`]: '?' }, course)
    }
    const date = phase === 'delayed' ? next : at
    const tasks = phaseTasks(state, lesson, phase, date)
    const { exercise } = tasks.find(({ exercise }) => exercise.id === exerciseId)!
    for (const answer of accepted) expect(assess(exercise, answer, language).outcome, answer).toBe('correct')
    for (const answer of rejected) expect(assess(exercise, answer, language).outcome, answer).toBe('incorrect')
    expect(exercise.explanation).toContain(feedback)
    if (phase === 'delayed') {
      expect(exercise.prompt.replace('___', accepted[0]).split('?')[0] + '?').toBe(feedback)
      const refused = runPhase(state, lesson, phase, date, { [exerciseId]: 'you have' }, course)
      expect(phaseTasks(refused, lesson, 'delayed', next)).toEqual([])
      expect(phaseTasks(refused, lesson, 'delayed', later).map(({ exercise }) => exercise.id))
        .toEqual([`${lessonId}.form.2.delayed.2`])
    }
    const done = runPhase(state, lesson, phase, date, { [exerciseId]: accepted[0] }, course)
    expect(done.attempts.find(({ exerciseId: id }) => id === exerciseId)?.evidence.outcome).toBe('correct')

    const previous = previousCurriculumExercises.get(exerciseId)!
    const pedagogy = lesson.pedagogy!
    const previousLesson = { ...lesson, pedagogy: { ...pedagogy, checks: pedagogy.checks.map((check) => ({
      ...check, [phase]: check[phase].map((exercise) => exercise.id === exerciseId ? previous : exercise),
    })) } }
    const previousAnswer = phase === 'delayed' ? rejected[0] : accepted[0]
    const historical = runPhase(state, previousLesson, phase, date, { [exerciseId]: previousAnswer }, course)
    expect(historical.attempts.find(({ exerciseId: id }) => id === exerciseId)?.evidence.outcome)
      .toBe(phase === 'delayed' ? 'correct' : 'incorrect')
    expect(parseBackup(exportBackup(historical))).toEqual(historical)
    const teaching = { ...lesson.teaching!, vocabulary: lesson.teaching!.vocabulary.filter(({ cardId }) =>
      !lesson.vocabulary.some((card) => card.id === cardId && card.supplemental)) }
    const context = [undefined, teaching, undefined]
    const previousTasks = phaseTasks(state, previousLesson, phase, date)
    const savedRevision = studyContentRevision([previousTasks, ...context])
    const resolved = resolveExerciseStudy(lesson, tasks, context, savedRevision)

    if (phase === 'delayed') {
      expect(resolved).toEqual(resolveExerciseStudy(lesson, tasks, context))
      const draft: StudyDraft = {
        id: '67665005-f511-4828-88cf-5144bbe77093', task: { kind: 'pedagogy', lessonId, phase },
        reason: 'due_review', contentVersion: course.version, contentRevision: savedRevision,
        itemIds: previousTasks.map(({ exercise }) => exercise.id), minutes: phaseMinutes.delayed, budget: state.profile.minutes,
        openedAt: date, updatedAt: date, revision: 1, step: 0, plays: 0, elapsedSeconds: 10,
        supports: {}, answers: { [exerciseId]: previousAnswer },
      }
      expect(parseBackup(exportBackup({ ...state, studyDrafts: [draft] })).studyDrafts).toEqual([draft])
    } else {
      expect(resolved.contentRevision).toBe(savedRevision)
      expect(phaseTasks(state, resolved.previousLesson!, phase, date)).toEqual(previousTasks)
    }
  })

  it.each([
    {
      language: 'en', lessonId: 'en.return-process',
      accepted: ['The schedule is updated every Monday.', 'The schedule is updated on Mondays.',
        'The schedule is updated every week on Monday', 'Every Monday, the schedule is updated.'],
      rejected: ['The schedule updated every Monday.', 'The schedule are updated every Monday.',
        'The schedule was updated every Monday.', 'The warehouse updates the schedule every Monday.'],
      feedback: ['The schedule', 'tekil', 'is updated'], firstContext: 'bilim müzesi', retryContext: 'telefon',
    },
    {
      language: 'ru', lessonId: 'ru.relative', accepted: ['которая'], rejected: ['которую', 'который', 'которые'],
      feedback: ['папка', 'dişil tekil', 'стояла', 'özne', 'yalın'], firstContext: 'fotoğraf sergisi', retryContext: 'voleybol',
    },
  ] as const)('assesses $lessonId and checks the form again in a new context after 24 hours', ({
    language, lessonId, accepted, rejected, feedback, firstContext, retryContext,
  }) => {
    const course = catalog[language]
    const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
    const written = prepareTransfer(course, lesson)
    expect(written.attempts.at(-1)).toMatchObject({ exerciseId: lesson.production.id, evidence: { outcome: 'review_required' } })
    const transfer = phaseTasks(written, lesson, 'transfer', at)
    const exerciseId = `${lessonId}.form.1.transfer.1`
    const target = transfer.find(({ exercise }) => exercise.id === exerciseId)!
    for (const answer of accepted) expect(assess(target.exercise, answer, language).outcome).toBe('correct')
    for (const answer of rejected) expect(assess(target.exercise, answer, language).outcome).toBe('incorrect')
    for (const phrase of feedback) expect(target.exercise.explanation.toLowerCase()).toContain(phrase.toLowerCase())

    const unsuccessful = runPhase(written, lesson, 'transfer', at, { [exerciseId]: rejected[0] }, course)
    expect(phaseTasks(unsuccessful, lesson, 'delayed', next).map(({ conceptId }) => conceptId)).not.toContain(target.conceptId)
    if (language === 'ru') {
      const object = phaseTasks(unsuccessful, lesson, 'transfer', at).find(({ conceptId }) => conceptId === target.conceptId)!.exercise
      expect(assess(object, 'которую', language).outcome).toBe('correct')
      expect(assess(object, 'которая', language).outcome).toBe('incorrect')
      expect(object.explanation.toLowerCase()).toContain('куртку')
      expect(object.explanation).toContain('nesne')
    }
    const acceptedAnswer = accepted[language === 'en' ? 2 : 0]
    const transferred = runPhase(written, lesson, 'transfer', at, { [exerciseId]: acceptedAnswer }, course)
    expect(transferred.attempts.find((item) => item.exerciseId === exerciseId)?.evidence.outcome).toBe('correct')
    const read = runPhase(transferred, lesson, 'reading', at, {}, course)
    const listened = finishPedagogy(read, course, lesson, 'listening', {}, at, 'unavailable')
    const revised = runPhase(listened, lesson, 'revision', at, {}, course)
    expect(revised.attempts.at(-1)).toMatchObject({ exerciseId: lesson.pedagogy!.revision!.id, evidence: { outcome: 'review_required' } })

    expect(phaseTasks(revised, lesson, 'delayed', '2026-11-14T09:59:59.999Z')).toEqual([])
    const due = phaseTasks(revised, lesson, 'delayed', next)
    const delayed = due.find(({ conceptId }) => conceptId === target.conceptId)!.exercise
    expect(delayed.id).toBe(`${lessonId}.form.1.delayed.1`)
    expect(delayed.prompt).toContain(firstContext)
    expect(target.exercise.prompt).not.toContain(firstContext)
    const oldTasks = due.map((task) => ({ ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! }))
    const teaching = { ...lesson.teaching!, vocabulary: lesson.teaching!.vocabulary.filter(({ cardId }) =>
      !lesson.vocabulary.some((card) => card.id === cardId && card.supplemental)) }
    const context = [undefined, teaching, undefined]
    const oldRevision = studyContentRevision([oldTasks, ...context])
    const current = resolveExerciseStudy(lesson, due, context)
    expect(current.contentRevision).not.toBe(oldRevision)
    expect(resolveExerciseStudy(lesson, due, context, current.contentRevision)).toEqual(current)
    const archive = resolveExerciseStudy(lesson, due, context, oldRevision)
    expect(archive.contentRevision).toBe(oldRevision)
    expect(archive.previousLesson).toBeDefined()
    const unavailableTasks = due.map((task) => ({ ...task, exercise: { ...task.exercise, prompt: 'Uncatalogued earlier prompt' } }))
    const unavailableRevision = studyContentRevision([unavailableTasks, ...context])
    expect(resolveExerciseStudy(lesson, due, context, unavailableRevision)).toEqual(current)
    expect(resolveExerciseStudy(lesson, due, [undefined, undefined, undefined], oldRevision).previousLesson).toBeUndefined()
    const draft: StudyDraft = {
      id: '1d5bd11a-00c7-4232-97c0-309e200c879c', task: { kind: 'pedagogy', lessonId, phase: 'delayed' },
      reason: 'due_review', contentVersion: course.version, contentRevision: oldRevision,
      itemIds: oldTasks.map(({ exercise }) => exercise.id), minutes: phaseMinutes.delayed, budget: revised.profile.minutes,
      openedAt: next, updatedAt: next, revision: 1, step: 1, plays: 0, elapsedSeconds: 30, supports: {}, answers: answers(oldTasks),
    }
    const restoredState = parseBackup(exportBackup({ ...revised, studyDrafts: [draft] }))
    expect(restoredState.studyDrafts).toEqual([draft])
    const resumed = phaseTasks(restoredState, archive.previousLesson!, 'delayed', draft.openedAt)
    expect(resumed).toEqual(oldTasks)
    expect(resumed[0].exercise.prompt).not.toBe(due[0].exercise.prompt)
    const archivedCompletion = runPhase(restoredState, archive.previousLesson!, 'delayed', next, draft.answers, course)
    expect(archivedCompletion.attempts.slice(0, restoredState.attempts.length)).toEqual(restoredState.attempts)
    expect(masteryFor(archivedCompletion, lesson).status).toBe('retained')
    expect(phaseTasks(archivedCompletion, lesson, 'delayed', later)).toEqual([])
    if (language === 'en') {
      const newVariant = { ...draft.answers, [delayed.id]: 'Tickets are scanned after each tour.' }
      const previousResult = runPhase(restoredState, archive.previousLesson!, 'delayed', next, newVariant, course)
      const currentResult = runPhase(restoredState, lesson, 'delayed', next, newVariant, course)
      expect(previousResult.attempts.find(({ exerciseId }) => exerciseId === delayed.id)?.evidence.outcome).toBe('incorrect')
      expect(currentResult.attempts.find(({ exerciseId }) => exerciseId === delayed.id)?.evidence.outcome).toBe('correct')
      const historical = parseBackup(exportBackup(previousResult))
      expect(historical.attempts).toEqual(previousResult.attempts)
      expect(phaseTasks(historical, lesson, 'delayed', '2026-11-15T09:59:59.999Z')).toEqual([])
      expect(phaseTasks(historical, lesson, 'delayed', later).map(({ exercise }) => exercise.id))
        .toEqual([`${lessonId}.form.1.delayed.2`])
    }
    const failed = runPhase(revised, lesson, 'delayed', next, { [delayed.id]: '?' }, course)
    expect(phaseTasks(failed, lesson, 'delayed', '2026-11-15T09:59:59.999Z')).toEqual([])
    const retry = phaseTasks(failed, lesson, 'delayed', later)
    expect(retry.map(({ exercise }) => exercise.id)).toEqual([`${lessonId}.form.1.delayed.2`])
    expect(retry[0].exercise.prompt.toLowerCase()).toContain(retryContext)
    const retained = runPhase(failed, lesson, 'delayed', later, {}, course)
    expect(masteryFor(retained, lesson).status).toBe('retained')
    expect(parseBackup(exportBackup(retained))).toEqual(retained)
  })

  it('restores a saved English miss under the acceptance list used when it was recorded', () => {
    const lesson = en.unit.lessons.find(({ id }) => id === 'en.return-process')!
    const written = prepareTransfer(en, lesson)
    const exerciseId = 'en.return-process.form.1.transfer.1'
    const previous = previousCurriculumExercises.get(exerciseId)!
    const answer = 'The schedule is updated every week on Monday'
    const originalLesson = { ...lesson, pedagogy: { ...lesson.pedagogy!, checks: lesson.pedagogy!.checks.map((check) =>
      ({ ...check, transfer: check.transfer.map((exercise) => exercise.id === exerciseId ? previous : exercise) })) } }
    const saved = runPhase(written, originalLesson, 'transfer', at, { [exerciseId]: answer })
    expect(saved.attempts.find((item) => item.exerciseId === exerciseId)?.evidence.outcome).toBe('incorrect')
    expect(parseBackup(exportBackup(saved))).toEqual(saved)
  })
})

describe('vocabulary, listening and content checks', () => {
  it('records recognition, failed active recall and unscored use separately', () => {
    const placed = start(en, { 'en.placement.1': 'have led' })
    const state = finishLesson(placed, en, first, answers(lessonTasks(placed, first)), at)
    expect(state.reviews).toHaveLength(0)
    const learned = runPhase(state, first, 'vocabulary', at, { 'en.experience.word.1.recall': 'run a project' })
    const evidence = learned.attempts.filter(({ conceptId }) => conceptId === 'en.experience.word.1').map(({ evidence }) =>
      [evidence.observation, evidence.outcome])
    expect(evidence).toEqual([['recognition', 'correct'], ['controlled_production', 'incorrect'], ['free_production', 'review_required']])
    expect(learned.reviews[0].dueAt).toBe(next)
    expect(() => finishTypedReview(learned, en, first.vocabulary[0].id, 'Lead a workshop!', at)).toThrow(/tekrar zamanı/)
    const reviewed = finishTypedReview(learned, en, first.vocabulary[0].id, 'Lead a workshop!', next)
    expect(reviewed.reviewHistory).toEqual([{ cardId: first.vocabulary[0].id, at: next, result: 'remembered', mode: 'typed', answer: 'Lead a workshop!' }])
    expect(parseBackup(exportBackup(reviewed))).toEqual(reviewed)
    const bad = JSON.parse(exportBackup(reviewed))
    bad.state.reviewHistory[0].result = 'again'
    expect(() => parseBackup(JSON.stringify(bad))).toThrow()
  })

  it('gates listening on playback and gives transcript-only work no listening evidence', () => {
    const state = runPhase(teachFirst(), first, 'reading')
    const items = phaseTasks(state, first, 'listening', at)
    expect(() => finishPedagogy(state, en, first, 'listening', answers(items), at)).toThrow(/dinle/)
    const skipped = finishPedagogy(state, en, first, 'listening', {}, at, 'unavailable')
    expect(phaseTasks(skipped, first, 'listening', at)).toEqual([])
    expect(skipped.attempts.some(({ evidence }) => evidence.skill === 'listening')).toBe(false)
    const measured = runPhase(state, first, 'listening')
    expect(measured.attempts.filter(({ evidence }) => evidence.skill === 'listening')).toHaveLength(2)
    expect(mapPlacement(measured.attempts).find(({ skill }) => skill === 'listening')?.status).toBe('not_assessed')
  })

  it('cross-checks comprehension keys against a separately specified reading and listening audit', () => {
    const keys = [
      ['en', 0, 'Geçen mayısta', 'Atölye yürütme', 'Geçen nisan', 'last April'],
      ['en', 1, 'Gündemi göndermek', 'Bir toplantı çevresindeki işlerin sırasını', 'Notları paylaştı', 'After the call'],
      ['en', 2, 'Öğrencilerden görüş almak', 'Bir işin durumunu ve sıradaki adımı bildirmek', 'Ödeme sayfasını tekrar deneyecekler', 'test the payment page again'],
      ['ru', 0, 'Pavel', 'Tanışmak', 'Maksim', 'Меня зовут Максим'],
      ['ru', 1, 'Mühendis', 'Kendini ve bir başkasını tanıtıyor', 'Doktor', 'Это Анна. Она врач'],
      ['ru', 2, 'Anna', 'İki kişinin yaşadığı yer', 'Samara', 'Это Ира. Она живёт в Самаре'],
    ] as const
    for (const [language, index, reading, main, detail, audibleClue] of keys) {
      const p = catalog[language].unit.lessons[index].pedagogy!
      expect(p.listening.transcript).toContain(audibleClue)
      for (const [exercise, key] of [[p.reading.question, reading], [p.listening.main, main], [p.listening.detail, detail]] as const) {
        expect(assess(exercise, key, language).outcome).toBe('correct')
        if (exercise.kind === 'single') {
          for (const distractor of exercise.options.filter((value) => value !== key)) {
            expect(assess(exercise, distractor, language).outcome).toBe('incorrect')
          }
        }
      }
    }
  })

  it('checks the new source keys against independently transcribed details', () => {
    const expected = {
      'en.routine': ['Saat onda', 'Yürüyerek', '11', 'Lobide'],
      'en.opinion': ['Daha kısa gündem', 'Beş', 'İlk gündem maddesini', 'Kütüphane'],
      'en.tradeoff': ['Eğitim süresi', 'Daha ucuz', 'İstasyona yakınlık', 'Canlı pratik'],
      'ru.cyrillic': ['Роман', 'Роман', 'Саша', 'Соня'],
      'ru.order': ['Su', '80', '90', '150'],
      'ru.meeting': ['Yarın saat beşte', 'Yedi', 'Cumartesi', 'Metro yakınında'],
      'es.familia': ['14', '18', '11', '13'],
      'es.rutina': ['Öğleden sonra', 'Gece', 'Öğleden sonra', 'Evde'],
      'es.cafe': ['Sütlü ve şekersiz', 'Şekersiz', 'Sütlü çay', '3'],
    }
    for (const course of Object.values(catalog)) {
      for (const lesson of course.unit.lessons.slice(3, 6)) {
        const p = lesson.pedagogy!
        const { reading, listening } = p.receptionRetry!
        const tasks = [p.reading.question, p.listening.detail, reading.question, listening.detail]
        const keys = expected[lesson.id as keyof typeof expected]
        for (const [index, exercise] of tasks.entries()) {
          expect(assess(exercise, keys[index], course.language).outcome, exercise.id).toBe('correct')
        }
      }
    }
    const tradeoff = catalog.en.unit.lessons.find(({ id }) => id === 'en.tradeoff')!
    const exercise = tradeoff.pedagogy!.checks[0].transfer[0]
    expect(assess(exercise, 'Even though', 'en').outcome).toBe('correct')
    expect(assess(exercise, 'Therefore', 'en').outcome).toBe('incorrect')
  })

  it('validates assets, task references, answer choices and rubric', () => {
    for (const course of Object.values(catalog)) {
      for (const lesson of course.unit.lessons) {
        const p = lesson.pedagogy!
        const teaching = lesson.teaching!
        expect(new Set(teaching.models.map(({ phrase }) => phrase)).size).toBe(teaching.models.length)
        expect(teaching.receptive?.every(({ term }) => p.reading.text.toLocaleLowerCase(course.language).includes(term.toLocaleLowerCase(course.language))) ?? true, lesson.id).toBe(true)
        const models = teaching.models.map((_, index) => modelAudio(lesson.id, index, course.language, teaching.audioMode))
        for (const audio of [p.listening.audio, p.receptionRetry?.listening.audio, p.diagnostic?.listening.audio,
          ...p.vocabulary.map((item) => item.audio), ...models]) {
          if (audio?.kind === 'recording') expect(existsSync(`src/content${audio.src}`), audio.src).toBe(true)
        }
      }
    }
    const broken = structuredClone(en)
    const p = broken.unit.lessons[0].pedagogy!
    p.checks[0].conceptId = 'unknown'
    expect(() => publishCourse(broken)).toThrow()
    p.checks[0].conceptId = first.concepts[0].id
    p.rubric[1] = p.rubric[0]
    expect(() => publishCourse(broken)).toThrow()
    const invalid = structuredClone(en)
    const item = invalid.unit.lessons[0].pedagogy!.listening.main
    if (item.kind === 'single') item.options[0] = 'Atölye yürütme.'
    expect(() => publishCourse(invalid)).toThrow()
  })
})

describe('Learning Experience v1 learner scenarios', () => {
  it('places a Russian beginner on the Cyrillic route regardless of their self estimate', () => {
    const course = catalog.ru
    const wrong = Object.fromEntries(course.placement.map(({ exercise }) => [
      exercise.id, exercise.kind === 'open' ? 'Не знаю' :
        exercise.kind === 'single' ? exercise.options.find((option) => option !== exercise.accepted) : 'Не знаю',
    ]))
    const beginner = start(course, wrong)
    const overconfident = { ...beginner, profile: { ...beginner.profile, estimate: 'C1' as const } }
    for (const state of [beginner, overconfident]) {
      const bridge = bridgeLesson(course)!
      expect(dailyPlan(state, course, at, 'Europe/Istanbul')).toMatchObject({ kind: 'lesson', lessonId: bridge.id })
      const sample = nextDiagnostic(course, state)!
      expect(sample.lesson.id).toBe(bridge.id)
      const saved = finishDiagnostic(state, course, sample.exercise.id, correct(sample.exercise), at, false)
      const listening = nextDiagnostic(course, saved)!
      expect(listening.audio).toBeDefined()
      expect(() => finishDiagnostic(saved, course, listening.exercise.id, correct(listening.exercise), at, false)).toThrow()
      const finished = finishDiagnostic(saved, course, listening.exercise.id, correct(listening.exercise), next, true)
      expect(nextDiagnostic(course, parseBackup(exportBackup(finished)))).toBeUndefined()
      expect(masteryFor(finished, bridge).status).toBe('not_assessed')
      expect(mapPlacement(finished.attempts).find(({ skill }) => skill === 'listening')).toMatchObject({ total: 1, confidence: 'low' })
    }
  })

  it('restores a pre-expansion v2 course and continues with the new revision', () => {
    const previous = baselineCatalog.en
    const [lesson] = previous.unit.lessons
    const placed = start(previous, { 'en.placement.1': 'have led' })
    let state = finishLesson(placed, previous, lesson, answers(lessonTasks(placed, lesson)), at)
    state = teachWords(state, previous, lesson, at)
    state = finishLesson(state, previous, lesson, answers(lessonTasks(state, lesson)), at)
    for (const phase of ['transfer', 'reading', 'listening'] as const) {
      state = runPhase(state, lesson, phase, at, {}, previous)
    }
    const restored = parseBackup(exportBackup(state))
    expect(restored).toEqual(state)
    state = restored
    for (const { cardId, recall } of lesson.pedagogy!.vocabulary) {
      state = finishTypedReview(state, en, cardId, String(correct(recall)), next)
    }
    expect(dailyPlan(state, en, next, 'Europe/Istanbul')).toMatchObject({ phase: 'revision', lessonId: lesson.id })
  })

  it('adapts reading and only the missed listening detail, without replacing initial evidence', () => {
    const p = first.pedagogy!
    const initial = teachFirst()
    const read = runPhase(initial, first, 'reading', at, { [p.reading.question.id]: 'Gelecek yıl' })
    expect(dailyPlan(read, en, at, 'Europe/Istanbul', false)).toMatchObject({ phase: 'reading', evidenceId: read.attempts.at(-1)?.id })
    expect(phaseTasks(read, first, 'reading', at).map(({ exercise }) => exercise.id)).toEqual([p.receptionRetry!.reading.question.id])
    const repaired = runPhase(read, first, 'reading')
    const heard = runPhase(repaired, first, 'listening', at, { [p.listening.detail.id]: 'Gelecek yıl' })
    const detail = p.receptionRetry!.listening.detail
    expect(phaseTasks(heard, first, 'listening', at).map(({ exercise }) => exercise.id)).toEqual([detail.id])
    const failedAgain = runPhase(heard, first, 'listening', at, { [detail.id]: 'Gelecek yıl' })
    expect(dailyPlan(failedAgain, en, at, 'Europe/Istanbul', false)).toMatchObject({ phase: 'revision' })
    expect(failedAgain.attempts.filter(({ context }) => context === 'listening').map(({ evidence }) => evidence.outcome))
      .toEqual(['correct', 'incorrect', 'incorrect'])
    const revision = runPhase(failedAgain, first, 'revision')
    expect(revision.attempts.at(-1)?.evidence.outcome).toBe('review_required')
    expect(parseBackup(exportBackup(revision))).toEqual(revision)
  })
})

it('en.experience explains all eight live transfer and delayed questions and keeps the old draft revision usable', () => {
  const lesson = catalog.en.unit.lessons.find(({ id }) => id === 'en.experience')!
  const checks = lesson.pedagogy!.checks
  const pairs = [
    ['My colleague', 'has led'], ['I öznesiyle', 'have trained'], ['Our captain', 'has organised'], ['We öznesiyle', 'have completed'],
    ['Last June', 'started'], ['Two weeks ago', 'played'], ['At six yesterday', 'left'], ['Last Friday', 'sent'],
  ]
  const exercises = checks.flatMap(({ transfer, delayed }) => [...transfer, ...delayed])
  expect(exercises).toHaveLength(pairs.length)
  for (const [index, [cue, answer]] of pairs.entries()) {
    const exercise = exercises[index]
    expect(assess(exercise, answer, 'en').outcome).toBe('correct')
    expect(assess(exercise, 'xyz', 'en').outcome).toBe('incorrect')
    expect(exercise.explanation).toContain(cue)
    expect(exercise.explanation).toContain(answer)
  }
  expect(assess(exercises[0], 'led', 'en').outcome).toBe('incorrect')
  expect(assess(exercises[4], 'has started', 'en').outcome).toBe('incorrect')
  const prepared = prepareTransfer(catalog.en, lesson)
  expect(phaseTasks(prepared, lesson, 'transfer', at).map(({ exercise }) => exercise.explanation)).toEqual([
    exercises[0].explanation, exercises[4].explanation,
  ])
  const tasks = [exercises[0], exercises[4]].map((exercise) => ({ exercise, conceptId: 'test', label: 'Aktarım' }))
  const old = tasks.map((task) => ({ ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! }))
  const revision = studyContentRevision([old, lesson.teaching])
  const restored = resolveExerciseStudy(lesson, tasks, [lesson.teaching], revision)
  expect(restored.contentRevision).toBe(revision)
  expect(restored.previousLesson?.pedagogy?.checks[0].transfer[0]).toEqual(exercises[0])
  expect(restored.previousLesson?.pedagogy?.checks[1].transfer[0]).toEqual(exercises[4])
})

describe('independent transfer and retention', () => {
  const supported = { sessionId: '71872fd1-94cd-478a-82a2-3dafd68abb8f', supports: ['correction'], plays: 0 }
  it('keeps supported success as practice and seeks a fresh, unaided context', () => {
    const transferred = teachFirst()
    const aided = { ...transferred, attempts: transferred.attempts.map((item) =>
      item.exerciseId === 'en.experience.overview.transfer.1' ? { ...item, study: supported } : item) }
    expect(aided.attempts.at(-2)?.evidence.outcome).toBe('correct')
    expect(masteryFor(aided, first).status).toBe('developing')
    expect(phaseTasks(aided, first, 'delayed', next).map(({ exercise }) => exercise.id)).toEqual(['en.experience.detail.delayed.1'])
    expect(phaseTasks(aided, first, 'transfer', at).map(({ exercise }) => exercise.id)).toEqual(['en.experience.overview.transfer.2'])
    const fresh = runPhase(aided, first, 'transfer', next)
    expect(masteryFor(fresh, first).status).toBe('ready')
    expect(phaseTasks(fresh, first, 'delayed', '2026-11-15T09:59:59.999Z').map(({ exercise }) => exercise.id))
      .toEqual(['en.experience.detail.delayed.1'])
    expect(phaseTasks(fresh, first, 'delayed', later)).toHaveLength(2)
    expect(parseBackup(exportBackup(aided))).toEqual(aided)
  })

  it('does not retain a concept after a supported delayed answer and keeps the retry window', () => {
    const state = finishInput(teachFirst())
    const delayed = runPhase(state, first, 'delayed', next, { 'en.experience.overview.delayed.1': 'HAS ORGANIZED!' })
    expect(masteryFor(delayed, first).status).toBe('retained')
    const aided = { ...delayed, attempts: delayed.attempts.map((item) =>
      item.exerciseId === 'en.experience.overview.delayed.1' ? { ...item, study: supported } : item) }
    expect(masteryFor(aided, first).status).toBe('ready')
    expect(phaseTasks(aided, first, 'delayed', '2026-11-15T09:59:59.999Z')).toEqual([])
    expect(phaseTasks(aided, first, 'delayed', later).map(({ exercise }) => exercise.id)).toEqual(['en.experience.overview.delayed.2'])
    expect(masteryFor(runPhase(aided, first, 'delayed', later), first).status).toBe('retained')
  })

  it('keeps an older captain-question draft while applying the expanded answer key', () => {
    const state = finishInput(teachFirst())
    const tasks = phaseTasks(state, first, 'delayed', next)
    const older = tasks.map((task) => task.exercise.id === 'en.experience.overview.delayed.1' && task.exercise.kind === 'fill'
      ? { ...task, exercise: { ...task.exercise, accepted: ['has organised'],
        explanation: 'So far, şimdiye kadarki deneyimi anlatır. Our captain tekil olduğu için has organised kullanılır.' } } : task)
    const revision = studyContentRevision([older])
    const resolved = resolveExerciseStudy(first, tasks, [], revision)
    expect(resolved.contentRevision).toBe(revision)
    const resumed = phaseTasks(state, resolved.previousLesson!, 'delayed', next)
    expect(assess(resumed[0].exercise, 'has organized', 'en').outcome).toBe('correct')
    const previousLesson = { ...first, pedagogy: { ...first.pedagogy!, checks: first.pedagogy!.checks.map((check) => ({
      ...check, delayed: check.delayed.map((exercise) => older.find((task) => task.exercise.id === exercise.id)?.exercise ?? exercise),
    })) } }
    const historical = runPhase(state, previousLesson, 'delayed', next, { 'en.experience.overview.delayed.1': 'has organized' })
    expect(historical.attempts.at(-2)?.evidence.outcome).toBe('incorrect')
    expect(parseBackup(exportBackup(historical))).toEqual(historical)
  })
})
