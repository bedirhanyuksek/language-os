import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classifySingleWordCandidates, teachingQuality } from '../scripts/teaching-quality'
import { validateCurriculumAudioPacks } from '../scripts/validate-curriculum-audio-packs'
import { catalog } from '../src/content/catalog'
import { englishB2GeneralIds } from '../src/content/curriculum/b2-general-en'
import { qualityWaveIds } from '../src/content/curriculum/context-activities'
import { strategyItems, strategyWave } from '../src/content/curriculum/strategy-wave'
import { beforeYearOneRepairs } from '../src/content/curriculum/year-one-repair-practice'
import { russianAccusativeModel, spanishGapAgreement, vocabularyQualityIssues } from '../src/content/curriculum/vocabulary-quality'
import { previousCurriculumExercises } from '../src/content/curriculum/practice-history'
import { contextActivityOf } from '../src/content/exercise-schema'
import { pedagogyExercises, type Exercise } from '../src/content/schema'
import { assess } from '../src/domain/assessment'
import { phaseTasks } from '../src/domain/pedagogy'
import { dailyPlan, finishLesson, finishPlacement, lessonTasks, masteryFor, finishPedagogy } from '../src/domain/progress'
import { buildStudyCenter } from '../src/domain/study-center'
import { initialState } from '../src/domain/state'
import { resolveExerciseStudy, studyContentRevision } from '../src/domain/study-session'
import { exportBackup, parseBackup } from '../src/persistence/repository'
import { completePrerequisites, sampleAnswers, teachWords } from './teaching-fixture'

const courses = Object.values(catalog)

it('detects contextual agreement in known vocabulary and checks the real published cards', () => {
  expect(spanishGapAgreement('Nuestra ___ termina aquí.', ['senda', 'sendero'])).toEqual(['sendero'])
  expect(spanishGapAgreement('Trae tu ___ al aula.', ['regleta', 'multicontacto'])).toEqual([])
  expect(spanishGapAgreement('La ___ está aquí.', ['horno', 'panadería'])).toEqual(['horno'])
  expect(russianAccusativeModel('эстакада', 'У вокзала построили новую эстакада.')).toBe(false)
  expect(russianAccusativeModel('сковорода', 'В магазине купили новую сковорода.')).toBe(false)
  expect(russianAccusativeModel('эстакада', 'У вокзала построили новую эстакаду.')).toBe(true)
  expect(courses.flatMap(vocabularyQualityIssues)).toEqual([])
})
const at = '2026-12-01T10:00:00.000Z'
const tomorrow = '2026-12-02T10:00:00.000Z'

const audioChecks = new Map<string, boolean>()
function recordingExists(src: string) {
  const cached = audioChecks.get(src)
  if (cached !== undefined) return cached
  const valid = [`src/content${src}`, `public${src}`].some((path) => {
    const info = statSync(path, { throwIfNoEntry: false })
    if (!info?.isFile() || info.size < 10) return false
    const file = openSync(path, 'r')
    const header = Buffer.alloc(3)
    try { readSync(file, header, 0, header.length, 0) } finally { closeSync(file) }
    return header.toString('ascii') === 'ID3' || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0)
  })
  audioChecks.set(src, valid)
  return valid
}

const audits = () => teachingQuality(courses, { recordingExists })
const keys = courses.flatMap((course) => course.unit.lessons.flatMap(({ pedagogy, id }) =>
  pedagogy ? pedagogyExercises(pedagogy).flatMap(({ exercise }) => qualityWaveIds.has(exercise.id)
    ? [{ exercise, language: course.language, lessonId: id }] : []) : []))

