import { z } from 'zod'
import { idSchema, skillSchema } from '../domain/model'

export const line = z.string().trim().min(1).max(1000)
const common = { id: idSchema, prompt: line, skill: skillSchema, explanation: line }
const source = z.strictObject({ label: line, text: line })
const activitySchema = z.discriminatedUnion('family', [
  z.strictObject({ family: z.literal('repair'), sources: z.tuple([source]), cue: line }),
  z.strictObject({ family: z.literal('compare'), sources: z.tuple([source, source]), cue: line }),
  z.strictObject({ family: z.literal('synthesis'), sources: z.tuple([source, source]), cue: line, fields: z.tuple([line, line]) }),
]).refine(({ sources }) => sources.length === 1 ||
  (sources[0].label !== sources[1].label && sources[0].text !== sources[1].text), 'Kaynaklar birbirinden farklı olmalı.')

const options = z.array(line).min(2).max(10)
export const exerciseSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...common, kind: z.literal('single'), options, accepted: options.element }),
  z.strictObject({ ...common, kind: z.literal('multiple'), options, accepted: z.array(line).min(1) }),
  z.strictObject({ ...common, kind: z.enum(['fill', 'short']), accepted: z.array(line).min(1), activity: activitySchema.optional() }),
  z.strictObject({ ...common, kind: z.enum(['sentence_order', 'word_order']), options, accepted: options }),
  z.strictObject({ ...common, kind: z.literal('matching'), options, prompts: options, accepted: options }),
  z.strictObject({ ...common, kind: z.literal('open'), sample: line }),
]).superRefine((exercise, ctx) => {
  if (exercise.kind === 'fill' && exercise.activity) {
    ctx.addIssue({ code: 'custom', message: 'Bağlamlı etkinlik eksiksiz bir yanıt istemeli.' })
  }
  if (exercise.kind === 'short' && exercise.activity?.family === 'synthesis' &&
    (exercise.activity.fields[0] === exercise.activity.fields[1] ||
      exercise.accepted.some((answer) => answer.split(',').length !== 2 || answer.split(',').some((part) => !part.trim())))) {
    ctx.addIssue({ code: 'custom', message: 'Kaynak birleştirme yanıtı iki parça içermeli.' })
  }
  const sameItems = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
  if ('options' in exercise && new Set(exercise.options.map((value) => value.normalize('NFC').toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').replace(/[.?!]+$/, '').trim())).size !== exercise.options.length) {
    ctx.addIssue({ code: 'custom', message: 'Seçenekler benzersiz olmalı.' })
  }
  if (exercise.kind === 'single' && !exercise.options.includes(exercise.accepted)) {
    ctx.addIssue({ code: 'custom', message: 'Yanıt seçeneklerde bulunmalı.' })
  }
  if (exercise.kind === 'multiple' && (new Set(exercise.accepted).size !== exercise.accepted.length ||
    exercise.accepted.some((answer) => !exercise.options.includes(answer)))) {
    ctx.addIssue({ code: 'custom', message: 'Yanıtlar benzersiz ve seçenekler içinde olmalı.' })
  }
  if ((exercise.kind === 'sentence_order' || exercise.kind === 'word_order') &&
    !sameItems(exercise.options, exercise.accepted)) {
    ctx.addIssue({ code: 'custom', message: 'Sıralama bütün parçaları kullanmalı.' })
  }
  if (exercise.kind === 'matching' && (exercise.prompts.length !== exercise.accepted.length ||
    !sameItems(exercise.options, exercise.accepted))) {
    ctx.addIssue({ code: 'custom', message: 'Eşleştirme bire bir olmalı.' })
  }
})

export type ContextActivity = z.infer<typeof activitySchema>
export const activityLabels: Record<ContextActivity['family'], string> = {
  repair: 'Mesajı düzelt',
  compare: 'Bağlamları karşılaştır',
  synthesis: 'Bilgileri birleştir',
}

export function contextActivityOf(exercise: z.infer<typeof exerciseSchema>) {
  return exercise.kind === 'short' ? exercise.activity : undefined
}
