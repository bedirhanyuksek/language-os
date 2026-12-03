import overlay from '../en-pedagogy.json' with { type: 'json' }
import { exerciseSchema } from '../exercise-schema'

export const experiencePracticeUpdates = {
  'en.experience.overview.transfer.1': { explanation: 'My colleague tekil olduğu için has kullanılır. So far, şimdiye kadarki deneyimi anlatır. Bu yüzden has led gerekir. Led, lead fiilinin üçüncü biçimidir.' },
  'en.experience.overview.transfer.2': { explanation: 'So far, şimdiye kadarki deneyimi anlatır. I öznesiyle have, train fiilinin üçüncü biçimiyle trained kullanılır: have trained.' },
  'en.experience.overview.delayed.1': { additionalAnswers: ['has organized'], explanation: 'So far, şimdiye kadarki deneyimi anlatır. Our captain tekil olduğu için has organised veya Amerikan yazımıyla has organized kullanılır.' },
  'en.experience.overview.delayed.2': { explanation: 'So far, şimdiye kadarki deneyimi anlatır. We öznesiyle have completed kullanılır.' },
  'en.experience.detail.transfer.1': { explanation: 'Last June bitmiş bir zamanı gösterir. Start fiilinin past simple biçimi started olur.' },
  'en.experience.detail.transfer.2': { explanation: 'Two weeks ago bitmiş bir zamanı gösterir. Play fiilinin past simple biçimi played olur.' },
  'en.experience.detail.delayed.1': { explanation: 'At six yesterday, dün gerçekleşen eylemi tarihlendirir. Leave fiilinin past simple biçimi left olur.' },
  'en.experience.detail.delayed.2': { explanation: 'Last Friday bitmiş bir zamanı gösterir. Send fiilinin past simple biçimi sent olur.' },
}

const previous = overlay.lessons.find(({ lessonId }) => lessonId === 'en.experience')!.pedagogy.checks
export const previousExperienceExercises = previous.flatMap(({ transfer, delayed }) => [...transfer, ...delayed])
  .filter(({ id }) => Object.hasOwn(experiencePracticeUpdates, id)).map((item) => [item.id, exerciseSchema.parse(item)] as const)

// Preserve draft fingerprints from both published explanations.
const priorCaptain = previousExperienceExercises.find(([id]) => id === 'en.experience.overview.delayed.1')![1]
export const previousExperienceDraftExercises = new Map([[priorCaptain.id, {
  ...priorCaptain, explanation: 'So far, şimdiye kadarki deneyimi anlatır. Our captain tekil olduğu için has organised kullanılır.',
}]])
