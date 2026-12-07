import { contextualVocabularyReviews } from '../content/contextual-vocabulary-reviews'
import type { Exercise, VocabularyItem } from '../content/schema'
import { missingCyrillic } from './assessment'
import type { Answer, Language } from './model'

export type VocabularyStage = 'recognition' | 'recall' | 'delayed'

export function vocabularyTeachingNote(card: VocabularyItem, usage = card.grammar) {
  const note = usage?.trim()
  if (!note || [card.context,
    `Bu örnekte “${card.term}”, “${card.meaning}” anlamında. ${card.context}`,
    `${card.term} “${card.meaning}” anlamında kullanılır. ${card.context}`,
  ].includes(note)) return
  return note
}

export function vocabularyFeedback({ stage, card, exercise, language, answer, correct, supported, unknown }: {
  stage: VocabularyStage
  card: VocabularyItem
  exercise: Exercise
  language: Language
  answer: Answer
  correct: boolean
  supported?: boolean
  unknown?: boolean
}) {
  if (unknown) return {
    text: 'Bu ifade öğrenme ihtiyacı olarak kaydedildi; bağımsız başarı sayılmayacak.',
    next: 'Anlamı ve örneği karşılaştır. Sonraki soruda ifadeyi örneğe bakmadan dene.',
  }
  if (correct) {
    if (supported) return { text: 'İpucuyla doğru yanıt verdin.', next: 'Sonraki hatırlamada ipucunu açmadan dene.' }
    if (stage === 'recognition') return { text: 'Bağlamdaki anlamı buldun.', next: 'Şimdi ifadeyi seçenekler olmadan hatırla.' }
    if (stage === 'recall') return {
      text: supported === false ? 'İpucusuz yazılı hatırlama.' : 'Yazılı yanıt doğru.',
      next: 'İfadeyi yeni bir durumda kendi cümlene yerleştir.',
    }
    return { text: 'Doğru hatırladın.', next: 'Bu kullanımı bir sonraki tekrarda yeniden yokla.' }
  }

  const targetAnswers = exercise.kind === 'short' || exercise.kind === 'fill' ? exercise.accepted : []
  const normalize = (value: string) => value.normalize('NFC').toLocaleLowerCase(language).trim().replace(/[.?!]+$/u, '')
  const submitted = typeof answer === 'string' ? normalize(answer) : ''
  const sortWords = (value: string) => value.split(/\s+/u).sort().join(' ')
  const withoutAccents = (value: string) => value.normalize('NFD').replace(/\u0301/gu, '')
  const authored = contextualVocabularyReviews[card.id]
  const contrasts = authored?.sentence === exercise.prompt ? authored.contrast : undefined
  let text = contrasts && Object.hasOwn(contrasts, submitted) ? contrasts[submitted] : undefined
  if (!text && stage !== 'recognition' && language === 'ru' && missingCyrillic(submitted)) {
    text = 'Yanıtta Kiril harfi yok. Rusça klavyeye geçip örnekteki harfleri kontrol et.'
  }
  if (!text && language === 'es' && targetAnswers.some((target) =>
    normalize(target) !== submitted && withoutAccents(normalize(target)) === withoutAccents(submitted))) {
    text = 'Yanıtın hedefle aynı harfleri içeriyor. Yazılı vurgu işaretinin hangi ünlüde olduğuna bak.'
  }
  if (!text && submitted.includes(' ') && targetAnswers.some((target) =>
    normalize(target) !== submitted && sortWords(normalize(target)) === sortWords(submitted))) {
    text = 'Hedef ifadenin sözcükleri yanıtında var. Örnekteki dizilişle karşılaştır.'
  }
  if (!text) text = stage === 'recognition' ? 'Seçtiğin anlam bu örnekteki duruma uymuyor.' :
    'Yanıt bu sorunun hedef biçimiyle eşleşmedi. Anlamı ve ifadenin cümledeki yerini karşılaştır.'

  return {
    text,
    next: stage === 'recognition' ? 'Durumu anlamıyla eşleştir, sonra ifadeyi yazılı olarak dene.' :
      stage === 'delayed' ? 'Bu ifade için kısa bir tekrar planlanacak.' : 'Gecikmeli tekrarda ifadeyi ipucusuz yeniden dene.',
  }
}

export const vocabularySelfCheck: Record<Language, string> = {
  en: 'İfadeyi cümlede hangi sözcüklerin tamamladığına ve dizilişlerine bak. Örnekteki durumdan farklı bir durumda aynı anlamı koru.',
  ru: 'İsmin cümlede özne mi nesne mi olduğuna bak. Edat varsa istediği hâli ve sıfatın isimle uyumunu kontrol et.',
  es: 'İsmin tanımlığını ve sıfatın cinsiyet ile sayı uyumunu kontrol et. Fiilin eylemi yapan kişiyle uyumuna bak.',
}
