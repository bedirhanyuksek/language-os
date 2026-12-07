import en_a1 from './contextual-vocabulary/en-a1.json' with { type: 'json' }
import en_a2 from './contextual-vocabulary/en-a2.json' with { type: 'json' }
import en_b1 from './contextual-vocabulary/en-b1.json' with { type: 'json' }
import en_b2_plus from './contextual-vocabulary/en-b2+.json' with { type: 'json' }
import en_b2 from './contextual-vocabulary/en-b2.json' with { type: 'json' }
import en_c1 from './contextual-vocabulary/en-c1.json' with { type: 'json' }
import en_c2 from './contextual-vocabulary/en-c2.json' with { type: 'json' }
import es_a1 from './contextual-vocabulary/es-a1.json' with { type: 'json' }
import es_a2 from './contextual-vocabulary/es-a2.json' with { type: 'json' }
import es_b1 from './contextual-vocabulary/es-b1.json' with { type: 'json' }
import ru_a1 from './contextual-vocabulary/ru-a1.json' with { type: 'json' }
import ru_a2 from './contextual-vocabulary/ru-a2.json' with { type: 'json' }
import ru_b1 from './contextual-vocabulary/ru-b1.json' with { type: 'json' }
import ru_b2 from './contextual-vocabulary/ru-b2.json' with { type: 'json' }
import ru_c1 from './contextual-vocabulary/ru-c1.json' with { type: 'json' }
import ru_c2 from './contextual-vocabulary/ru-c2.json' with { type: 'json' }

type ContextualReview = {
  situation: string
  sentence: string
  accepted: string[]
  guidance: string
  contrast?: Readonly<Record<string, string>>
}

