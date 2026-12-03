import { expandedAccepted } from './natural-alternatives'
import { strategyWave } from './strategy-wave'
import { englishTravel } from './travel-en'
import { englishHealth } from './health-en'
import { englishSocial } from './social-en'
import { englishHome } from './home-en'
import { englishSeminar } from './seminar-en'
import { russianBatch } from './ru'
import { russianNarrative } from './narrative-ru'
import { russianCommunity } from './community-ru'
import { russianCommunication } from './communication-ru'
import { spanishCourse } from './es'
import enExperience from '../en-experience.json' with { type: 'json' }
import ruPedagogy from '../ru-pedagogy.json' with { type: 'json' }
import ruExperience from '../ru-experience.json' with { type: 'json' }
import enPedagogy from '../en-pedagogy.json' with { type: 'json' }
import { englishQualityWave } from './quality-wave-en'
import { russianQualityWave } from './quality-wave-ru'
import { exerciseSchema, type ContextActivity } from '../exercise-schema'
import type { Exercise, Lesson } from '../schema'
import { author } from '../continuity'
import { englishLife } from './life-en'
import { russianHome } from './home-ru'

import { contextWave, type ContextItem } from './context-wave'
import { englishBatch } from './en'
import { englishInteraction } from './interaction-en'
import { russianMovement } from './movement-ru'
import { packedLessons } from './packs'

