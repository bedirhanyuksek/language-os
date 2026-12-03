import { expect, test } from 'vitest'
import { catalog } from '../src/content/catalog'
import { outcomesFor } from '../src/content/curriculum/inventory'
import { languageAudit } from '../src/content/curriculum/language-audit'
import { grammarDepth } from '../src/content/grammar-depth'
import type { Course, Lesson } from '../src/content/schema'
import { dailyProgram } from '../src/domain/daily-program'
import { phaseTasks } from '../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, isUnlocked, lessonTasks, masteryFor } from '../src/domain/progress'
import { initialState, type LearningState } from '../src/domain/state'
import { buildStudyCenter } from '../src/domain/study-center'
import { parseBackup } from '../src/persistence/repository'
import { completePrerequisites, sampleAnswers, teachWords } from './teaching-fixture'

const previousDay = '2026-11-29T10:00:00.000Z'
const now = '2026-11-30T10:00:00.000Z'
const early = '2026-12-01T09:59:59.999Z'
const due = '2026-12-01T10:00:00.000Z'
const zone = 'Europe/Istanbul'

function writeAfterGuided(state: LearningState, course: Course, lesson: Lesson, time: string) {
  const prepared = teachWords(state, course, lesson, time)
  const writing = lessonTasks(prepared, lesson)
  expect(writing.map(({ exercise }) => exercise.id)).toEqual([lesson.production.id])
  return finishLesson(prepared, course, lesson, sampleAnswers(writing), time)
}

const topics = [
  ['en', 'B1', 'en.return-process', 'edilgen giriş'],
  ['en', 'B1', 'en.lost-property', 'ayırt edici ilgi tümceleri'],
  ['en', 'B1', 'en.venue-rules', 'olasılık ve zorunluluk'],
  ['en', 'B1', 'en.schedule-uncertainty', 'olasılık ve zorunluluk'],
  ['ru', 'A1', 'ru.product-fit', 'nesne hâli'],
  ['ru', 'A1', 'ru.numbered-seats', 'çoğul ve temel sayı çekimi'],
  ['ru', 'A2', 'ru.with-and-by', 'araç hâli'],
] as const

test.each(topics)('%s %s %s supports teaching, guided repair, independent transfer and a delayed check',
  (language, band, id, area) => {
    const course = catalog[language]
    const lesson = course.unit.lessons.find((item) => item.id === id)!
    const notes = grammarDepth[id]!
    expect(outcomesFor(course).find((item) => item.band === band)?.outcomes).toContainEqual(
      expect.objectContaining({ activeLesson: lesson }),
    )
    expect(languageAudit(course).find((item) => item.band === band)?.grammar).toContainEqual(expect.objectContaining({
      area, status: 'taught', taughtBy: expect.arrayContaining([id]),
    }))
    expect(notes.notes).toHaveLength(lesson.teaching!.models.length)
    for (const note of notes.notes) {
      expect(note.explanation).toBeTruthy()
      expect(note.mistake).toBeTruthy()
      expect(lesson.teaching!.models.some(({ phrase }) => phrase === note.example)).toBe(false)
    }
    expect(notes.writingFocus).toBeTruthy()
    expect(lesson.pedagogy?.reviewAfterHours).toBe(24)

    const learner = initialState({ id: 'a8d66e50-f948-45b4-bca4-4e3efc743cc5', language, estimate: band, target: band,
      minutes: 60, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
    const placed = finishPlacement(learner, course, sampleAnswers(course.placement), previousDay)
    const entryLesson = lesson.id === 'en.venue-rules'
    expect(isUnlocked(placed, course, lesson)).toBe(entryLesson)
    if (entryLesson) expect(buildStudyCenter(placed, course, now, zone, 10).topics.find((topic) => topic.id === id)?.options.length).toBeGreaterThan(0)
    else expect(buildStudyCenter(placed, course, now, zone, 10).topics.find((topic) => topic.id === id))
      .toMatchObject({ options: [], unavailable: expect.stringMatching(/Önce tamamla/) })
    const prepared = completePrerequisites(placed, course, lesson, previousDay)
    expect(isUnlocked(prepared, course, lesson)).toBe(true)
    const guided = lessonTasks(prepared, lesson)
    expect(guided.map(({ exercise }) => [exercise.kind, exercise.skill])).toEqual([['fill', 'grammar'], ['fill', 'grammar']])
    const incorrect = finishLesson(prepared, course, lesson, { ...sampleAnswers(guided), [guided[0].exercise.id]: '???' }, now)
    const program = dailyProgram(incorrect, course, now, zone)
    expect([program.current, ...program.sequence, ...program.alternatives])
      .toContainEqual(expect.objectContaining({ kind: 'practice', lessonId: id }))
    expect(buildStudyCenter(incorrect, course, now, zone, 10).topics.find((topic) => topic.id === id)?.options)
      .toContainEqual(expect.objectContaining({ skills: ['grammar'],
        plan: expect.objectContaining({ kind: 'practice', lessonId: id }), reason: expect.stringContaining('son yanıtlardan') }))
    const repaired = lessonTasks(incorrect, lesson)
    expect(repaired[0].exercise.id).not.toBe(guided[0].exercise.id)
    const written = writeAfterGuided(finishLesson(incorrect, course, lesson, sampleAnswers(repaired), now), course, lesson, now)
    expect(written.attempts.at(-1)).toMatchObject({ exerciseId: lesson.production.id, evidence: { outcome: 'review_required' } })
    expect(masteryFor(written, lesson).status).toBe('developing')
    const transfer = phaseTasks(written, lesson, 'transfer', now)
    const transferred = finishPedagogy(written, course, lesson, 'transfer', sampleAnswers(transfer), now)
    expect(transfer).toHaveLength(2)
    expect(phaseTasks(transferred, lesson, 'delayed', early)).toHaveLength(0)
    const checks = phaseTasks(transferred, lesson, 'delayed', due)
    expect(checks.map(({ conceptId }) => conceptId)).toEqual(transfer.map(({ conceptId }) => conceptId))
    expect(checks.every(({ exercise }) => transfer.every((task) => task.exercise.prompt !== exercise.prompt))).toBe(true)

    const read = finishPedagogy(transferred, course, lesson, 'reading', sampleAnswers(phaseTasks(transferred, lesson, 'reading', now)), now)
    const listened = finishPedagogy(read, course, lesson, 'listening', {}, now, 'unavailable')
    const revised = finishPedagogy(listened, course, lesson, 'revision', sampleAnswers(phaseTasks(listened, lesson, 'revision', now)), now)
    expect(() => finishPedagogy(revised, course, lesson, 'delayed', sampleAnswers(checks), early)).toThrow(/planı değişti/)
    const retained = finishPedagogy(revised, course, lesson, 'delayed', sampleAnswers(checks), due)
    expect(masteryFor(retained, lesson).status).toBe('retained')
    expect(retained.attempts.some(({ lessonId, evidence }) => lessonId === id && evidence.skill === 'listening')).toBe(false)

    const source = JSON.parse(JSON.stringify(transferred)) as LearningState
    for (const schemaVersion of [1, 2, 3, 4, 5]) {
      const restored = parseBackup(JSON.stringify({ schemaVersion, state: source }))
      expect(restored.attempts).toEqual(transferred.attempts)
      expect(restored.reviews).toEqual(transferred.reviews)
      expect(isUnlocked(restored, course, lesson)).toBe(true)
      expect(masteryFor(restored, lesson).status).toBe('ready')
      expect(phaseTasks(restored, lesson, 'delayed', due)).toEqual(checks)
    }
  })