export const package5bContextualVocabularyReviews: Readonly<Record<string, ContextualReview>> = {
  'en.pool-everyday.4.card': {
    situation: 'Bir otelden masraf dökümü isteme', sentence: 'The room and meals appear as one charge. Could you email me an ___?',
    accepted: ['itemised bill', 'itemized bill'],
    guidance: 'Itemised bill, masrafları ayrı satırlarda gösterir. Itemised ve itemized aynı sözcüğün iki yazımı.',
    contrast: { receipt: 'Receipt ödemenin yapıldığını gösterir. Burada her ücretin ayrı yazıldığı hesabı istiyorsun.' },
  },
  'en.pool-wave2-b1.deadline.card': {
    situation: 'Bir yarışmaya başvuru', sentence: 'Applications close on Friday. Can we submit ours before the ___?',
    accepted: ['deadline', 'due date'],
    guidance: 'Deadline ve due date, işin o zamana kadar tamamlanması gerektiğini belirtir.',
    contrast: { appointment: 'Appointment bir görüşme randevusudur. Cuma günü burada görüşme saati değil, son başvuru tarihi.' },
  },
  'en.pool-wave2-b1.assignment.card': {
    situation: 'Gönüllülere görev dağıtma', sentence: 'My ___ this morning is to sign visitors in.',
    accepted: ['assignment', 'task'],
    guidance: 'Assignment burada sana verilmiş iş. İsimden sonra gelen is to sign visitors in, görevin ne olduğunu söyler.',
    contrast: { appointment: 'Appointment planlanmış bir görüşmedir. Ziyaretçileri kayda alma burada verilen iş.' },
  },
  'en.pool-wave2-b1.advice.card': {
    situation: 'İlk kez bisiklet kiralama', sentence: 'Could you give me some ___ on choosing a bike for the hills?',
    accepted: ['advice', 'guidance'],
    guidance: 'Tavsiye isterken some advice veya some guidance kullanılır. Advice bu anlamda sayılamaz.',
    contrast: { advices: 'Advice sözcüğüne normalde çoğul -s gelmez. Bir öneri için a piece of advice denebilir.', 'an advice': 'Advice sayılamaz. Burada some zaten miktarı belirtir.' },
  },
  'en.pool-wave2-b1.suggest.card': {
    situation: 'Bir ziyareti yağmura göre planlama', sentence: 'It may rain on Saturday. I ___ visiting the indoor market instead.',
    accepted: ['suggest', 'propose'],
    guidance: 'Önerilen eylem visiting ile verilmiş. Suggest veya propose burada öneriyi tanıtır.',
    contrast: { 'suggest to': 'Bu cümlede eylem visiting biçiminde. Suggest ile doğrudan visiting kullan.' },
  },
  'en.pool-wave2-b1.available.card': {
    situation: 'Muayene saati arama', sentence: 'Is the dentist ___ after four on Thursday?',
    accepted: ['available', 'free'],
    guidance: 'Is the dentist ...? ile bir kişinin o saatte müsait olup olmadığını soruyorsun.',
    contrast: { busy: 'Busy, kişinin meşgul olduğunu sorar. Buradaki hedef boş zaman olup olmadığını öğrenmek.' },
  },
  'en.pool-wave2-b1.replace.card': {
    situation: 'Okulda arızalı ekipman bildirme', sentence: 'The hall clock has stopped again. We need to ___ it with a reliable one.',
    accepted: ['replace'],
    guidance: 'Replace X with Y, X’in yerine Y’yi koymak demektir.',
    contrast: { repair: 'Repair mevcut saati onarır. With a reliable one, yerine başka saat koyacağını söylüyor.' },
  },
  'en.pool-wave2-b1.put-off.card': {
    situation: 'Mahalle toplantısını taşıma', sentence: 'The room is closed tonight. Can we ___ the meeting until next week?',
    accepted: ['put off', 'postpone'],
    guidance: 'Until next week, toplantının iptal edilmediğini ve başka zamana alındığını gösteriyor.',
    contrast: { cancel: 'Cancel ile toplantı iptal olur. Burada etkinlik gelecek haftaya alınıyor.' },
  },
  'en.pool-wave2-b1.apologise.card': {
    situation: 'Bir teslimat hatasını kabul etme', sentence: 'We sent the parcel to the wrong address. I want to ___ for the inconvenience.',
    accepted: ['apologise', 'apologize', 'say sorry'],
    guidance: 'Apologise for ile özür nedenini belirt. Say sorry for da bu konumda kullanılabilir.',
  },
  'en.pool-wave2-b2.allocate.card': {
    situation: 'Bir yardım etkinliğine bütçe ayırma', sentence: 'We can ___ £500 for transport and use the rest for meals.',
    accepted: ['allocate', 'set aside', 'assign'],
    guidance: 'İfade burada bütçenin bir bölümünü belirli bir amaca ayırır. Geri kalanı başka gider için kullanılacaktır.',
  },
  'en.pool-wave2-b2.set-out.card': {
    situation: 'Yeni bir grubun kurallarını açıklama', sentence: 'The welcome email will ___ the rules for borrowing cameras.',
    accepted: ['set out', 'outline'],
    guidance: 'Set out ve outline, burada kuralları okuyucuya düzenli biçimde aktarmayı ifade eder.',
    contrast: { 'set up': 'Set up bir şeyi kurmak anlamına gelebilir. E-posta burada kuralların ne olduğunu açıklıyor.' },
  },
  'en.pool-wave2-b2.acknowledge.card': {
    situation: 'Bir saha notunda belirsizliği açıklama', sentence: 'Our report should ___ that the figures for Monday are incomplete.',
    accepted: ['acknowledge', 'recognise', 'recognize', 'admit'],
    guidance: 'Ardından gelen that cümlesi, eksik veriye ilişkin kabul edilen olguyu veriyor.',
    contrast: { deny: 'Deny olguyu reddeder. Burada eksik veriyi açıkça kabul etmen isteniyor.' },
  },
  'ru.pool-foundations-a1.kitchen.card': {
    situation: 'Kiralık evi gezerken', sentence: 'Слева спальня, а справа ___ с плитой.',
    accepted: ['кухня'],
    guidance: 'Плита ocak demek. Sağdaki odayı mutfak olarak tarif ediyorsun. Кухня burada yalın hâlde.',
  },
  'ru.pool-foundations-a1.window.card': {
    situation: 'Sınıfta pencereyi açmak için izin isteme', sentence: 'Дверь уже открыта, но здесь душно. Можно открыть ___?',
    accepted: ['окно'],
    guidance: 'Открыть окно, pencereyi açmak demektir. Nötr окно, bu nesne konumunda biçimini korur.',
    contrast: { дверь: 'Дверь kapı demek. Bu görevde havalandırmak için pencereyi açmayı istiyorsun.' },
  },
  'ru.pool-foundations-a1.kettle.card': {
    situation: 'Misafire çay hazırlama', sentence: 'Гости хотят чай. Поставь ___ на плиту.',
    accepted: ['чайник'],
    guidance: 'Чайник çay için su ısıtılan kap. На плиту, kabı ocağın üzerine koyacağını belirtir.',
    contrast: { чашка: 'Чашка fincan demek. Çay fincanda içilir, su ocakta чайник ile ısıtılır.' },
  },
  'ru.pool-foundations-a1.cup.card': {
    situation: 'Ofiste fincanla kahve servisi', sentence: 'Для кофе мне нужна чистая ___ с блюдцем.',
    accepted: ['чашка'],
    guidance: 'Нужна ve чистая, dişil чашка ile uyumlu. Cümlede fincana ihtiyaç duyulduğu söyleniyor.',
    contrast: { чашку: 'Чашку biçimi купить чашку gibi nesne konumunda kullanılır. Нужна чистая ... burada yalın чашка ister.' },
  },
  'ru.pool-foundations-a1.bread.card': {
    situation: 'Piknik alışverişi', sentence: 'Сыр уже есть. Для бутербродов купи ещё ___.',
    accepted: ['хлеб'],
    guidance: 'Бутерброд için ekmek gerekir. Хлеб burada satın alınan nesne ve biçimi değişmiyor.',
  },
  'ru.pool-foundations-a1.ticket.card': {
    situation: 'Müze girişinde', sentence: 'У входа в музей покажите ___.',
    accepted: ['билет'],
    guidance: 'Покажите, gösterin demektir. Bileti isterken билет kullanılır, bu nesne konumunda ek almaz.',
    contrast: { билета: 'Билета, нет билета gibi başka bir yapıda kullanılabilir. Покажите sonra билет gerekiyor.' },
  },
  'ru.pool-foundations-a1.wash.card': {
    situation: 'Yemek pişirirken', sentence: 'Перед салатом надо ___ овощи.',
    accepted: ['мыть', 'помыть'],
    guidance: 'Надо ardından mastar gelir. Мыть yıkama eylemini, помыть ise bir kez yapıp bitirmeyi öne çıkarabilir.',
  },
  'ru.pool-foundations-a1.close.card': {
    situation: 'Yağmur başlarken', sentence: 'Начался дождь. Нужно ___ окно.',
    accepted: ['закрыть'],
    guidance: 'Закрыть bir pencereyi veya kapıyı kapatmak için kullanılır. Нужно ardından mastar gelir.',
    contrast: { выключить: 'Выключить cihazı veya ışığı kapatmak için kullanılır. Pencere için закрыть kullan.' },
  },
  'ru.pool-foundations-a1.wait.card': {
    situation: 'Klinik erken kapalıyken', sentence: 'Врач ещё занят. Нам нужно ___ здесь.',
    accepted: ['ждать', 'подождать'],
    guidance: 'Ждать bekleme eylemi. Подождать biraz beklemeyi de anlatabilir. Нужно yanında iki biçim de mastardır.',
  },
  'ru.pool-foundations-a1.early.card': {
    situation: 'Sabah uçağına yetişme', sentence: 'Самолёт в семь утра, поэтому мы выходим из дома ___.',
    accepted: ['рано'],
    guidance: 'Рано, evden ne zaman çıktıklarını anlatıyor. Bir isimle uyum kurmaz.',
    contrast: { ранний: 'Ранний bir ismi niteler. Burada выходим eyleminin ne zaman olduğu soruluyor, bu yüzden рано.' },
  },
  'ru.pool-wave2-a2.gostinitsa.card': {
    situation: 'Sabah trenine yakın konaklama arama', sentence: 'У нас ранний поезд. Нам подойдёт ___ у вокзала.',
    accepted: ['гостиница', 'отель'],
    guidance: 'Гостиница ve отель otel anlamında kullanılabilir. Bu cümlede ikisi de bize uygun konaklama yerini belirtir.',
  },
  'ru.pool-wave2-a2.podklyuchit.card': {
    situation: 'Yolculukta telefonu şarj etme', sentence: 'Телефон разрядился. Нужно ___ его к зарядному устройству.',
    accepted: ['подключить', 'подсоединить'],
    guidance: 'К, bağlanılan cihazı gösterir. Нужно sonrasında подключить veya подсоединить mastarını kullan.',
  },
  'es.pool-foundations-a1.kitchen.card': {
    situation: 'Yeni evde kahvaltı hazırlama', sentence: 'El dormitorio está arriba. El desayuno está en la ___, junto al horno.',
    accepted: ['cocina'],
    guidance: 'Horno fırın, cocina burada mutfak odası. En la, odanın içinde bulunmayı bildirir.',
  },
  'es.pool-foundations-a1.towel.card': {
    situation: 'Havuz çantası hazırlama', sentence: 'Para secarte después de nadar, lleva una ___.',
    accepted: ['toalla'],
    guidance: 'Secarte kurulanmak demek. Una toalla, havluyu dişil tanımlıkla söyler.',
    contrast: { manta: 'Manta battaniye. Bu bağlamda yüzdükten sonra kurulanmak için toalla gerekiyor.' },
  },
  'es.pool-foundations-a1.key.card': {
    situation: 'Depo kapısını açma', sentence: 'La puerta del almacén está cerrada. ¿Dónde está la ___?',
    accepted: ['llave'],
    guidance: 'La llave kapıyı açan anahtardır. Cümlede la dişil tekil ismi tanıtıyor.',
  },
  'es.pool-foundations-a1.cold.card': {
    situation: 'Kafede içecek seçme', sentence: 'Hace calor. Quiero un té ___, con hielo.',
    accepted: ['frío'],
    guidance: 'Té eril tekil, bu yüzden frío kullanılır. Con hielo, içeceğin soğuk istendiğini destekler.',
    contrast: { fría: 'Fría, agua fría gibi dişil bir isimle kullanılabilir. Bu cümlede nitelediğin isim té ve eril.' },
  },
  'es.pool-foundations-a1.bus.card': {
    situation: 'Otobüsle şehir merkezine dönme', sentence: 'La línea 8 llega a la plaza. Voy al centro en ___.',
    accepted: ['autobús', 'bus'],
    guidance: 'En autobús ve en bus, ulaşım aracını söyler. Autobús sözcüğünde vurgu son hecede işaretlenir.',
  },
  'es.pool-foundations-a1.wait.card': {
    situation: 'İstasyonda arkadaşla buluşma', sentence: 'Mi amiga llega en diez minutos. Voy a ___ aquí.',
    accepted: ['esperar'],
    guidance: 'Voy a sonrası mastar gelir. Arkadaşın henüz gelmediği için esperar burada beklemek demektir.',
  },
  'es.pool-foundations-a1.bring.card': {
    situation: 'Masadayken mutfaktan su isteme', sentence: 'Estoy en la mesa. ¿Me puedes ___ un vaso de agua de la cocina?',
    accepted: ['traer'],
    guidance: 'Traer, suyu konuşanın bulunduğu yere getirmek için kullanılıyor.',
    contrast: { llevar: 'Llevar ile bir şeyi başka bir yere götürürsün. Burada su konuşanın bulunduğu masaya geliyor.' },
  },
  'es.pool-foundations-a1.close.card': {
    situation: 'Gürültülü sokakta telefon görüşmesi', sentence: 'No oigo bien por el ruido. ¿Puedes ___ la ventana?',
    accepted: ['cerrar'],
    guidance: 'Cerrar la ventana pencereyi kapatmaktır. Puedes sonrasında cerrar mastarını kullan.',
    contrast: { apagar: 'Apagar bir cihazı veya ışığı kapatır. Pencere için cerrar kullanılır.' },
  },
  'es.pool-foundations-a1.empty.card': {
    situation: 'Dolabı kontrol etme', sentence: 'Ya sacamos todos los vasos. El armario está ___.',
    accepted: ['vacío'],
    guidance: 'Armario eril tekil. Estar ile durumunu anlatırken vacío kullan.',
    contrast: { vacía: 'Vacía dişil isimle uyumludur. El armario eril olduğu için vacío gerekir.' },
  },
  'es.pool-foundations-a1.street.card': {
    situation: 'Kuryeye adres verme', sentence: 'El paquete es para el número ocho de esta ___.',
    accepted: ['calle'],
    guidance: 'Calle burada bina numarasının bulunduğu sokak. Esta, dişil tekil isimle uyumludur.',
  },
  'es.pool-foundations-a2.fridge.card': {
    situation: 'Artan yemeği saklama', sentence: 'La ensalada se come mañana. Guárdala en tu ___ para que siga fría.',
    accepted: ['nevera', 'frigorífico', 'refrigerador'],
    guidance: 'Üç sözcük de buzdolabını anlatabilir. Tu, dişil nevera ile eril alternatiflerin hepsine uyar.',
    contrast: { congelador: 'Congelador dondurucu demek. Salatanın donması değil, soğuk kalması isteniyor.' },
  },
  'es.pool-foundations-a2.crosswalk.card': {
    situation: 'Yolda güvenli geçişi tarif etme', sentence: 'La escuela está enfrente. Cruza la avenida por el ___.',
    accepted: ['paso de peatones', 'cruce peatonal'],
    guidance: 'Por el, karşıya hangi noktadan geçeceğini gösterir. İki ifade de yaya geçidini anlatır.',
  },
}

export const package5cContextualVocabularyReviews: Readonly<Record<string, ContextualReview>> = {
  ...en_a1,
  ...en_a2,
  ...en_b1,
  ...en_b2_plus,
  ...en_b2,
  ...en_c1,
  ...en_c2,
  ...es_a1,
  ...es_a2,
  ...es_b1,
  ...ru_a1,
  ...ru_a2,
  ...ru_b1,
  ...ru_b2,
  ...ru_c1,
  ...ru_c2,
}

export const contextualVocabularyReviews = { ...package5bContextualVocabularyReviews, ...package5cContextualVocabularyReviews }