const slices: Record<string, Record<string, ContextItem>> = {
  ...contextWave,
  ...englishQualityWave,
  ...russianQualityWave,
  'en.story': {
    'form.1.guided.1': {
      family: 'repair',
      sources: [['İlk prova sonrası mesaj', 'The rehearsal was yesterday. I thought the other singers will know everyone.']],
      prompt: 'İkinci cümleyi, dünkü beklentiyi anlatacak biçimde baştan yaz. Beklentinin içeriğini koru.',
      accepted: ['I thought the other singers would know everyone'],
      cue: 'Beklentinin kurulduğu anı yesterday ve I thought birlikte belirliyor.',
      explanation: 'Geçmişteki prova öncesi beklenti için will yerine would gelir: I thought the other singers would know everyone.',
    },
    'form.2.guided.1': {
      family: 'compare',
      sources: [['Ders öncesi plan', 'I expected the pottery class to be full.'], ['Dersten sonra mesaj', 'To my surprise, the teacher had saved me a place.']],
      prompt: 'Sonradan doğrulanan bilgiyi ikinci kaynaktan al. İngilizce tek cümleyi “It turned out that” ile başlat.',
      accepted: ['It turned out that the teacher had saved me a place', 'It turned out that the teacher saved me a place'],
      cue: 'İlk mesajda bir tahmin, ikinci mesajda onu değiştiren bir olay var.',
      explanation: 'Öğretmenin yer ayırdığı dersten sonra öğrenildi. It turned out that, tahmini değil bu yeni bilgiyi tanıtır.',
    },
    'form.1.transfer.1': {
      family: 'compare',
      sources: [['Gönüllünün sabah notu', 'I expect the visitors to bring their own tools.'], ['Akşam günlüğü', 'All the tools were provided.']],
      prompt: 'Gönüllünün ilk beklentisini akşam günlüğüne “I thought…” ile aktar. Kimden ne beklendiğini koru.',
      accepted: ['I thought the visitors would bring their own tools', 'I thought visitors would bring their own tools'],
      cue: 'Sabah notu beklentiyi, akşam günlüğü gerçekte ne olduğunu bildiriyor.',
      explanation: 'I thought the visitors would bring their own tools geçmişteki beklentiyi aktarır. Aletlerin hazır olması ayrı bir olaydır.',
    },
    'form.1.transfer.2': {
      family: 'repair',
      sources: [['Film kulübü', 'Before Friday’s screening, Lina thought the hall is going to be empty. In fact, every seat was taken.']],
      prompt: 'Lina’nın beklentisini “Lina thought…” ile tek cümlede, geçmiş anlatıma uygun biçimde yeniden yaz.',
      accepted: ['Lina thought the hall would be empty', 'Lina thought the hall was going to be empty'],
      cue: 'Cuma gösterimi öncesindeki beklentiyi aktar. Sonucu ayrı tut.',
      explanation: 'Lina’nın önceden düşündüğü şey salonun boş kalacağıydı. Would be veya was going to be bu geçmiş bakışı korur.',
    },
    'form.2.transfer.1': {
      family: 'repair',
      sources: [['Kulüp çıkışında mesaj', 'I did not know anyone at the chess club. It turned that my neighbour was a member.']],
      prompt: 'Sonradan öğrenilen bilgiyi bildiren ikinci cümleyi düzelt. Komşu ve üyelik bilgilerini koru.',
      accepted: ['It turned out that my neighbour was a member', 'It turned out that my neighbor was a member',
        'It turned out my neighbour was a member', 'It turned out my neighbor was a member'],
      cue: 'Turn tek başına burada “sonradan anlaşıldı” anlamını vermez.',
      explanation: 'Out, turn out kalıbının parçasıdır. Komşunun üye olduğu kulüpte sonradan öğrenildi.',
    },
    'form.2.transfer.2': {
      family: 'compare',
      sources: [['Yürüyüş öncesi', 'I assumed I was the only beginner.'], ['Yürüyüş sonrası', 'The guide told me two other walkers were new.']],
      prompt: 'Yürüyüşten sonra öğrendiğin bilgiyi “It turned out…” ile İngilizce aktar. Sadece yürüyüşçü sayısını ve onların yeni olduğunu belirt.',
      accepted: ['It turned out that two other walkers were new', 'It turned out two other walkers were new'],
      cue: 'Rehberin verdiği bilgi, ilk varsayımı değiştiriyor.',
      explanation: 'Two other walkers were new, rehberin paylaştığı yeni bilgi. It turned out bu keşfi ilk beklentiden ayırır.',
    },
    'form.1.delayed.1': {
      family: 'repair',
      sources: [['Dünkü komşu buluşması', 'Before I went, I thought nobody will speak to me.']],
      prompt: 'Dünkü beklentiyi doğru biçimde aktar. “I thought” ile başlayan tek cümleyi yeniden yaz.',
      accepted: ['I thought nobody would speak to me', 'I thought no one would speak to me', 'I thought nobody would talk to me',
        'I thought no one would talk to me'],
      cue: 'Before I went beklentinin ne zaman oluştuğunu veriyor.',
      explanation: 'I thought geçmişteki bakışı kurduğu için o andaki gelecek beklentisi would speak veya would talk ile aktarılır.',
    },
    'form.2.delayed.1': {
      family: 'compare',
      sources: [['Bilet kuyruğundaki varsayım', 'I assumed the café was closed.'], ['Görevlinin cevabı', 'The café is open, but the entrance is upstairs.']],
      prompt: 'Açık olma bilgisini sonradan öğrenilen bir gerçek olarak “It turned out…” ile aktar. Girişin yerini ekleme.',
      accepted: ['It turned out that the café was open', 'It turned out the café was open', 'It turned out that the cafe was open', 'It turned out the cafe was open'],
      cue: 'Görevli, ilk varsayımı düzeltiyor. Yalnızca çalışma durumunu aktar.',
      explanation: 'The café was open, görevlinin doğruladığı bilgidir. It turned out ile bu bilgiyi sonradan öğrendiğini bildirirsin.',
    },
  },
  'en.media': {
    'form.1.guided.1': {
      family: 'repair',
      sources: [['Bülten taslağı', 'The headline proves that the library is closing. The council has not made a decision yet.']],
      prompt: 'İlk cümleyi yeniden yaz. “The headline” ile başla ve kapanmayı kesin kanıt yerine başlığın iddiası olarak aktar.',
      accepted: ['The headline claims that the library is closing', 'The headline claims the library is closing',
        'The headline says that the library is closing', 'The headline says the library is closing'],
      cue: 'Karar kaydı yok. Bilginin kaynağı başlığın kendisi.',
      explanation: 'Claims veya says ifadeyi başlığa atfeder. Proves ise taslağın dayanak sunmadan kesinlik iddia etmesine yol açar.',
    },
    'form.2.guided.1': {
      family: 'synthesis', fields: ['Kesinleşen mekân', 'Belirsiz ölçüm'],
      sources: [['Etkinlik programı', 'The outdoor show was moved to the library. It was not cancelled.'], ['Sayım notu', 'Volunteers counted the square only. There is no library count.']],
      prompt: 'İki kaynağı birleştir. İngilizce şu iki kısa bilgiyi sırayla yaz: gösterinin yeni mekânı ve belirlenemeyen katılım ölçümü.',
      accepted: ['the library, total attendance', 'library, total attendance', 'the library, overall attendance', 'library, overall attendance',
        'the library, total visitor numbers', 'library, total visitor numbers'],
      cue: 'Program mekânı doğruluyor. Meydan sayımı, diğer mekânı kapsamıyor.',
      explanation: 'Gösteri kütüphaneye taşındı. Kütüphane sayılmadığı için etkinliğin toplam katılımı belirlenemiyor.',
    },
    'form.1.transfer.1': {
      family: 'compare',
      sources: [['Mahalle paylaşımı', 'The last bus never came.'], ['Ulaşım kayıt özeti', 'The GPS trace shows that the bus reached the last stop eight minutes late.']],
      prompt: 'İngilizce “The post…” ile başla. Kayıttaki sonucu kullanmadan, paylaşımın iddiasını kaynağıyla aktar.',
      accepted: ['The post claims that the last bus never came', 'The post claims the last bus never came', 'The post alleges that the last bus never came',
        'The post alleges the last bus never came', 'The post says that the last bus never came', 'The post says the last bus never came'],
      cue: 'Soru senden paylaşımın iddiasını istiyor. GPS kaydı ayrı bir kaynak.',
      explanation: 'The post claims veya alleges ile iddia sahibini belirtirsin. Aracın sekiz dakika gecikmesi ise GPS kaydının bulgusudur.',
    },
    'form.2.transfer.1': {
      family: 'synthesis', fields: ['Nereden alınabilir?', 'Güncel fiyat'],
      sources: [['Müze fiyat listesi', 'The family ticket still costs £18 at the desk.'], ['Rezervasyon sayfası', 'Only individual tickets can be booked online.']],
      prompt: 'Bir aile internetten £18’lik aile biletini bulamıyor. İki kaynağa dayanarak İngilizce kısa yanıt ver. Önce nereden bilet alabileceklerini, sonra aile bileti fiyatını yaz.',
      accepted: ['at the desk, £18', 'at the desk, 18 pounds', 'at the ticket desk, £18', 'at the ticket desk, 18 pounds',
        'buy it at the desk, £18', 'buy it at the desk, 18 pounds', 'at the museum desk, £18', 'at the ticket office, £18'],
      cue: 'Aile biletinin fiyatı ile çevrim içi bilet türü iki farklı erişim koşulunu gösteriyor.',
      explanation: 'Aile bileti gişede £18. İnternetten sadece bireysel bilet alınıyor. Bu iki bilgi birlikte, fiyat artışından ayrı bir erişim sorunu gösteriyor.',
    },
    'form.2.transfer.2': {
      family: 'compare',
      sources: [['Vardiya notu', 'The reception desk recorded seven complaints before noon.'], ['Denetim kapsamı', 'The afternoon log was not available to the auditor.']],
      prompt: 'İngilizce tek kısa ifadeyle denetimin doğrulayamadığı zaman dilimini yaz.',
      accepted: ['the afternoon', 'that afternoon', 'after noon', 'the afternoon shift'],
      cue: 'Sabah ve öğleden sonranın kayıt kapsamı aynı değil.',
      explanation: 'Sabah şikâyetleri sayıldı. Eksik kayıt, öğleden sonraki şikâyetler hakkında sonuca varmayı engelliyor.',
    },
    'form.1.delayed.1': {
      family: 'repair',
      sources: [['Dergi cümlesi', 'The columnist proves that the new cycle lane reduced traffic. The traffic count is still under review.']],
      prompt: 'İlk cümleyi düzelt. “The columnist” ile başla ve düşüşü kesinleşmemiş bir iddia olarak aktar.',
      accepted: ['The columnist claims that the new cycle lane reduced traffic', 'The columnist claims the new cycle lane reduced traffic',
        'The columnist argues that the new cycle lane reduced traffic', 'The columnist argues the new cycle lane reduced traffic'],
      cue: 'Trafik sayımı henüz incelemede. Yazarın ifadesi bir görüş veya iddia.',
      explanation: 'Claims veya argues, iddiayı yazara atfeder. Proves için bu metinde tamamlanmış bir doğrulama yok.',
    },
    'form.2.delayed.1': {
      family: 'synthesis', fields: ['Pazartesi sayımı', 'Verisi eksik günler'],
      sources: [['Kulüp raporu', 'Monday’s trial had 24 visitors. The hall was closed on Tuesday.'], ['Karşılaştırma notu', 'No figures were collected from Wednesday to Sunday.']],
      prompt: 'İngilizce önce kesinleşen pazartesi ziyaretçi sayısını, sonra karşılaştırma için verisi olmayan gün aralığını yaz.',
      accepted: ['24, Wednesday to Sunday', '24 visitors, Wednesday to Sunday', '24, from Wednesday to Sunday', '24 visitors, from Wednesday to Sunday',
        'twenty-four, Wednesday to Sunday', 'twenty-four visitors, Wednesday to Sunday'],
      cue: 'Salı günü salonun kapalı olduğu biliniyor. Veri toplanmayan günler farklı.',
      explanation: 'Pazartesi 24 ziyaretçi kaydedildi. Çarşambadan pazara veri toplanmadığı için o günleri karşılaştıramıyoruz.',
    },
  },
  'ru.home': {
    'form.1.guided.1': {
      family: 'repair',
      sources: [['Bir arkadaşın mesajı', 'Где книга? — Книга в комната.']],
      prompt: 'Rusça cevabı düzelt. Kitabın odada olduğunu tam cümleyle söyle.',
      accepted: ['Книга в комнате', 'В комнате книга', 'Книга находится в комнате'],
      cue: 'Где? bulunduğu yeri sorar. Комната kelimesinin biçimine dikkat et.',
      explanation: 'Kitap odanın içinde ve yer değiştirmiyor. В ile yer bildirirken комната → комнате olur.',
    },
    'form.2.guided.1': {
      family: 'compare',
      sources: [['Arkadaşın sorusu', 'Где ключ: на столе или в сумке?'], ['Gördüğün yer', 'Anahtar masanın üstünde. Çantanın içinde kalem var.']],
      prompt: 'Arkadaşına Rusça bir tam cümleyle anahtarın konumunu söyle. Çantadaki kalemi anlatma.',
      accepted: ['Ключ на столе', 'На столе ключ', 'Ключ лежит на столе'],
      cue: 'Anahtarla kalemin yerini birbirinden ayır. Masanın üstünde, bir yüzey konumu.',
      explanation: 'Anahtar masanın üstünde: на столе. В сумке, ikinci nesne olan kalemin bulunduğu yeri anlatır.',
    },
    'form.1.transfer.1': {
      family: 'compare',
      sources: [['Misafirin sorusu', 'Где пальто? Я вижу только сумку.'], ['Ev sahibinin notu', 'Palto dolabın içinde, çanta sandalyede.']],
      prompt: 'Paltonun yerini Rusça tek cümleyle söyle.',
      accepted: ['Пальто в шкафу', 'В шкафу пальто', 'Пальто висит в шкафу', 'Пальто находится в шкафу'],
      cue: 'Paltodan söz ediyorsun. Sandalye çantanın yeri.',
      explanation: 'Dolapta sabit yer bildirirken в шкафу kullanılır. На стуле bu diyalogda çantanın konumudur.',
    },
    'form.1.transfer.2': {
      family: 'repair',
      sources: [['Kapıya bırakılmış mesaj', 'Телефон в сумка.']],
      prompt: 'Telefonun çantanın içinde olduğunu söyleyen mesajı Rusça düzelt.',
      accepted: ['Телефон в сумке', 'В сумке телефон', 'Телефон лежит в сумке'],
      cue: 'Çantanın içinde bir yer bildiriliyor. Сумка kelimesinin biçimini değiştir.',
      explanation: 'Где телефон? sorusuna в сумке diye yanıt verilir. Сумка → сумке.',
    },
    'form.2.transfer.1': {
      family: 'repair',
      sources: [['Evden çıkarken not', 'Письмо на полка.']],
      prompt: 'Mektubun rafta olduğunu söylemek için notu Rusça düzelt.',
      accepted: ['Письмо на полке', 'На полке письмо', 'Письмо лежит на полке'],
      cue: 'Mektubun sabit konumunu anlatıyorsun. Полка kelimesinin sonuna bak.',
      explanation: 'Rafta ifadesi на полке olur. На yüzeyi, полке ise burada sabit konumu gösterir.',
    },
    'form.2.transfer.2': {
      family: 'compare',
      sources: [['Arkadaşın mesajı', 'Где чашка?'], ['Mutfak listesi', 'Fincan rafta. Tabak masada.']],
      prompt: 'Çay hazırlayan arkadaşına fincanın yerini Rusça söyle.',
      accepted: ['Чашка на полке', 'На полке чашка', 'Чашка стоит на полке'],
      cue: 'Fincanın yerini soruyor. Masa, tabağın yeri.',
      explanation: 'На полке rafta demektir. На столе ifadesi bu listede tabağın yerini verir.',
    },
    'form.1.delayed.1': {
      family: 'repair',
      sources: [['Otel odasında mesaj', 'Паспорт в сумка.']],
      prompt: 'Pasaportun çantanın içinde olduğunu Rusça tek cümleyle söyle. Mesajdaki hatayı düzelt.',
      accepted: ['Паспорт в сумке', 'В сумке паспорт', 'Паспорт лежит в сумке'],
      cue: 'Soru pasaportun nerede olduğunu soruyor.',
      explanation: 'Pasaport yer değiştirmiyor. Çantanın içindeki sabit konum için в сумке kullan.',
    },
    'form.2.delayed.1': {
      family: 'compare',
      sources: [['Ofisteki soru', 'Где журнал?'], ['Masa ve raf notu', 'Dergi masada. Sözlük rafta.']],
      prompt: 'İş arkadaşına derginin yerini Rusça söyle.',
      accepted: ['Журнал на столе', 'На столе журнал', 'Журнал лежит на столе'],
      cue: 'Журнал dergidir. Sözlüğün bulunduğu rafı belirtme.',
      explanation: 'Dergi masanın üzerinde: на столе. На полке ise sözlüğün konumunu verir.',
    },
  },
}

