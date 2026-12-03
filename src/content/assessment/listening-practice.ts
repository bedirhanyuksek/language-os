import type { ListeningActivity } from '../pedagogy-schema'
import { episodeForLesson } from './spoken-episodes'
import type { Course, Exercise } from '../schema'

type Focus = 'main' | 'detail' | 'inference'
type Item = { focus: Focus; prompt: string; accepted: string[]; choices?: string[]; feedback: string; cue: string }
const choice = (focus: Focus, prompt: string, accepted: string, distractors: string[], feedback: string, cue: string): Item =>
  ({ focus, prompt, accepted: [accepted], choices: [...distractors.slice(0, 1), accepted, ...distractors.slice(1)], feedback, cue })
const note = (focus: Focus, prompt: string, accepted: string[], feedback: string, cue: string): Item =>
  ({ focus, prompt, accepted, feedback, cue })

type PracticeRecording = {
  audio: Extract<ListeningActivity['audio'], { kind: 'recording' }>
  transcript: string
  credit: string
  speakers: readonly string[]
  permission?: string
  excerptSeconds: readonly [number, number]
  replayFrom: readonly [number, number]
  sha256: string
}

const voaPermission = 'https://learningenglish.voanews.com/p/6861.html'
const lessons: Record<string, { scene: string; items: [Item, Item]; recording?: PracticeRecording }> = {
  'en.experience': {
    scene: 'İki gazetecinin konuşmasını dinle. Konuşulan deneyimi ve ne zaman yaşandığını haber notuna aktar.',
    recording: {
      audio: { kind: 'recording', src: '/audio/en.listen-practice.voa-snow.mp3', locale: 'en-US', license: 'Public domain (VOA)',
        source: 'https://learningenglish.voanews.com/a/lets-learn-english-level-2-lesson-11-the-big-snow/4102755.html' },
      transcript: 'Kelly: Have you ever reported on a big weather event?\nAnna: I have. I’ve reported on a blizzard.\nKelly: Do you mean the one last weekend?\nAnna: Yes.',
      credit: 'VOA Learning English · The Big Snow', speakers: ['Kelly', 'Anna'], permission: voaPermission,
      excerptSeconds: [16.43, 28.43], replayFrom: [0, 8.35], sha256: '00fd0c022a4bf23fc1fecd8ca576dacd468263bbd494f59faebe4d2b6c69652a',
    },
    items: [
      choice('main', 'Gazeteciler neyi netleştiriyor?', 'Anna’nın geçmişte haberini yaptığı bir hava olayını.',
        ['Anna’nın önümüzdeki günlerde yapacağı hava tahminini.', 'Bir kış tatili planını.'],
        'Kelly geçmişteki habercilik deneyimini soruyor. Anna bir kar fırtınasını haber yaptığını söylüyor.',
        'İlk soruda deneyim soran “have you ever” kalıbına dikkat et.'),
      note('detail', 'Notuna olayın zamanını iki İngilizce sözcükle yaz.',
        ['last weekend'], 'Kelly’nin söylediği “last weekend” ifadesini Anna onaylıyor.',
        'Son soruda “the one” sözünden hemen sonra gelen zaman ifadesini dinle.'),
    ],
  },
  'en.story': {
    scene: 'Bir iş görüşmesinden çıkan kişinin arkadaşına ne anlattığını dinle. Önce gerilimi, sonra sonucu fark et.',
    recording: {
      audio: { kind: 'recording', src: '/audio/en.listen-practice.voa-interview.mp3', locale: 'en-US', license: 'Public domain (VOA)',
        source: 'https://learningenglish.voanews.com/a/lets-learn-english-level-2-lesson-2/3960471.html' },
      transcript: 'Pete: Well, she said I was grumpy and not good with people.\nAnna: And …?\nPete: And, I got the job!',
      credit: 'VOA Learning English · The Interview', speakers: ['Pete', 'Anna'], permission: voaPermission,
      excerptSeconds: [223.9, 234.25], replayFrom: [7.8, 0], sha256: '784c3ae479e11525941f4881fcc2c0492e8b6d4327b0e0b20ca774adfb3faec4',
    },
    items: [
      choice('main', 'Pete hangi sonucu bildiriyor?', 'İşe alındığını.',
        ['Başvurusunun reddedildiğini.', 'Başka biriyle görüşmesi gerektiğini.'],
        'Pete en sonda işi aldığını söylüyor. Önceki eleştiri sonucu öngörmeyi zorlaştırıyor.',
        'İlk cümle görüşmecinin yorumunu, son cümle sonucu bildiriyor.'),
      choice('inference', 'Sonuç neden şaşırtıcı olabilir?', 'Görüşmeci Pete’in insanlarla iletişimini eleştirmiş.',
        ['Pete görüşmeye hiç gidememiş.', 'Pete daha önce işi reddetmiş.'],
        'Grumpy ve not good with people olumsuz değerlendirmeler. Dinleyici bunlardan ret bekleyebilir.',
        'Pete’in “she said” ile aktardığı sözleri kendi sonucundan ayır.'),
    ],
  },
  'en.news': {
    scene: 'Mahalle radyosunu dinliyorsun. Bir yürüyüşçüye duyurunun gerektirdiği değişikliği aktaracaksın.',
    items: [
      choice('main', 'Yürüyüşçü hangi değişikliği yapmalı?', 'Geçici olarak başka bir geçitten yürümeli.',
        ['Başka bir otobüse binmeli.', 'Köprü açılana kadar evde beklemeli.'],
        'Mill Road yaya köprüsü kapalı. Belediye spor girişine yönlendiriyor. Otobüs güzergâhı aynı.', 'Kapanan yer ile değişmediği söylenen ulaşım hizmetini ayır.'),
      note('detail', 'Bir arkadaşının haritasına geçidin adını iki İngilizce sözcükle yaz.',
        ['sports gate', 'the sports gate'], '“Use the sports gate” geçici geçidi isimlendiriyor.', 'Belediyeye atfedilen cümlede use fiilinden sonraki yer adını dinle.'),
    ],
  },
  'en.emotion': {
    scene: 'Bir arkadaş grubunda buluşma yerinin değişmesi üzerine yapılan konuşmayı dinle.',
    items: [
      choice('main', 'Konuşmanın sonunda hangi iletişim sorunu ele alınıyor?', 'Bazı kişiler yer değişikliğinden haberdar olmamış.',
        ['Grup bir buluşma saati seçememiş.', 'İki kişi ilk defa tanışıyor.'],
        'Rosa buluşmanın hâlâ dışarıda olduğunu sanıyor. Malik yeni mesajın iki sohbete de gittiğini düşünmüş.', 'Rosa’nın beklentisi ile karşılaştığı durumu karşılaştır.'),
      note('detail', 'Rosa’nın önerdiği iletişim kanalını İngilizce tek kısa ifadeyle not et.',
        ['text', 'a text', 'text message', 'a text message', 'SMS', 'a text next time'],
        '“Would you mind sending me a text next time?” bir sonraki değişiklik için kısa mesaj istemektir.',
        'Rosa’nın “next time” dediği bölümdeki iletişim aracına odaklan.'),
    ],
  },
  'en.clarify': {
    scene: 'Bir teslimat konuşmasını dinleyip paketi gönderecek kişiye son saati bildireceksin.',
    items: [
      choice('main', 'İkinci konuşmacı neyi düzeltiyor?', 'Kurye saati ile paketin teslim edilmesi gereken saatin karıştırılmasını.',
        ['Kuryenin geleceği adresi.', 'Etiketin kimin adına hazırlandığını.'],
        'Kurye saat ikide geliyor. Paketi etiketleyebilmek için daha erken teslim almak gerekiyor.',
        'İkinci konuşmacının ilk reddinden sonra iki farklı zaman duyacaksın.'),
      note('detail', 'Paketi gönderecek kişiye iletmek için son saati yaz. Örnek biçim: 3:15.',
        ['1:30', '13:30', 'one thirty', 'half past one', 'by one thirty', 'by 1:30', '1:30 pm'],
        '“We need your parcel by one thirty” paket için son saati verir. İki, kuryenin varış saatidir.',
        '“We need” ile başlayan cümledeki saate odaklan.'),
    ],
  },
  'en.report': {
    scene: 'Kargoyla ilgili kısa bir iş görüşmesi dinle. Ekip, takip kaydına bakarak ne bildiğini netleştiriyor.',
    items: [
      choice('main', 'Ekip bir sonraki adım olarak ne yapacak?', 'Kargonun alınıp alınmadığını taşıyıcıya soracak.',
        ['Tedarikçiye yeni bir etiket basmasını söyleyecek.', 'Paketin teslim edildiğini müşteriye bildirecek.'],
        'Konuşmacı gerçekten teslim alınıp alınmadığını taşıyıcıya soracağını söylüyor.', 'Son cümlede kime soru sorulacağını dinle.'),
      choice('inference', 'Hangi iddia şu an bağımsız olarak doğrulanmış?', 'Bir kargo etiketi basılmış.',
        ['Taşıyıcı paketi pazartesi teslim almış.', 'Paket alıcıya teslim edilmiş.'],
        'Takip sayfası yalnızca etiketin basıldığını doğruluyor. Etiket, paketin taşındığını kanıtlamaz.',
        '“Only confirms” ifadesinden sonrasını, Sam’in aktardığı iddiadan ayır.'),
    ],
  },
  'en.uncertainty': {
    scene: 'Bir ziyaretçinin giriş kaydı kontrol ediliyor. Konuşmacı ihtimalleri ve doğrulanacak bilgileri ayırıyor.',
    items: [
      choice('main', 'Konuşmacının önerdiği yaklaşım nedir?', 'Karar vermeden önce iki kaydı karşılaştırmak.',
        ['Ziyaretçinin iddiasını kabul etmek.', 'Ziyaretçiyi hemen tutarsızlıkla suçlamak.'],
        '“Let us compare” önerisi erken açılan masanın defteriyle bakım kayıtlarını karşılaştırmaktır.', 'Konuşmacının son cümlede hangi eylemi önerdiğini dinle.'),
      choice('inference', 'Hangi açıklama hâlâ mümkün?', 'Ziyaretçi erken açılan yan masadan giriş yapmış olabilir.',
        ['Ana masanın tarayıcısı o sırada çalışıyordu.', 'Bakım kaydı ziyaretçinin hiç gelmediğini doğruluyor.'],
        '“May have been” yan masayı olasılık olarak açık bırakır. Ana masanın tarayıcısı bağlantısızdı.', '“May have been” ile “cannot have” aynı kesinlikte değil.'),
    ],
  },
  'en.negotiate': {
    scene: 'Bir mahalle toplantısındaki geç saat önerisini dinle. Toplantı özetinde uzlaşmanın kapsamını koruyacaksın.',
    items: [
      choice('main', 'Hangi karar üzerinde uzlaşılıyor?', 'İki cuma akşamı deneme yapıp sonuçlarını incelemek.',
        ['Her cuma kalıcı olarak geç kapanmak.', 'Öneriyi tamamen rafa kaldırmak.'],
        'Başkan iki haftalık deneme diyor ve üçüncü cumayı daha sonra değerlendirmeye bırakıyor.', 'Başkanın son sözlerinde trial ve permanent ayrımına dikkat et.'),
      choice('inference', 'Erişim temsilcisinin onayı hangi koşula bağlı?', 'Sokak kapısında görevli bulunması ve asansörün çalışması.',
        ['Avlu kapısının tüm gece açık olması.', 'Gürültü şikâyetlerinin sıfır olması.'],
        'Temsilcinin “only if” ile belirttiği iki koşul görevli ve çalışan asansör. Gürültü ayrıca izlenecek.', '“Only if” ardından iki ayrı koşul geliyor.'),
    ],
  },
  'en.rebuttal': {
    scene: 'Bir çalışma grubu akşam hizmeti denemesini tartışıyor. Karar taslağına öneriyi ve ön koşulunu aktar.',
    items: [
      choice('main', 'Konuşmacı hangi kararı öneriyor?', 'Şimdilik yalnızca cumartesi hizmetini sürdürmek.',
        ['Akşam hizmetini bütün günlere yaymak.', 'Personel yükü nedeniyle hizmeti hemen durdurmak.'],
        'Konuşmacı yeni kişilere ulaşılmasını olumlu buluyor, ama şu an yalnızca cumartesiyi öneriyor.', '“I would keep” ifadesinden sonra hangi günün kaldığını dinle.'),
      choice('inference', 'Genişleme kararından önce hangi belirsizlik çözülmeli?', 'Yeni ziyaretçilerin yeniden gelip gelmeyeceği.',
        ['Personelin akşam hizmetinin adını bilip bilmediği.', 'Cumartesi gününün çalışmaya dahil olup olmadığı.'],
        'Ek ziyaretçilerin tekrar gelmesi hizmetin kalıcı ihtiyaca yanıt verip vermediğini anlamaya yardım eder. Bu bilgi henüz yok.',
        '“Before we extend it again” sonrasındaki bilgi ihtiyacını ayırt et.'),
    ],
  },
  'en.evidence': {
    scene: 'Bekleme süresiyle ilgili bir inceleme önerisini dinle. Komiteye hem ölçümün sınırını hem önerilen adımı aktar.',
    items: [
      choice('main', 'Konuşmacı mevcut deneme hakkında ne öneriyor?', 'Aynı şubelerde sürdürmek ve ek ölçüm yapmadan genişletmemek.',
        ['Yeni şubeler açıp mevcut denemeyi hemen genişletmek.', 'Ölçüm eksikleri nedeniyle bütün şubelerde son vermek.'],
        'Konuşmacı şimdilik mevcut şubeleri korur. Yeni karar için girişten çıkışa ölçüm ve geç saat örneği ister.',
        '“Keep the trial running” ile “not expand it yet” birlikte hangi kararı veriyor?'),
      choice('inference', 'Panodaki süre neden gerçek beklemeyi olduğundan kısa gösterebilir?', 'Süre kaydı girişte bekleyen kişi masaya ulaşana kadar başlamıyor.',
        ['Panoda yalnızca geç saatlerde gelenlerin kaydı var.', 'Görüşülenler bekleme saati yerine açılış saatini söylüyor.'],
        'Masa süreyi geç başlatıyor. Bu yüzden kayıt başlamadan önce girişte geçen süre panoda görünmeyebilir.',
        'Pano hangi anda saymaya başlıyor? Öğle görüşmelerindeki örneklem sorunu bundan ayrı.'),
    ],
  },
  'ru.intro': {
    scene: 'İlk kez tanışan iki kişiyi dinle. Kimin adını söylediğini takip et.',
    items: [
      choice('main', 'Konuşan kişiler ne yapıyor?', 'Tanışıp adlarını söylüyorlar.',
        ['Bir içecek sipariş ediyorlar.', 'Bir telefon numarası söylüyorlar.'],
        'Как вас зовут? ile ad soruluyor. Меня зовут ile kişi kendi adını söylüyor.', 'Ad sorulan kısa bölüme kulak ver.'),
      note('detail', 'İlk kişinin adını Kiril harfleriyle not et.', ['Анна'],
        'İlk kişi “Меня зовут Анна” diyor. Maksim son sırada kendini tanıtıyor.', 'İlk “Меня зовут” ifadesinden sonraki adı dinle.'),
    ],
  },
  'ru.order': {
    scene: 'Bir kafede kısa bir siparişi dinle. Siparişi ve fiyatı kasaya ileteceksin.',
    items: [
      choice('main', 'Müşteri ne sipariş ediyor?', 'Çay.', ['Kahve.', 'Su.'],
        '“Мне чай, пожалуйста” sözleriyle çay istiyor.', 'Lütfen anlamındaki пожалуйста öncesindeki içeceği dinle.'),
      note('detail', 'Kasaya fiyatı yalnızca rakamla yaz.', ['80'],
        'Восемьдесят рублей, 80 ruble demektir.', 'Сколько стоит? sorusundan hemen sonraki sayıyı dinle.'),
    ],
  },
  'ru.home': {
    scene: 'Birisi odadaki eşyaların yerini söylüyor. Arkadaşına doğru yeri göstereceksin.',
    items: [
      choice('main', 'Bu mesajın amacı ne?', 'Eşyaların yerini söylemek.', ['Eşyaların fiyatını söylemek.', 'Yapılacak işleri sıralamak.'],
        'Her cümle bir eşya ile bulunduğu yeri eşliyor.', 'İlk iki cümlede duyduğun adların eşya mı kişi mi olduğunu düşün.'),
      choice('detail', 'Çantayı nerede aramalısın?', 'Sandalyede.', ['Dolapta.', 'Rafta.'],
        'Сумка на стуле çantayı sandalyeye yerleştiriyor. Dolap ceketin, raf kitabın yeri.', 'Сумка dendiği anda sonraki yer ifadesini dinle.'),
    ],
  },
  'ru.short-message': {
    scene: 'İki arkadaş buluşma ayarlıyor. Yeni planı takvimine alacaksın.',
    items: [
      choice('main', 'İlk teklif neden değişiyor?', 'Lena önerilen saatte gelemiyor.', ['Parkın girişi kapalı.', 'İki arkadaş farklı parklardan söz ediyor.'],
        'В шесть не могу, saat altıda gelemem demektir. Sonraki cümlede alternatif saat öneriliyor.', 'İlk saat söylendikten sonra itirazı dinle.'),
      note('detail', 'Akşam için kabul edilen saatin sayısını yaz. Örnek biçim: 9.', ['7', '19:00'],
        'Можно в семь? ile yedi öneriliyor ve “Да, в семь” ile kabul ediliyor.', 'Son konuşmacının onayından sonraki sayıyı dinle.'),
    ],
  },
}

