import type { Course } from '../schema'
import { vocabularyHeadword, vocabularyIndex } from '../vocabulary'

// Deliberately narrow: unknown nouns and determiners with variable agreement are
// outside this check. These forms occur in the catalog's accepted answers.
const gender = new Map<string, 'f' | 'm'>([
  ['senda', 'f'], ['vereda', 'f'], ['sendero', 'm'], ['panadería', 'f'], ['horno', 'm'],
  ['permiso de conducir', 'm'], ['licencia de conducir', 'f'],
  ['regleta', 'f'], ['multicontacto', 'm'], ['enchufe múltiple', 'm'],
  ['compostera', 'f'], ['compostador', 'm'], ['pajarita', 'f'], ['corbatín', 'm'],
  ['gamba', 'f'], ['camarón', 'm'], ['sartén', 'f'], ['cabezal de ducha', 'm'], ['alcachofa de ducha', 'f'],
  ['marea baja', 'f'], ['pleamar', 'f'], ['bajamar', 'f'], ['tapa', 'f'], ['tapadera', 'f'],
])

export function spanishGapAgreement(prompt: string, answers: readonly string[]) {
  const marker = /\b(la|una|nuestra|el|un|nuestro)\s+___/iu.exec(prompt)?.[1].toLowerCase()
  if (!marker) return []
  const expected = ['la', 'una', 'nuestra'].includes(marker) ? 'f' : 'm'
  return answers.filter((answer) => {
    const known = gender.get(vocabularyHeadword(answer, 'es'))
    return known && known !== expected
  })
}

export function russianAccusativeModel(lemma: string, example: string) {
  if (!/^[а-яё]+[ая]$/iu.test(lemma)) return true
  return !new RegExp(`(?:^|[^а-яё])[а-яё]+(?:ую|юю)\\s+${lemma}(?![а-яё])`, 'iu').test(example)
}

export function vocabularyQualityIssues(course: Course) {
  return [...vocabularyIndex(course).values()].flatMap(({ card, sense, learning, delayedRecall }) => {
    if (!sense || !('expansion' in sense) || !sense.expansion) return []
    if (learning?.use.kind === 'open' && learning.use.sample !== card.example) return [{ cardId: card.id, check: 'model-drift' }]
    if (course.language === 'es' && delayedRecall?.kind === 'fill') {
      return spanishGapAgreement(delayedRecall.prompt, delayedRecall.accepted)
        .map((answer) => ({ cardId: card.id, check: 'gap-agreement', answer }))
    }
    if (course.language === 'ru' && sense.partOfSpeech === 'isim' &&
        !russianAccusativeModel(sense.lemma, card.example)) return [{ cardId: card.id, check: 'model-case' }]
    return []
  })
}
