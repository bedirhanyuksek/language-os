import { englishB2GeneralFollowups } from './curriculum/b2-general-en'

// These prompts are versioned through the review snapshot. They share the original learning objective.
export const openFollowupContexts: Record<string, { transfer: string; delayed: string }> = {
  ...englishB2GeneralFollowups,
  'en.experience.write': {
    transfer: 'Mahalle film kulübüne katılıyorsun. Daha önce birlikte yaptığın benzer bir etkinliği ve bu etkinliğin ne zaman gerçekleştiğini İngilizce iki cümleyle anlat.',
    delayed: 'Yeni bir öğrenciye daha önce birine öğrettiğin bir beceriyi ve bunu ne zaman yaptığını İngilizce iki kısa cümleyle anlat.',
  },
  'en.media.writing': {
    transfer: 'Kulüp bülteni, pazar etkinliğine “tarihin en kalabalık etkinliği” diyor. Gişe kaydı sadece önceden satılan biletleri saymış. İki kaynağı kullanarak iddia ile doğrulanabilen bilgiyi ayır ve daha güvenilir bir başlık öner.',
    delayed: 'Bir haber, yeni rotanın herkesin yolculuğunu kısalttığını söylüyor. Belediye ölçümü yalnızca sabah tramvayının süresini vermiş. İki kaynağı kullanarak daha dar bir İngilizce sonuç yaz ve hangi verinin eksik olduğunu belirt.',
  },
  'ru.home.writing': {
    transfer: 'Bir arkadaşın odada çantasını arıyor. Rusça kısa bir mesaj yaz. Çantanın sandalyede, kitabın rafta olduğunu belirt.',
    delayed: 'Ev arkadaşına Rusça iki kısa cümle yaz. Anahtarın masada, telefonun çantada olduğunu bildir.',
  },
}
