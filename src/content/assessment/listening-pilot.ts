import type { ListeningActivity } from '../pedagogy-schema'
import type { Exercise } from '../schema'
import { assessmentBank } from './bank'

type PilotLanguage = 'en' | 'ru'
type PilotQuestion = { label: string; exercise: Extract<Exercise, { kind: 'single' }> }

function question(id: string, label: string, prompt: string, options: [string, string, string], correct: number,
  explanation: string): PilotQuestion {
  return { label, exercise: { id, kind: 'single', skill: 'listening', prompt, options, accepted: options[correct], explanation } }
}

function pilot(language: PilotLanguage, sourceId: string, band: 'A1' | 'B2', title: string, questions: PilotQuestion[]) {
  const source = assessmentBank.find(({ id }) => id === sourceId)
  if (!source?.transcript) throw new Error(`Dinleme kaynağının transkripti bulunamadı: ${sourceId}`)
  const audio = { kind: 'recording', src: `/audio/${sourceId}.mp3`, synthetic: true,
    locale: language === 'en' ? 'en-US' : 'ru-RU', license: 'MIT', source: 'https://github.com/espeak-ng/espeak-ng' } satisfies ListeningActivity['audio']
  return { id: `${language}.listening-pilot.v1`, language, sourceId, band, title, audio, transcript: source.transcript, questions }
}

const english = pilot('en', 'en.assess.adv.l1', 'B2', 'Deneme hakkında karar', [
  question('en.listening-pilot.v1.main', 'Konuşmacının önerisi', 'Konuşmacı şimdilik hangi kararı destekliyor?', [
    'Denemeyi yeni yerlerde hemen başlatmak.',
    'Denemeyi yürürlükte tutup genişletme kararını ertelemek.',
    'Denemeyi mevcut yerlerde de durdurmak.',
  ], 1, 'Konuşmacı çalışmanın sürmesine razı. “I wouldn’t extend it yet” diyerek kapsamın şimdilik büyütülmesine karşı çıkıyor.'),
  question('en.listening-pilot.v1.detail', 'Gerekçe', 'Mevcut sonuçlar konuşmacıya neden yetmiyor?', [
    'Bekleme süreleri hakkında iki yerden de veri gelmedi.',
    'İki yer birbirine zıt sonuçlar bildirdi.',
    'Akşam ve gece saatlerinde ne olduğu incelenmedi.',
  ], 2, 'İki yer daha kısa bekleme bildirdi. İnceleme akşam altıda bittiği için gece saatlerinde ne olduğu bilinmiyor.'),
])

const russian = pilot('ru', 'ru.assess.a1.l2', 'A1', 'Sabah mesajı', [
  question('ru.listening-pilot.v1.main', 'Gündelik durum', 'Maria ve yanındaki kişi şu anda ne yapıyor?', [
    'Eve yürüyorlar.', 'Bilet alıyorlar.', 'Otobüs bekliyorlar.',
  ], 2, '«Мы ждём автобус» ifadesinde «мы» birlikte olduklarını, «ждём автобус» otobüs beklediklerini söylüyor.'),
  question('ru.listening-pilot.v1.detail', 'Kişi bilgisi', 'Maria’nın yanında kim var?', [
    'Pavel', 'Ivan', 'Oleg',
  ], 0, '«Со мной Павел» Pavel’in Maria’nın yanında olduğunu söyler. Ivan ise hâlâ evde.'),
])

export type ListeningPilot = typeof english

export function listeningPilotFor(language: string) {
  return language === 'en' ? english : language === 'ru' ? russian : undefined
}
