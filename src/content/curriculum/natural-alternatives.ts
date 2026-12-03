import type { Exercise } from '../schema'

const familyProfile = 'en.family-profile.form.1.transfer.1'
const alternatives = [
  'His mother is coming to the meeting',
  'His mum is coming',
  'His mum is coming to the meeting',
  'His mum will come',
  'His mum will come to the meeting',
]

export function expandedAccepted(id: string, accepted: string[]) {
  return id === familyProfile ? [...accepted, ...alternatives] : accepted
}

export function beforeNaturalAlternatives(exercise: Exercise | undefined) {
  if (exercise?.id !== familyProfile || exercise.kind !== 'short' ||
    !exercise.accepted.some((answer) => alternatives.includes(answer))) return
  return { ...exercise, accepted: exercise.accepted.filter((answer) => !alternatives.includes(answer)) }
}