type EpisodeMaterial = { scene: string; items: [Item, Item]; decision: Item; recording: PracticeRecording }

const integrated: Record<string, EpisodeMaterial> = {
  'en.weekend-compromise': {
    scene: 'Sal ve Jo sinemaya gitmeyi planlıyor. İkisinin de katılabilmesi için saat ve ulaşım kısıtlarını dinle.',
    recording: {
      audio: { kind: 'recording', src: '/audio/en.weekend-compromise.dialogue.v1.mp3', locale: 'en-US', license: 'MIT',
        synthetic: true, source: 'https://github.com/espeak-ng/espeak-ng' },
      transcript: "Sal: I can leave work at seven, but I can't make the outdoor film at half past six.\nJo: My last bus leaves at ten, but the film by the park finishes at ten fifteen.\nSal: There's a screening at eight, near the train station. It finishes at nine forty-five.\nJo: That could work. It's a five-minute walk to the bus stop. Let's see if there are any seats.",
      credit: 'Language OS · İki eSpeak NG sesi', speakers: ['Sal', 'Jo'], excerptSeconds: [0, 24.895],
      replayFrom: [0, 5.94], sha256: 'c57aeb08d9893b7efa85b41e8f913013a50f3541bf8df51a70972191f713037a',
    },
    items: [
      choice('main', 'İki arkadaş neyi çözmeye çalışıyor?', 'İş çıkışına ve son otobüse uyan bir film seansı bulmayı.',
        ['Açık hava sinemasına nasıl gidileceğini.', 'Daha ucuz bilet için hangi günün uygun olduğunu.'],
        'Erken seans Sal’in işine, parkın geç seansı Jo’nun son otobüsüne takılıyor.',
        'Her konuşmacının “but” sonrasında verdiği engeli dinle.'),
      note('detail', 'Park yakınındaki film son otobüsten kaç dakika sonra bitiyor? Yalnızca rakamı yaz.', ['15'],
        'Son otobüs 22.00’de. Film 22.15’te bittiği için fark 15 dakika.',
        'Jo’nun söylediği iki saati ayrı not al: otobüsün kalkışı ve filmin bitişi.'),
    ],
    decision: choice('inference', 'Gruba hangi öneriyi gönderirsin?', 'Gara yakın sekiz seansında yer olup olmadığını sorarım.',
      ['Parkın geç seansını herkes adına hemen alırım.', 'Açık hava seansına zamanında yetişeceklerini söylerim.'],
      'Gara yakın film 21.45’te bitiyor ve durak beş dakika uzakta. Önce boş yer teyidi, sonra rezervasyon.',
      'Plan hem iş çıkışına hem dönüşe uymalı. Yer durumu henüz doğrulanmadı.'),
  },
  'en.clarify': {
    scene: 'Anna’nın telefonda yardım istediği kısa konuşmayı dinle. Sorununu ve arkadaşının kısıtını ayır.',
    recording: {
      audio: { kind: 'recording', src: '/audio/en.clarify.voa-plan-b.v1.mp3', locale: 'en-US', license: 'Public domain (VOA)',
        source: 'https://learningenglish.voanews.com/a/3681422.html' },
      transcript: "Anna: Hi, Marsha!\nMarsha: Hi, Anna. What's up?\nAnna: I'm stuck downtown without any money. Would you be able to come downtown, please?\nMarsha: Anna, I can't. I'm too busy. I have to give a big presentation in one hour. Sorry!",
      credit: 'VOA Learning English · Time for Plan B', speakers: ['Anna', 'Marsha'], permission: voaPermission,
      excerptSeconds: [60.7, 80.65], replayFrom: [3.5, 11.32],
      sha256: '7b2e95d5ed4960176001c304db4ce15fd5e1cfb8a04358a4982c966248352f97',
    },
    items: [
      choice('main', 'Anna neden Marsha’yı arıyor?', 'Şehir merkezinde parasız kaldı ve yardım istiyor.',
        ['Marsha’yı bir sunuma davet etmek istiyor.', 'Marsha’dan bir dersin saatini değiştirmesini istiyor.'],
        'Anna “stuck downtown without any money” diyerek durumunu açıklıyor ve gelmesini istiyor.',
        'Selamlaşmadan sonra Anna’nın konumunu ve sorununu dinle.'),
      note('detail', 'Marsha’nın sunumuna kaç saat var? Yalnızca rakamı yaz.', ['1'],
        '“In one hour” sunuma bir saat kaldığını bildiriyor.', 'Marsha’nın “presentation” kelimesinden sonra söylediği süreyi dinle.'),
    ],
    decision: choice('inference', 'Anna için hangi sonraki adım en uygun?', 'Hemen gelmesini istemek yerine telefondan sağlayabileceği yardımı sorar.',
      ['Marsha’nın zaten yolda olduğunu varsayar.', 'Marsha’dan sunumunu iptal etmesini ister.'],
      'Marsha gelemiyor. Yol tarifi, bilet uygulaması veya başka bir kişiye ulaşma gibi uzaktan yardım seçenekleri sorulabilir.',
      'Anna’nın ihtiyacını koru, fakat Marsha’nın hemen gelemeyeceğini hesaba kat.'),
  },
  'ru.order': {
    scene: 'Kafedeki kısa siparişi dinle. İçeceği ve kasada duyduğun fiyatı hatırla.',
    recording: {
      audio: { kind: 'recording', src: '/audio/ru.order.mp3', locale: 'ru-RU', license: 'MIT',
        source: 'https://github.com/espeak-ng/espeak-ng', synthetic: true },
      transcript: 'Здравствуйте! Мне чай, пожалуйста. Сколько стоит чай? Восемьдесят рублей.',
      credit: 'Language OS · eSpeak NG', speakers: ['Müşteri', 'Kasiyer'], excerptSeconds: [0, 6.583], replayFrom: [0, 4.55],
      sha256: '8d98997b26ef2f95f2ec1ba7a0a8f5f62e7f008b71dd779bf3ae29cb078ef1bc',
    },
    items: lessons['ru.order'].items,
    decision: choice('inference', 'Yanında 100 ruble var. Sipariş değişmediyse ne yapabilirsin?', 'Çayı alabilirim.',
      ['Yalnızca su alabilirim, çünkü çay 100 rubleden pahalı.', 'Kasiyere zaten ödediğimi söylerim.'],
      'Çay 80 ruble. 100 ruble siparişe yeter.', 'Sayıyı tekrar dinle ve 100 ile karşılaştır.'),
  },
}

