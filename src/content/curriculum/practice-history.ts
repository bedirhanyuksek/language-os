import { author, revisePractice } from '../continuity'
import { clarifyIntentUpdates, russianCommunication } from './communication-ru'
import { englishBatch, reportUpdates } from './en'
import { packedLessons } from './packs'

const clarifyIntent = russianCommunication.find(({ id }) => id === 'ru.clarify-intent')!
const report = englishBatch.find(({ id }) => id === 'en.report')!
const revised = [
  revisePractice(author('ru', clarifyIntent), clarifyIntentUpdates),
  revisePractice(author('en', report), reportUpdates),
]

export const revisedAuthoredLessons = new Map(revised.map(({ lesson }) => [lesson.id, lesson]))
export const previousCurriculumExercises = new Map([
  ...packedLessons.flatMap(({ previousExercises }) => [...previousExercises]),
  ...revised.flatMap(({ previousExercises }) => [...previousExercises]),
])
