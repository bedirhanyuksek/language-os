import { addYearOneRepairPractice } from './curriculum/year-one-repair-practice'
import { addContextActivities } from './curriculum/context-activities'
import en from './en.json' with { type: 'json' }
import ru from './ru.json' with { type: 'json' }
import enPedagogy from './en-pedagogy.json' with { type: 'json' }
import ruPedagogy from './ru-pedagogy.json' with { type: 'json' }
import enExperience from './en-experience.json' with { type: 'json' }
import ruExperience from './ru-experience.json' with { type: 'json' }
import { courseSchema, lessonSchema, type Course } from './schema'
import { englishBatch } from './curriculum/en'
import { russianBatch } from './curriculum/ru'
import { englishTravel } from './curriculum/travel-en'
import { russianMovement } from './curriculum/movement-ru'
import { englishAdvanced } from './curriculum/advanced-en'
import { russianAdvanced } from './curriculum/advanced-ru'
import { englishInteraction } from './curriculum/interaction-en'
import { englishHealth } from './curriculum/health-en'
import { russianNarrative } from './curriculum/narrative-ru'
import { englishLife } from './curriculum/life-en'
import { russianCommunity } from './curriculum/community-ru'
import { englishSocial } from './curriculum/social-en'
import { russianHome } from './curriculum/home-ru'
import { russianCommunication } from './curriculum/communication-ru'
import { englishSeminar } from './curriculum/seminar-en'
import { russianSeminar } from './curriculum/seminar-ru'
import { englishHome } from './curriculum/home-en'
import { englishB2General } from './curriculum/b2-general-en'
import { additionsFor, packedLessons } from './curriculum/packs'
import { revisedAuthoredLessons } from './curriculum/practice-history'
import { author, continuity, revisePractice } from './continuity'
import { experiencePracticeUpdates } from './curriculum/experience-practice'
import { guidedAlternatives, teaching } from './teaching'
import type { Language } from '../domain/model'
import { spanishCourse, spanishLegacyCourse } from './curriculum/es'
import { registerVocabularySenses } from './vocabulary'
import vocabularyPhase5 from './vocabulary-phase-5.json' with { type: 'json' }
import vocabularyPhase5Second from './vocabulary-phase-5-second.json' with { type: 'json' }
import vocabularyBeginnerCommunication from './vocabulary-beginner-communication.json' with { type: 'json' }
import vocabularyMvp2bFirstWave from './vocabulary-mvp2b-first-wave.json' with { type: 'json' }
import vocabularyEsMvp2bFirstWave from './vocabulary-es-mvp2b-first-wave.json' with { type: 'json' }
import vocabularyRuMvp2bFirstWave from './vocabulary-ru-mvp2b-first-wave.json' with { type: 'json' }
import vocabularyMvp2bSecondWave from './vocabulary-mvp2b-second-wave.json' with { type: 'json' }
import vocabularyMvp2bThirdWave from './vocabulary-mvp2b-third-wave.json' with { type: 'json' }
import vocabularyMvp2bFourthWave from './vocabulary-mvp2b-fourth-wave.json' with { type: 'json' }
import vocabularyPilot from './vocabulary-pilot.json' with { type: 'json' }
import englishPool from './vocabulary-pool/en-everyday.json' with { type: 'json' }
import russianPool from './vocabulary-pool/ru-everyday.json' with { type: 'json' }
import spanishPool from './vocabulary-pool/es-everyday.json' with { type: 'json' }
import englishEverydayA1 from './vocabulary-pool/en-a1-everyday-foundations.json' with { type: 'json' }
import englishErrandsA2 from './vocabulary-pool/en-a2-errands-and-travel.json' with { type: 'json' }
import russianEverydayA1 from './vocabulary-pool/ru-a1-everyday-foundations.json' with { type: 'json' }
import russianErrandsA2 from './vocabulary-pool/ru-a2-errands-and-travel.json' with { type: 'json' }
import spanishEverydayA1 from './vocabulary-pool/es-a1-everyday-foundations.json' with { type: 'json' }
import spanishErrandsA2 from './vocabulary-pool/es-a2-errands-and-travel.json' with { type: 'json' }
import englishWave2A1 from './vocabulary-pool/en-a1-wave2.json' with { type: 'json' }
import englishWave2A2 from './vocabulary-pool/en-a2-wave2.json' with { type: 'json' }
import englishWave2B1 from './vocabulary-pool/en-b1-wave2.json' with { type: 'json' }
import englishWave2B2 from './vocabulary-pool/en-b2-wave2.json' with { type: 'json' }
import russianWave2A1 from './vocabulary-pool/ru-a1-wave2.json' with { type: 'json' }
import russianWave2A2 from './vocabulary-pool/ru-a2-wave2.json' with { type: 'json' }
import russianWave2B1 from './vocabulary-pool/ru-b1-wave2.json' with { type: 'json' }
import russianWave2B2 from './vocabulary-pool/ru-b2-wave2.json' with { type: 'json' }
import englishYearOne1 from './vocabulary-pool/en-year-one-1.json' with { type: 'json' }
import englishYearOne2 from './vocabulary-pool/en-year-one-2.json' with { type: 'json' }
import englishYearOne3 from './vocabulary-pool/en-year-one-3.json' with { type: 'json' }
import russianYearOne1 from './vocabulary-pool/ru-year-one-1.json' with { type: 'json' }
import russianYearOne2 from './vocabulary-pool/ru-year-one-2.json' with { type: 'json' }
import russianYearOne3 from './vocabulary-pool/ru-year-one-3.json' with { type: 'json' }
import spanishYearOne1 from './vocabulary-pool/es-year-one-1.json' with { type: 'json' }
import spanishYearOne2 from './vocabulary-pool/es-year-one-2.json' with { type: 'json' }
import spanishYearOne3 from './vocabulary-pool/es-year-one-3.json' with { type: 'json' }
import englishLearningSet4A1 from './vocabulary-pool/en-year-one-next-1.json' with { type: 'json' }
import englishLearningSet4A2 from './vocabulary-pool/en-year-one-next-2.json' with { type: 'json' }
import russianLearningSet4A1 from './vocabulary-pool/ru-year-one-next-1.json' with { type: 'json' }
import russianLearningSet4A2 from './vocabulary-pool/ru-year-one-next-2.json' with { type: 'json' }
import spanishLearningSet4A1 from './vocabulary-pool/es-year-one-next-1.json' with { type: 'json' }
import spanishLearningSet4A2 from './vocabulary-pool/es-year-one-next-2.json' with { type: 'json' }
import englishLearningSet4B1 from './vocabulary-pool/en-year-one-z-1.json' with { type: 'json' }
import englishLearningSet4B2 from './vocabulary-pool/en-year-one-z-2.json' with { type: 'json' }
import spanishLearningSet4B1 from './vocabulary-pool/es-year-one-z-1.json' with { type: 'json' }
import spanishLearningSet4B2 from './vocabulary-pool/es-year-one-z-2.json' with { type: 'json' }
import russianLearningSet4B1 from './vocabulary-pool/ru-year-one-z-1.json' with { type: 'json' }
import russianLearningSet4B2 from './vocabulary-pool/ru-year-one-z-2.json' with { type: 'json' }
import englishLearningSet4C1 from './vocabulary-pool/en-year-one-zz-1.json' with { type: 'json' }
import englishLearningSet4C2 from './vocabulary-pool/en-year-one-zz-2.json' with { type: 'json' }
import russianLearningSet4C1 from './vocabulary-pool/ru-year-one-zz-1.json' with { type: 'json' }
import russianLearningSet4C2 from './vocabulary-pool/ru-year-one-zz-2.json' with { type: 'json' }
import spanishLearningSet4C1 from './vocabulary-pool/es-year-one-zz-1.json' with { type: 'json' }
import spanishLearningSet4C2 from './vocabulary-pool/es-year-one-zz-2.json' with { type: 'json' }
import spanishLearningSet4C3 from './vocabulary-pool/es-year-one-zz-3.json' with { type: 'json' }
import spanishLearningSet4C4 from './vocabulary-pool/es-year-one-zz-4.json' with { type: 'json' }

