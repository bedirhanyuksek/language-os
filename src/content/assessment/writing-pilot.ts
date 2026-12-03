import type { Pedagogy } from '../pedagogy-schema'
import type { Exercise } from '../schema'

export type WritingPilot = {
  id: string
  language: 'en' | 'ru'
  band: 'B1' | 'A1'
  title: string
  exercise: Extract<Exercise, { kind: 'open' }>
  rubric: Pedagogy['rubric']
}

const english: WritingPilot = {
  id: 'en.writing-pilot.v1', language: 'en', band: 'B1', title: 'Davet için yeni bir plan',
  exercise: {
    id: 'en.writing-pilot.v1.message', kind: 'open', skill: 'writing',
    prompt: 'Bir arkadaşın seni cumartesi öğleden sonra açık hava film gösterimine çağırdı. İngilizce kısa bir mesaj yaz. Davete karşılık ver, neden katılamayacağını açıkla ve gün veya saat belirterek başka bir plan öner. Yaklaşık 45–70 sözcük yeterli.',
    sample: 'Hi Alex, thanks for inviting me to the film on Saturday. I’d love to come, but I’m working that afternoon and won’t finish in time. How about meeting for an early dinner on Sunday instead? I’m free from five. Let me know if that works for you.',
    explanation: 'Mesaj davete karşılık veriyor, katılamama nedenini açıklıyor ve arkadaşın yanıtlayabileceği belirli bir alternatif öneriyor.',
  },
  rubric: [
    { criterion: 'İletişim amacı', example: 'Davet, katılamama nedeni ve somut alternatif mesajda yer alıyor.' },
    { criterion: 'Anlaşılabilirlik', example: 'Okur hangi planın değiştiğini ve yeni önerinin ne olduğunu kolayca anlıyor.' },
    { criterion: 'Dil bilgisi', example: 'Fiil biçimleri ve zaman ifadeleri, nedeni ve yeni planı açıkça aktarıyor.' },
    { criterion: 'Kelime seçimi', example: 'Sözcükler duruma ve bir arkadaşa yazılan mesaja uygun.' },
    { criterion: 'Mesaj bütünlüğü', example: 'Davete karşılık, neden ve öneri birbirine bağlanıyor.' },
  ],
}

const russian: WritingPilot = {
  id: 'ru.writing-pilot.v1', language: 'ru', band: 'A1', title: 'Yeni gruba kısa bir tanışma mesajı',
  exercise: {
    id: 'ru.writing-pilot.v1.message', kind: 'open', skill: 'writing',
    prompt: 'Yeni dil kursunun grubuna Rusça kısa bir tanışma mesajı yaz. Adını, yaşadığın şehri ve boş zamanlarında yaptığın bir şeyi söyle. Üç kısa cümle yeterli. İstersen hayalî bilgiler kullan.',
    sample: 'Меня зовут Лена. Я живу в Анкаре. В свободное время я читаю.',
    explanation: 'Mesaj bir ad, yaşanılan şehir ve boş zaman etkinliği aktarıyor.',
  },
  rubric: [
    { criterion: 'Temel bilgi aktarımı', example: 'Ad, şehir ve bir boş zaman etkinliği belirtiliyor.' },
    { criterion: 'Basit cümle kurma', example: 'Her bilgi kısa, kendi başına anlaşılabilen bir cümleyle veriliyor.' },
    { criterion: 'Anlaşılabilirlik', example: 'Küçük hatalar olsa bile okur üç bilgiyi ayırt edebiliyor.' },
    { criterion: 'Temel dil bilgisi ve kelime kullanımı', example: 'Kişi, fiil ve yer ifadeleri anlatılmak istenen bilgiye uyuyor.' },
  ],
}

export function writingPilotFor(language: string) {
  return language === 'en' ? english : language === 'ru' ? russian : undefined
}