const examples: Record<string, [string, string]> = {
  'en.repair-request.form.2.transfer.1': ['Could you tell me if I need to bring the box?', 'Could you tell me if do I need to bring the box?'],
  'en.repair-request.form.2.delayed.2': ['Could you check whether you have a small replacement helmet?', 'Could you check whether you have a large replacement helmet?'],
  'en.access-criteria.form.2.transfer.1': ['The first lamp is bright enough for us to read the map.', 'The second lamp is bright enough for us to read the map.'],
  'en.access-criteria.form.2.delayed.1': ['The box is light enough for you to carry on your own.', 'The box is enough light to carry on your own.'],
  'en.pending-repair.form.2.transfer.1': ['since Monday, for 4 days', 'for Monday, since 4 days'],
  'en.pending-repair.form.2.delayed.1': ['We’ve been sorting the boxes since noon.', 'We’ve been sorting the boxes for noon.'],
  'en.education-talk.form.2.transfer.1': ['Which step did you find unclear?', 'Were you nervous?'],
  'en.education-talk.form.2.delayed.1': ['Why do you think Mina left?', 'When do you think Mina left?'],
  'en.sample-limit.form.1.transfer.1': ['Only visitors who came on the weekend were surveyed.', 'All visitors were surveyed.'],
  'en.sample-limit.form.1.delayed.1': ['Only applicants who applied online were counted.', 'Only paper applicants were counted.'],
  'en.rate-comparison.form.1.transfer.1': ['18 per cent, 2 percentage points', '18 per cent, 2 per cent'],
  'en.rate-comparison.form.1.delayed.1': ['Monthly returns increased by 6.', 'Monthly returns increased by 36.'],
  'ru.market-basket.form.1.transfer.1': ['Дайте пакет орехов, пожалуйста.', 'Дайте пакет орехи, пожалуйста.'],
  'ru.market-basket.form.1.delayed.1': ['Один пакет сухариков.', 'Один пакет орехов.'],
  'ru.destination-check.form.1.transfer.1': ['Сейчас я в библиотеке.', 'Сейчас я в библиотеку.'],
  'ru.destination-check.form.1.delayed.1': ['Иду в музей.', 'Иду в музее.'],
  'ru.opening-hours.form.1.transfer.1': ['С девяти банк открыт.', 'С девять банк открыт.'],
  'ru.opening-hours.form.1.delayed.1': ['с двенадцати часов, до четырёх', 'с двенадцати часов, до четыре'],
  'ru.travel-options.form.1.transfer.1': ['Еду на метро на выставку.', 'Иду на метро на выставку.'],
  'ru.travel-options.form.1.delayed.1': ['На стадион я еду на автобусе.', 'На стадион я иду на автобусе.'],
  'ru.appointment-change.form.1.transfer.1': ['на четверг, на 11 часов', 'в четверг, на 11 часов'],
  'ru.appointment-change.form.1.delayed.1': ['Перенесите, пожалуйста, запись на субботу.', 'Перенесите, пожалуйста, запись в субботу.'],
  'ru.chat-arrangement.form.1.transfer.1': ['Успеешь приехать к девяти?', 'Успеешь приехать в девять?'],
  'ru.chat-arrangement.form.1.delayed.1': ['К двум мы придём.', 'В два мы придём.'],
}