export function publishCourse(data: unknown): Course {
  const course = courseSchema.parse(data)
  if (!['reviewed', 'automated_checked'].includes(course.reviewStatus) ||
    course.unit.lessons.some(({ pedagogy }) => pedagogy && !['reviewed', 'automated_checked'].includes(pedagogy.quality))) {
    throw new Error('İçerik yayın incelemesini tamamlamalı.')
  }
  return course
}

export const legacyCatalog: Record<Language, Course> = {
  en: publishCourse(en),
  ru: publishCourse(ru),
  es: publishCourse(spanishLegacyCourse),
}

function revise(language: Language, overlay: typeof enPedagogy | typeof ruPedagogy) {
  const course = legacyCatalog[language]
  if (overlay.lessons.length !== course.unit.lessons.length ||
    course.unit.lessons.some(({ id }) => overlay.lessons.filter(({ lessonId }) => lessonId === id).length !== 1)) {
    throw new Error('Ders içerik ekleri derslerle bire bir eşleşmeli.')
  }
  return publishCourse({
    ...course, version: 2, reviewStatus: 'automated_checked',
    unit: { ...course.unit, lessons: course.unit.lessons.map((lesson) => ({
      ...lesson, pedagogy: overlay.lessons.find((item) => item.lessonId === lesson.id)?.pedagogy,
    })) },
    placement: [...course.placement.map((item) => language === 'en' && item.exercise.id === 'en.placement.1'
      ? { ...item, diagnosticConceptId: 'en.experience.detail' } : item), ...overlay.placement],
  })
}

export const baselineCatalog: Record<Language, Course> = {
  en: revise('en', enPedagogy),
  ru: revise('ru', ruPedagogy),
  es: publishCourse(spanishCourse),
}

const batch = { en: [...englishBatch, ...englishTravel, ...englishAdvanced, ...englishInteraction, ...englishHealth, ...englishLife, ...englishSocial, ...englishSeminar, ...englishHome], ru: [...russianBatch, ...russianMovement, ...russianAdvanced, ...russianNarrative, ...russianCommunity, ...russianHome, ...russianSeminar, ...russianCommunication] }

