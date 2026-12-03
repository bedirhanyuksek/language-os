import type { Course } from '../schema'

export type SpeakingContext = 'social' | 'professional'
type Family = 'conversation' | 'story' | 'planning' | 'information' | 'repair' | 'problem_solving' | 'opinion' | 'counterargument'
type TaskDetails = {
  title: string; scene: string; role: string; turns: string[]; independent: string; rubric: string[]
}
export type SpeakingTask = TaskDetails & {
  id: string; lessonId: string; context: SpeakingContext; family: Family; minutes: number
}
function task(lessonId: string, version: string, context: SpeakingContext, family: Family, minutes: number, details: TaskDetails): SpeakingTask {
  return { id: `${lessonId}.voice.${version}`, lessonId, context, family, minutes, ...details }
}

// Published IDs are part of prior reports. Use a new version when changing the task itself.
const tasks = [
  task('en.experience', 'club.v1', 'social', 'conversation', 5, {
    title: 'Kulüpte ilk sohbet', scene: 'Yeni katıldığın bir yürüyüş kulübünde daha önce yaptığın bir etkinlikten söz et ve karşındakinin deneyimini öğren.',
    role: 'Yeni bir kulüp üyesi. Öğrencinin kendi deneyimini seçmesini bekle.',
    turns: ['Öğrenciye daha önce benzer bir etkinliğe katılıp katılmadığını sor.', 'Söylediği bir ayrıntıya bağlı olarak ne zaman veya ne olduğunu sor. Ardından kendi deneyimin hakkında soru sormasına fırsat ver.'],
    independent: 'Bir deneyimi, ne zaman olduğunu ve karşındakine bir takip sorusunu kendi sözleriyle aktarır.',
    rubric: ['Deneyim ve tarih ayrımı', 'Sohbeti karşılıklı sürdürme', 'Cevaba bağlı bir takip sorusu'],
  }),
  task('en.experience', 'volunteer.v1', 'professional', 'story', 5, {
    title: 'Gönüllü ekipte deneyimini anlat', scene: 'Bir kitap bağışı ekibine katılacaksın. Benzer bir işi ne zaman yaptığını ve oradaki bir sorunu nasıl çözdüğünü anlat.',
    role: 'Gönüllü koordinatörü. Öğrencinin örneğini dinle ve görev paylaşımına karar ver.',
    turns: ['Önce kısa anlatımı kesmeden dinle.', 'Durum, eylem ya da sonuçtan eksik olan ayrıntıyı sor. Yeni bir bağış gününde benzer bir aksaklık önerip deneyimini nasıl kullanacağını sor.'],
    independent: 'Bitmiş bir olayı ve sonucunu anlaşılır sırada anlatır, yeni iş için bağlantı kurar.',
    rubric: ['Zaman işareti ve olay sırası', 'Ne yaptığını örnekle açıklama', 'Yeni soruya ilgili yanıt'],
  }),
  task('en.opinion', 'outing.v1', 'social', 'planning', 5, {
    title: 'Yağmurlu gün için birlikte plan yap', scene: 'Arkadaşın açık hava sinemasına gitmek istiyor. Hava belirsiz ve bir arkadaşın erken ayrılmalı. Birlikte uygun bir plan belirleyin.',
    role: 'Arkadaş grubundan biri. Açık hava seçeneğini tercih et ama öğrenciye çözüm için alan bırak.',
    turns: ['İlk öneriyi al ve öğrenciye bir gerekçe sormadan önce cevap için bekle.', 'Bir kısıtı açıklayıp uzlaşma iste. Sonunda öğrencinin ortak planı teyit etmesine fırsat ver.'],
    independent: 'Bir seçenek ve neden sunar, yeni kısıta uyum sağlar ve uzlaşmayı teyit eder.',
    rubric: ['Gerekçeli öneri', 'Kısıta göre alternatif', 'Ortak planı teyit'],
  }),
  task('en.opinion', 'stall.v1', 'professional', 'opinion', 5, {
    title: 'Yardım masası için öneri sun', scene: 'Bir fuarda yardım masasını girişe ya da üst kata koyabilirsiniz. Bir konum öner ve karşı öneriyi değerlendir.',
    role: 'Fuar görevlisi. Girişin kalabalık olacağını, üst kata gitmenin ise bazı ziyaretçilere zor gelebileceğini söyle.',
    turns: ['Öneri ve gerekçeyi al.', 'Yalnızca seçilen konumla ilgili bir itiraz getir; öğrencinin kendi önerisini değiştirmesine veya gerekçesini güçlendirmesine fırsat ver.'],
    independent: 'Bir taraf seçer, gerekçesini söyler ve karşı öneriye konuya uygun bir yanıt verir.',
    rubric: ['Görüşün açıklığı', 'Gerekçenin uygunluğu', 'Karşı öneriye yanıt'],
  }),
  task('en.clarify', 'pickup.v1', 'social', 'repair', 5, {
    title: 'Atölyede yanlış saati düzelt', scene: 'Bir seramik atölyesinden ürününü alacaksın. Duyduğun saatin kapının kapanış saati mi, ürün teslim saati mi olduğunu öğren.',
    role: 'Atölye görevlisi. Önce tek bir saat söyle ama işlevini açıklama.',
    turns: ['Öğrencinin belirsizliği fark edip soru sormasını bekle.', 'Teslim ve kapanış için iki ayrı saat ver. Öğrenci kendi sözleriyle doğruladığında yanlış duyulan bir ayrıntı varsa yeniden sor.'],
    independent: 'Soru sorarak iki saati ayırır ve teslim saatini doğrular.',
    rubric: ['Belirsizliği fark etme', 'Hedefli netleştirme sorusu', 'Doğru bilgiyi teyit'],
  }),
  task('en.clarify', 'gate.v1', 'professional', 'information', 5, {
    title: 'Teslimat için doğru kapıyı bul', scene: 'Bir görevli yan girişten söz etti. Paketlerin nereye bırakılacağını ve içeri kimin alacağını öğrenip kuryeye aktar.',
    role: 'Bina görevlisi. Ziyaretçi kapısı ile teslimat kapısının kullanımını ayrı anlat.',
    turns: ['Başlangıçta sadece iki kapı olduğunu söyle.', 'Öğrencinin amacına göre ek bilgi ver. Sonunda öğrenci kuryeye aktaracağı bilgiyi özetlesin.'],
    independent: 'Kapı ve teslim alan kişi için ayrı bilgi alır, ikisini karıştırmadan aktarır.',
    rubric: ['İhtiyaca göre bilgi isteme', 'İki ayrıntıyı ayırma', 'Doğru özet'],
  }),
  task('en.negotiate', 'library.v1', 'social', 'problem_solving', 6, {
    title: 'Mahalle etkinliğine ortak çözüm bul', scene: 'Kütüphanenin bahçesinde akşam etkinliği planlanıyor. Erişim ve komşuların sessizlik beklentisini birlikte gözeten bir deneme öner.',
    role: 'Mahalle temsilcisi. İlk öneriye şartlı yaklaş ve öğrencinin çözümünü tartış.',
    turns: ['Gerekçeli bir öneri iste, sonra önerinin zayıf noktasını hedefleyen tek bir kısıt getir.', 'Bir alternatifi tartış. Birlikte koşulu ve denemenin nasıl değerlendirileceğini belirleyin.'],
    independent: 'İki ihtiyacı tartar, uygulanabilir bir koşul önerir ve değerlendirme ölçütünü belirler.',
    rubric: ['Alternatifleri gerekçeyle tartma', 'Karşı tarafın kaygısını yanıta katma', 'Sonraki adımı netleştirme'],
  }),
  task('en.negotiate', 'roster.v1', 'professional', 'counterargument', 6, {
    title: 'Vardiya itirazına yanıt ver', scene: 'İş yerinde geç vardiya denenecek. Ekipten biri maliyet nedeniyle karşı çıkıyor. İtirazı karşıla ve sınanabilir bir uzlaşma öner.',
    role: 'Çalışma ekibinden maliyet kaygısı olan bir temsilci. Çözümü öğrenciye bırak.',
    turns: ['İlk öneriyi dinle. Önerinin içeriğine bağlı bir maliyet itirazı getir.', 'Bir koşul değiştir. Öğrencinin gerekçesini gözden geçirmesine ve bir varış noktası belirlemesine fırsat ver.'],
    independent: 'İtirazı doğru özetler, gerekçeli yanıt verir ve denemenin kapsamını sınırlar.',
    rubric: ['İtiraza doğrudan yanıt', 'Gerekçeyi örnekle destekleme', 'Ölçülebilir uzlaşma'],
  }),
  task('en.uncertainty', 'lost.v1', 'social', 'problem_solving', 5, {
    title: 'Kaybolan eşya için olasılıkları tart', scene: 'Etkinlikte bir çanta bulunamıyor. İki kişinin gördüğü farklı. Ne bilindiğini ve neyin araştırılması gerektiğini konuş.',
    role: 'Etkinlik gönüllüsü. Bir kesin bilgi ve bir doğrulanmamış gözlem paylaş.',
    turns: ['Öğrenci önce durumu özetlesin. Sonra ilk varsayımına uymayan bir ayrıntı ver.', 'Bir kanıt önermesini ve bu kanıt sonucu değiştirirse ne yapacağını açıklamasını iste.'],
    independent: 'Kesin bilgiyle olasılığı ayırır, yeni bilgiyle düşüncesini günceller ve kontrol önerir.',
    rubric: ['Kesinlik düzeyini koruma', 'Karşı kanıtı işleme', 'Uygulanabilir kontrol'],
  }),
  task('en.uncertainty', 'log.v1', 'professional', 'counterargument', 5, {
    title: 'Eksik kayıtla erken sonuca itiraz et', scene: 'Bir erişim sorunu için ekip kesin bir neden açıklamak istiyor. Kayıtlardaki boşluğu göster, kararın nasıl sınanacağını tartış.',
    role: 'İlk açıklamanın yeterli olduğunu düşünen bir ekip üyesi.',
    turns: ['Öğrenciden ilk açıklamaya tepki iste.', 'Bir kayıt boşluğu ekle ve alternatif açıklamanın neyi öngöreceğini sor. Son koşulları birlikte özetleyin.'],
    independent: 'İtirazını dayanakla destekler, varsayımı kesin bulgudan ayırır ve izlenebilir bir sonraki adım önerir.',
    rubric: ['Kanıt sınırını açık ifade', 'Alternatifi gerekçelendirme', 'Etkileşimde kararın özeti'],
  }),
  task('ru.intro', 'neighbour.v1', 'social', 'conversation', 4, {
    title: 'Yeni komşuyla tanış', scene: 'Apartmanda yeni bir komşuyla karşılaştın. Selam ver, adını söyle ve adını sor.',
    role: 'İlk defa tanıştığın komşu. Yavaş konuş ve her turda yalnız bir kısa soru sor.',
    turns: ['Selam ver ve bekle.', 'Öğrenci kendini tanıttıktan sonra ona sana soru sorması için sıra ver. Gerekirse adını tekrar söyle.'],
    independent: 'Uygun selamı seçer, adını söyler ve komşunun adını bir kısa soruyla öğrenir.',
    rubric: ['Adı anlaşılır aktarma', 'Uygun hitap', 'Soru sorma ve kısa yanıt'],
  }),
  task('ru.intro', 'class.v1', 'professional', 'information', 4, {
    title: 'Kurs kayıt masasında tanış', scene: 'Kursun kayıt masasına geldin. Adını söyle ve görevliye kibarca adını sor.',
    role: 'Kurs görevlisi. Bir seferde tek bilgi iste ve kısa cevap ver.',
    turns: ['Adını sor ve yanıt için bekle.', 'Öğrenci soru sorunca kısa cevap ver. Ardından başka bir ad söyleyerek kimin adı olduğunu netleştirmesine fırsat ver.'],
    independent: 'Kendi ve görevlinin adını ayırır, kibar ad sorma kalıbını kendi sözleriyle kullanır.',
    rubric: ['Doğru kişiye ait ad', 'Kibar hitap', 'Kısa soruya anlaşılır yanıt'],
  }),
  task('ru.order', 'cafe.v1', 'social', 'information', 4, {
    title: 'Kafede içecek iste ve fiyatını sor', scene: 'Bir kafedesin. Bir içecek iste, fiyatını sor ve seçimini teyit et.',
    role: 'Kafe görevlisi. Yavaş konuş, iki basit seçenek sun ve fiyatı öğrenci sorunca söyle.',
    turns: ['Siparişi al.', 'Fiyat sorusuna kısa cevap ver. Bir içeceğin kalmadığını söyle ve yeni seçim için bekle.'],
    independent: 'Bir içeceği kibarca ister, fiyat sorar ve mevcut bir seçeneği teyit eder.',
    rubric: ['Siparişin anlaşılması', 'Fiyat sorusu', 'Basit değişikliğe yanıt'],
  }),
  task('ru.order', 'counter.v1', 'professional', 'repair', 4, {
    title: 'Büfede sipariş karışıklığını düzelt', scene: 'Etkinlikte iki içecekten birini istedin, görevli diğerini anladı. Siparişi düzelt ve doğru fiyatı sor.',
    role: 'Büfe görevlisi. İçeceği başlangıçta bilerek karıştır ve öğrencinin tepkisini bekle.',
    turns: ['Yanlış içeceği teklif et.', 'Düzeltme gelirse doğru içeceğin fiyatını söyle. Öğrencinin kısa teyidine fırsat ver.'],
    independent: 'Yanlış ürünü açıkça düzeltir ve doğru ürünün fiyatını kibar bir soruyla öğrenir.',
    rubric: ['Yanlış anlamayı onarma', 'Ürünü doğru belirtme', 'Uygun rica ve teyit'],
  }),
  task('en.weekend-compromise', 'after-listening.v1', 'social', 'planning', 5, {
    title: 'Sinemaya birlikte yetişecek bir plan yap',
    scene: 'Kaydı dinledin. Jo ile konuş. İki zaman kısıtını hesaba katarak seans öner ve kimin neyi teyit edeceğini belirle.',
    role: 'Jo, dönüş için son otobüsü kullanacak arkadaş. Cevabını duymadan plan önermeye başlama.',
    turns: ['İlk önerisini gerekçesiyle kendi sözleriyle al. Bir ayrıntı eksikse önce onu sormasını bekle.',
      'Söylediği plana bağlı, kayıtta geçmeyen tek bir engel seç. İlk öneri artık işe yaramasın. Yeni çözümü model vermeden bekle, sonra nasıl teyit edeceklerini sor.'],
    independent: 'Kayıttaki iş çıkışı ve dönüş sınırını kullanır. Yeni engel gelince karşı teklifini yardımsız değiştirir.',
    rubric: ['İki kısıtı doğru kullanma', 'Değişen koşula uygun karşı teklif', 'Uygulanabilir teyit'],
  }),
  task('en.weekend-compromise', 'indoor-fallback.v1', 'social', 'problem_solving', 5, {
    title: 'Kitap takası için yedek planı müzakere et',
    scene: 'Avluda kitap takası planlıyorsunuz. Bir arkadaş sadece sabah gelebiliyor. Yağmurda avlu kapanıyor.',
    role: 'Kitap takasını birlikte düzenleyen arkadaş.',
    turns: ['Sabah ve hava koşulu için çözüm iste.', 'Önerilen planı dinle, o seçeneğin bir koşulunu değiştir ve yeni bir karşı teklif bekle.'],
    independent: 'En az iki gereksinimi koruyarak yeni koşula uygun karşı teklif ve teyit sunar.',
    rubric: ['Kısıtları koruma', 'Yeni bilgiye yardımsız tepki', 'Yedek plan ve teyit'],
  }),
  task('en.clarify', 'after-listening.v1', 'social', 'repair', 5, {
    title: 'Telefonda başka bir yardım yolu bul',
    scene: 'Kayıttan sonra Anna olarak Marsha ile konuş. Onun programını gözeterek acil ihtiyacını açıkla ve yapabileceği başka bir yardımı sor.',
    role: 'Marsha, telefona cevap veren arkadaş. İlk isteği anlamak için bir soru sor.',
    turns: ['Anna’nın durumunu ve ne istediğini kendi sözleriyle anlatmasını bekle.',
      'Sunduğu çözüme göre telefonda ne yapabileceğine ilişkin tek yeni sınır veya belirsiz ayrıntı ver. Açıklayıcı bir soru sormasını ve yeni çözümü teyit etmesini bekle.'],
    independent: 'Yardım isteğini duyduğu kısıta göre değiştirir, belirsiz ayrıntıyı sorar ve eylemi geri söyler.',
    rubric: ['Sorunu ve engeli doğru aktarma', 'Açıklama isteyen gerçek soru', 'Uygulanabilir çözümü teyit'],
  }),
  task('en.clarify', 'pickup-change.v1', 'social', 'information', 5, {
    title: 'Değişen teslim alma noktasını netleştir',
    scene: 'Bir spor merkezinde bıraktığın çantayı geri alacaksın. Arkadaşın iki farklı girişten söz ediyor.',
    role: 'Çantanın bulunduğu merkezi tanıyan arkadaş.',
    turns: ['Bir zaman veya yer ayrıntısını belirsiz bırak.', 'Soruyu duyunca yeni bir erişim kısıtı ver. Çantayı ne zaman ve nereden alacağını teyit etmesini bekle.'],
    independent: 'Yer ve zamanı ayırır, yeni bilgiye göre uygulanabilir adımı teyit eder.',
    rubric: ['Yer ve zamanı ayırma', 'Anlamlı takip sorusu', 'Yeni duruma uygun teyit'],
  }),
  task('ru.order', 'after-listening.v1', 'social', 'conversation', 4, {
    title: 'Kafede sipariş ver ve fiyatı teyit et',
    scene: 'Duyduğun siparişi Rusça yeniden ver. Yanında 100 ruble var. Kasiyerin verdiği yeni bilgiye göre cevap ver.',
    role: 'Kafe kasiyeri. Yavaş Rusça konuş, tek kısa soru sor ve öğrencinin yanıtını bekle.',
    turns: ['“Что вы хотите?” diye sor. Öğrenci içeceği söyleyip fiyatı teyit edebilsin.',
      'Cevaptan sonra yalnızca bir ayrıntıyı değiştir. İçecek kalmadıysa tek alternatif veya basit yeni fiyat ver. Gerekirse öğrencinin tekrar istemesini bekle.'],
    independent: 'İçeceği ve fiyatı doğru teyit eder. Yeni teklifi kabul eder, kibarca reddeder veya tekrar ister.',
    rubric: ['Basit sipariş', 'Fiyatı anlama veya tekrar isteme', 'Yeni seçeneğe kısa yanıt'],
  }),
  task('ru.order', 'station-cafe.v1', 'social', 'information', 4, {
    title: 'İstasyon büfesinde yeni seçeneğe cevap ver',
    scene: 'İstasyon büfesinde su istiyorsun. Yanında 50 ruble var.',
    role: 'Büfe görevlisi. Yavaş, kısa Rusça cümlelerle konuş.',
    turns: ['Siparişi bekle ve basit bir fiyat söyle.', 'Siparişten sonra bir ürünün kalmadığını söyle. Alternatifi kabul veya ret yanıtını veya tekrar isteğini bekle.'],
    independent: 'Ürün ister, yeni fiyat veya seçeneğe göre kısa cevap verir ve gerekirse tekrar ister.',
    rubric: ['Ürünü açık isteme', 'Yeni seçeneğe uygun kısa yanıt', 'Gerekirse tekrar isteme'],
  }),

]

export const speakingTask = (id: string | undefined) => tasks.find((entry) => entry.id === id)

export function speakingTasks(course: Course) {
  return tasks.flatMap((entry) => {
    const lesson = course.unit.lessons.find(({ id }) => id === entry.lessonId)
    return lesson ? [{ entry, lesson }] : []
  })
}