describe('teaching quality audit', () => {
  it('checks the loaded catalog and reports measured changes with item IDs', () => {
    const afterYearOneRepairs = audits()
    const actual = teachingQuality(courses, { recordingExists, overrides: beforeYearOneRepairs })
    const previous = new Map<string, Exercise>(beforeYearOneRepairs)
    for (const id of strategyItems.keys()) previous.set(id, previousCurriculumExercises.get(id)!)
    expect([...previous].filter(([, exercise]) => !exercise).map(([id]) => id)).toEqual([])
    const baseline = teachingQuality(courses, { recordingExists, overrides: previous })
    expect(actual.lessons.length).toBe(258)
    expect(actual.lessons.filter(({ id, families, singleSlotCount }) =>
      englishB2GeneralIds.has(id) && Object.keys(families).length === 3 && singleSlotCount === 0)).toHaveLength(5)
    expect(actual.issues.filter(({ severity }) => severity === 'error')).toEqual([])
    expect(afterYearOneRepairs.issues.filter(({ severity }) => severity === 'error')).toEqual([])
    for (const language of ['en', 'ru', 'es']) {
      expect([...beforeYearOneRepairs.keys()].filter((id) => id.startsWith(language + '.'))).toHaveLength(15)
    }
    const countSingle = (report: typeof actual) => report.lessons.reduce((total, lesson) => total + lesson.singleSlotCount, 0)
    expect(countSingle(afterYearOneRepairs)).toBe(countSingle(actual) - 43)
    console.info('Paket 4B tek sözcüklü kontrol', { before: countSingle(actual), after: countSingle(afterYearOneRepairs) })
    expect(() => validateCurriculumAudioPacks('public')).not.toThrow()
    expect(baseline.lessons.filter(({ families }) => Object.keys(families).length)).toHaveLength(29)
    expect(actual.lessons.filter(({ families }) => Object.keys(families).length)).toHaveLength(69)
    const candidates = classifySingleWordCandidates(baseline, actual)
    expect(candidates).toHaveLength(61)
    expect(candidates.filter(({ status }) => status === 'converted')).toHaveLength(41)
    expect(candidates.filter(({ status }) => status === 'retain')).toHaveLength(4)
    expect(candidates.filter(({ status }) => status === 'follow-up')).toHaveLength(16)
    expect(actual.issues.some(({ severity, itemIds }) => severity === 'review' && itemIds.length > 0)).toBe(true)
    const kinds = (lessons: typeof actual.lessons) => {
      const total: Record<string, number> = {}
      for (const { kinds, families } of lessons) for (const [kind, number] of Object.entries({ ...kinds, ...families })) {
        total[kind] = (total[kind] ?? 0) + number
      }
      return total
    }
    console.table({ 'Önce': kinds(baseline.lessons), 'Sonra': kinds(actual.lessons) })
    console.table(actual.groups.filter(({ band }) => ['en B1', 'en B2', 'ru A1', 'ru A2'].includes(band))
      .map(({ band, lessons, contextLessons, checks, singleSlot, audio }) => ({ band, lessons, contextLessons, checks, singleSlot, ...audio })))
    console.info('Tek sözcüklü aktarım/gecikme', {
      before: baseline.lessons.reduce((sum, row) => sum + row.singleSlotCount, 0),
      after: actual.lessons.reduce((sum, row) => sum + row.singleSlotCount, 0),
    })
    console.info('Tüm ana dinleme kaynakları', actual.lessons.reduce<Record<string, number>>((total, { audioMode }) => {
      total[audioMode] = (total[audioMode] ?? 0) + 1
      return total
    }, {}))
    const counts = Object.fromEntries([...new Set(actual.issues.map(({ check }) => check))]
      .map((check) => [check, actual.issues.filter((issue) => issue.check === check).length]))
    console.info('İnceleme adayları', counts)
    const comparison = (report: typeof actual) => ({
      familyLessons: Object.fromEntries(['repair', 'compare', 'synthesis'].map((family) =>
        [family, report.lessons.filter(({ families }) => families[family]).length])),
      runs: report.lessons.reduce((sum, row) => sum + row.operationRuns, 0),
      nearPairs: report.lessons.reduce((sum, row) => sum + row.nearPairs, 0),
      authoredContexts: report.lessons.reduce((sum, row) => sum + row.authoredContexts, 0),
      answerVariants: report.lessons.reduce((sum, row) => sum + row.answerVariants, 0),
      flaggedLessons: report.issues.filter(({ check }) => check === 'Aktarım ve gecikmede tek sözcüklü boşluklar baskın').length,
    })
    console.info('Aktarım ve gecikme karşılaştırması', { before: comparison(baseline), after: comparison(actual) })
    console.table(candidates.map(({ lessonId, level, status, family, risk }) => ({ lessonId, level, status, family: family.join(', '), risk })))
    if (process.env.LANGUAGE_OS_QUALITY_DETAILS === '1') console.log(JSON.stringify({ ...actual, candidates }, null, 2))
  })

  it('labels missing resources as errors and near-copy templates as review candidates', () => {
    const course = catalog.en
    const lesson = course.unit.lessons[0]
    const fixture = { ...course, unit: { ...course.unit, lessons: [lesson] } }
    const result = teachingQuality([fixture], { recordingExists: () => false })
    expect(result.issues).toContainEqual(expect.objectContaining({ severity: 'error',
      itemIds: expect.arrayContaining([lesson.pedagogy!.listening.detail.id]) }))
    const { transfer, delayed } = lesson.pedagogy!.checks[0]
    const exercise = { ...delayed[0], prompt: transfer[0].prompt }
    const conflicting = teachingQuality([fixture], {
      recordingExists: () => true, overrides: new Map([[exercise.id, exercise]]),
    })
    expect(conflicting.issues).toContainEqual(expect.objectContaining({ severity: 'error', itemIds: [transfer[0].id, exercise.id] }))
  })
})