function extend(language: 'en' | 'ru', extension: typeof enExperience | typeof ruExperience, packs: typeof packedLessons) {
  const course = baselineCatalog[language]
  const lessons = course.unit.lessons.map((lesson) => {
    const patch = extension.patches.find(({ lessonId }) => lessonId === lesson.id)
    if (!patch) throw new Error(`Ders eki eksik: ${lesson.id}`)
    return { ...lesson, pedagogy: { ...lesson.pedagogy, receptionRetry: patch.receptionRetry, revision: patch.revision, diagnostic: (extension.diagnostics as Record<string, unknown>)[lesson.id] } }
  })
  const added = extension.lessons.map((lesson) => ({ ...lesson, pedagogy: { ...lesson.pedagogy,
    diagnostic: (extension.diagnostics as Record<string, unknown>)[lesson.id] } }))
  const taught = [...lessons, ...added].map((lesson) => {
    const notes = teaching[lesson.id]
    if (!notes) throw new Error(`Ders öğretimi eksik: ${lesson.id}`)
    return { ...lesson, teaching: notes, concepts: lesson.concepts.map((concept) => {
      const alternative = guidedAlternatives[concept.id]
      return alternative ? { ...concept, variants: [...concept.variants, alternative] } : concept
    }) }
  })
  const authored = batch[language].map((item) => revisedAuthoredLessons.get(item.id) ?? author(language, item))
  const existing = [...taught.map((lesson) => lesson.id === 'en.experience' ? revisePractice(lessonSchema.parse(lesson), experiencePracticeUpdates).lesson : lesson),
    ...continuity[language], ...authored]
  const ordered = [...existing, ...additionsFor(language, existing.map(({ id }) => id), packs),
    ...(language === 'en' ? englishB2General : [])]
  return publishCourse({ ...course, unit: { ...course.unit, lessons: ordered.map((lesson) => addYearOneRepairPractice(addContextActivities(lessonSchema.parse(lesson)))) } })
}

export function createCatalog(packs: typeof packedLessons): Record<Language, Course> {
  return { en: extend('en', enExperience, packs), ru: extend('ru', ruExperience, packs),
    es: publishCourse({ ...spanishCourse, unit: { ...spanishCourse.unit, title: 'İspanyolca öğrenme rotası',
      lessons: [...spanishCourse.unit.lessons, ...additionsFor('es', spanishCourse.unit.lessons.map(({ id }) => id), packs)].map((lesson) => addYearOneRepairPractice(addContextActivities(lesson))) } }) }
}

const poolSenses = [
  ...englishPool, ...englishEverydayA1, ...englishErrandsA2,
  ...russianPool, ...russianEverydayA1, ...russianErrandsA2,
  ...spanishPool, ...spanishEverydayA1, ...spanishErrandsA2,
  ...englishWave2A1, ...englishWave2A2, ...englishWave2B1, ...englishWave2B2,
  ...russianWave2A1, ...russianWave2A2, ...russianWave2B1, ...russianWave2B2,
  ...englishYearOne1, ...englishYearOne2, ...englishYearOne3, ...russianYearOne1, ...russianYearOne2, ...russianYearOne3, ...spanishYearOne1, ...spanishYearOne2, ...spanishYearOne3,
  ...englishLearningSet4A1, ...englishLearningSet4A2, ...russianLearningSet4A1, ...russianLearningSet4A2,
  ...spanishLearningSet4A1, ...spanishLearningSet4A2,
  ...englishLearningSet4B1, ...englishLearningSet4B2, ...russianLearningSet4B1, ...russianLearningSet4B2, ...spanishLearningSet4B1, ...spanishLearningSet4B2,
  ...englishLearningSet4C1, ...englishLearningSet4C2, ...russianLearningSet4C1, ...russianLearningSet4C2,
  ...spanishLearningSet4C1, ...spanishLearningSet4C2, ...spanishLearningSet4C3, ...spanishLearningSet4C4,
]
export function registerFullCatalogVocabulary(courses: Record<Language, Course>) {
  registerVocabularySenses(courses, [...vocabularyPilot, ...vocabularyPhase5, ...vocabularyPhase5Second, ...vocabularyBeginnerCommunication,
      ...vocabularyMvp2bFirstWave, ...vocabularyEsMvp2bFirstWave, ...vocabularyRuMvp2bFirstWave,
      ...vocabularyMvp2bSecondWave, ...vocabularyMvp2bThirdWave, ...vocabularyMvp2bFourthWave, ...poolSenses])
}

export const catalog = createCatalog(packedLessons)
if (import.meta.env) {
  registerFullCatalogVocabulary(catalog)
} else {
  // Raw Node has no Vite pack loader. Its partial catalog can only link to objectives it contains.
  const objectives = new Set(Object.values(catalog).flatMap(({ unit }) => unit.lessons.map(({ objective }) => objective.id)))
  registerVocabularySenses(catalog, [...vocabularyPilot, ...poolSenses.filter((sense) =>
    !('expansion' in sense) || objectives.has(sense.expansion.communication.objectiveId))])
}