const previous = new Map<string, Exercise>()
export function addContextActivities(lesson: Lesson): Lesson {
  const slice = strategyWave[lesson.id] ? { ...slices[lesson.id], ...strategyWave[lesson.id] } : slices[lesson.id]
  if (!slice || !lesson.pedagogy) return lesson
  const seen = new Set<string>()
  const revise = (exercise: Exercise): Exercise => {
    const item = slice[exercise.id.slice(lesson.id.length + 1)]
    if (!item) return exercise
    seen.add(exercise.id)
    previous.set(exercise.id, exerciseSchema.parse(exercise))
    const { family, cue, sources, fields, prompt, accepted, explanation } = item
    return { prompt, accepted: expandedAccepted(exercise.id, accepted), explanation, id: exercise.id, skill: exercise.skill, kind: 'short',
      activity: { family, cue, sources: sources.map(([label, text]) => ({ label, text })), ...(fields && { fields }) } as ContextActivity }
  }
  const revised = { ...lesson, concepts: lesson.concepts.map((concept) => ({ ...concept, variants: concept.variants.map(revise) })),
    pedagogy: { ...lesson.pedagogy, checks: lesson.pedagogy.checks.map((check) => ({
      ...check, transfer: check.transfer.map(revise), delayed: check.delayed.map(revise),
    })) } }
  if (seen.size !== Object.keys(slice).length) throw new Error(`${lesson.id}: bağlamlı etkinlik kimliği yayınla eşleşmiyor.`)
  return revised
}