it('checks a natural alternative and a targeted incorrect answer for each of the 24 edited items', () => {
  expect(keys).toHaveLength(Object.keys(examples).length)
  expect(new Set(keys.map(({ lessonId }) => lessonId)).size).toBe(12)
  for (const { exercise, language } of keys) {
    const [correct, incorrect] = examples[exercise.id]
    expect(contextActivityOf(exercise), exercise.id).toBeDefined()
    expect(assess(exercise, correct, language).outcome, exercise.id).toBe('correct')
    expect(assess(exercise, incorrect, language).outcome, exercise.id).toBe('incorrect')
    expect(previousCurriculumExercises.get(exercise.id)?.prompt, exercise.id).not.toBe(exercise.prompt)
  }
  expect(keys.find(({ exercise }) => exercise.id === 'ru.market-basket.form.1.transfer.1')?.exercise.explanation).toContain('kuruyemiş')
})

it('opens the same RU A2 transfer in the learner flow, keeps old drafts, and waits for a separate check', () => {
  const course = catalog.ru
  const lesson = course.unit.lessons.find(({ id }) => id === 'ru.travel-options')!
  const placed = finishPlacement(initialState({ id: '3a657b61-4370-4dba-8e5e-be1676dad7df', language: 'ru', estimate: 'A2',
    target: 'A2', minutes: 60, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }), course, sampleAnswers(course.placement), at)
  let state = completePrerequisites(placed, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = teachWords(state, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  expect(state.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  expect(dailyPlan(state, course, at, 'Europe/Istanbul', false, { lessonId: lesson.id, minutes: 15 }))
    .toMatchObject({ kind: 'pedagogy', phase: 'transfer', lessonId: lesson.id })
  const center = buildStudyCenter(state, course, at, 'Europe/Istanbul', 15)
  expect(center.topics.find(({ id }) => id === lesson.id)?.options[0]?.plan).toMatchObject({ kind: 'pedagogy', phase: 'transfer' })
  const transfer = phaseTasks(state, lesson, 'transfer', at)
  const prior = transfer.map((task) => qualityWaveIds.has(task.exercise.id)
    ? { ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! } : task)
  const revision = studyContentRevision([prior])
  const reopened = resolveExerciseStudy(lesson, transfer, [], revision)
  expect(reopened.contentRevision).toBe(revision)
  const historical = finishPedagogy(state, course, reopened.previousLesson!, 'transfer', sampleAnswers(prior), at)
  expect(parseBackup(exportBackup(historical))).toEqual(historical)
  const transferred = finishPedagogy(state, course, lesson, 'transfer', sampleAnswers(transfer), at)
  expect(masteryFor(transferred, lesson).status).toBe('ready')
  expect(phaseTasks(transferred, lesson, 'delayed', '2026-12-02T09:59:59.999Z')).toEqual([])
  const later = phaseTasks(transferred, lesson, 'delayed', tomorrow)
  expect(later.some(({ exercise }) => contextActivityOf(exercise)?.family === 'repair')).toBe(true)
  expect(masteryFor(finishPedagogy(transferred, course, lesson, 'delayed', sampleAnswers(later), tomorrow), lesson).status).toBe('retained')
})


it('checks every new key, natural alternative, wrong answer, context and archived item in the live catalog', () => {
  const checked = new Set<string>()
  for (const course of courses) for (const lesson of course.unit.lessons) {
    const content = strategyWave[lesson.id]
    if (!content) continue
    for (const { exercise } of pedagogyExercises(lesson.pedagogy!)) {
      const item = strategyItems.get(exercise.id)
      if (!item) continue
      checked.add(exercise.id)
      const context = contextActivityOf(exercise)
      expect(context?.sources, exercise.id).toEqual(item.sources.map(([label, text]) => ({ label, text })))
      expect(item.accepted.length, exercise.id).toBeGreaterThanOrEqual(2)
      for (const answer of item.accepted) {
        expect(assess(exercise, answer, course.language), exercise.id).toMatchObject({ outcome: 'correct' })
      }
      expect(assess(exercise, item.rejected, course.language), exercise.id)
        .toMatchObject({ outcome: 'incorrect' })
      expect(exercise.explanation, exercise.id).toBe(item.explanation)
      expect(previousCurriculumExercises.get(exercise.id)?.kind, exercise.id).toBe('fill')
    }
  }
  expect(checked).toEqual(new Set(strategyItems.keys()))
})

it.each([
  ['en', 'en.symptoms', 'synthesis'],
  ['ru', 'ru.directions', 'compare'],
  ['es', 'es.ser-estar', 'synthesis'],
] as const)('runs the updated %s study route with an error, review-required writing and a distinct delayed item', (language, id, family) => {
  const course = catalog[language]
  const lesson = course.unit.lessons.find((entry) => entry.id === id)!
  const initial = initialState({ id: '3a657b61-4370-4dba-8e5e-be1676dad7df', language, estimate: lesson.objective.level,
    target: lesson.objective.level, minutes: 60, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const state = completePrerequisites(finishPlacement(initial, course, sampleAnswers(course.placement), at), course, lesson, at)
  const guided = lessonTasks(state, lesson)
  const prepared = teachWords(finishLesson(state, course, lesson, sampleAnswers(guided), at), course, lesson, at)
  const written = finishLesson(prepared, course, lesson, sampleAnswers(lessonTasks(prepared, lesson)), at)
  expect(written.attempts.at(-1)?.evidence.outcome).toBe('review_required')
  expect(dailyPlan(written, course, at, 'Europe/Istanbul', false, { lessonId: id, minutes: 15 }))
    .toMatchObject({ kind: 'pedagogy', phase: 'transfer', lessonId: id })
  expect(buildStudyCenter(written, course, at, 'Europe/Istanbul', 15).topics.find((topic) => topic.id === id)?.options[0]?.plan)
    .toMatchObject({ kind: 'pedagogy', phase: 'transfer' })

  const tasks = phaseTasks(written, lesson, 'transfer', at)
  const changed = tasks.find(({ exercise }) => strategyItems.has(exercise.id))!.exercise
  const item = strategyItems.get(changed.id)!
  expect(contextActivityOf(changed)?.family).toBe(family)
  const prior = tasks.map((task) => strategyItems.has(task.exercise.id)
    ? { ...task, exercise: previousCurriculumExercises.get(task.exercise.id)! } : task)
  const revision = studyContentRevision([prior])
  const restored = resolveExerciseStudy(lesson, tasks, [], revision)
  expect(restored.contentRevision).toBe(revision)
  const historical = finishPedagogy(written, course, restored.previousLesson!, 'transfer', sampleAnswers(prior), at)
  expect(parseBackup(exportBackup(historical))).toEqual(historical)

  const incorrect = finishPedagogy(written, course, lesson, 'transfer', { ...sampleAnswers(tasks), [changed.id]: item.rejected }, at)
  expect([...incorrect.attempts].reverse().find(({ exerciseId }) => exerciseId === changed.id)?.evidence.outcome).toBe('incorrect')
  expect(masteryFor(incorrect, lesson).status).not.toBe('ready')

  const transferred = finishPedagogy(written, course, lesson, 'transfer', sampleAnswers(tasks), at)
  expect(phaseTasks(transferred, lesson, 'delayed', '2026-12-02T09:59:59.999Z')).toEqual([])
  const later = phaseTasks(transferred, lesson, 'delayed', tomorrow)
  const delayed = later.find(({ exercise }) => strategyItems.has(exercise.id))!.exercise
  expect(contextActivityOf(delayed)?.family).toBe('repair')
  expect(contextActivityOf(delayed)?.sources).not.toEqual(contextActivityOf(changed)?.sources)
  expect(masteryFor(finishPedagogy(transferred, course, lesson, 'delayed', sampleAnswers(later), tomorrow), lesson).status).toBe('retained')
  if (process.env.LANGUAGE_OS_WAVE_TRACE === '1') console.info(id, {
    guided: guided.map(({ exercise }) => exercise.id), open: written.attempts.at(-1)?.exerciseId,
    transfer: item.sources, incorrectFeedback: item.explanation, delayed: contextActivityOf(delayed)?.sources,
  })
})