function exerciseFor(id: string, item: Item): Exercise {
  const base = { id, skill: 'listening' as const, prompt: item.prompt, explanation: item.feedback }
  return item.choices ? { ...base, kind: 'single', options: item.choices, accepted: item.accepted[0] }
    : { ...base, kind: 'short', accepted: item.accepted }
}

export function listeningSources(course: Course) {
  return course.unit.lessons.flatMap((lesson) => {
    const episode = episodeForLesson(lesson.id)
    const material = integrated[lesson.id]
    const original = lessons[lesson.id]
    const plans = [
      ...(original ? [{ ...original, id: `${lesson.id}.listen-practice.v1`, decision: undefined }] : []),
      ...(episode && material ? [{ ...material, id: episode.sourceId }] : []),
    ]
    return plans.flatMap((plan) => {
      const listening = lesson.pedagogy?.listening
      const recording = plan.recording
      const audio = recording?.audio ?? listening?.audio
      const transcript = recording?.transcript ?? listening?.transcript
      if (!audio || audio.kind !== 'recording' || !transcript || (!recording && lesson.teaching?.audioMode === 'script-practice')) return []
      const legacyExerciseIds = (!recording || lesson.id === 'ru.order') && listening ? [listening.main.id, listening.detail.id] : []
      const items = plan.items.map((item, index) => ({ ...item, exercise: exerciseFor(`${plan.id}.${index + 1}`, item) }))
      return [{ id: plan.id, lessonId: lesson.id, band: lesson.objective.level, language: course.language, sourceId: audio.src,
        audio, transcript, recording, legacyExerciseIds, scene: plan.scene, items,
        ...(plan.decision && { decision: exerciseFor(`${plan.id}.decision`, plan.decision) }) }]
    })
  })
}

export type ListeningSource = ReturnType<typeof listeningSources>[number]