// Build historical definitions independently of the runtime catalog, including on restore.
const hasContext = (id: string) => Object.hasOwn(slices, id) || Object.hasOwn(strategyWave, id)
for (const module of [...englishLife, ...russianHome, ...englishBatch, ...englishInteraction, ...russianMovement,
  ...englishTravel, ...englishHealth, ...englishSocial, ...englishHome, ...englishSeminar,
  ...russianBatch, ...russianNarrative, ...russianCommunity, ...russianCommunication]) {
  if (hasContext(module.id)) addContextActivities(author(module.id.startsWith('en.') ? 'en' : 'ru', module))
}
for (const lesson of [...spanishCourse.unit.lessons, ...packedLessons.map(({ lesson }) => lesson)]) {
  if (hasContext(lesson.id)) addContextActivities(lesson)
}
for (const { lessonId, pedagogy } of [...enPedagogy.lessons, ...ruPedagogy.lessons,
  ...[...enExperience.lessons, ...ruExperience.lessons].map(({ id, pedagogy }) => ({ lessonId: id, pedagogy }))]) {
  for (const { transfer, delayed } of pedagogy.checks) for (const exercise of [...transfer, ...delayed]) {
    if (Object.hasOwn(strategyWave[lessonId] ?? {}, exercise.id.slice(lessonId.length + 1))) {
      previous.set(exercise.id, exerciseSchema.parse(exercise))
    }
  }
}
export const previousContextExercises: ReadonlyMap<string, Exercise> = previous

export const qualityWaveIds = new Set(Object.entries({ ...englishQualityWave, ...russianQualityWave })
  .flatMap(([lessonId, entries]) => Object.keys(entries).map((id) => `${lessonId}.${id}`)))
