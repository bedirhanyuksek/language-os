// Text lessons alongside the existing models. Keep this copy separate from
// scored items and model steps so a saved exercise can resume as authored.
type GrammarNote = {
  explanation: string
  example: string
  mistake: string
}

type GrammarSupport = {
  notes: readonly [GrammarNote, GrammarNote]
  writingFocus: string
  useInGuidedRepair?: true
}

export const grammarDepth: Readonly<Partial<Record<string, GrammarSupport>>> = {
  'en.return-process': {
    notes: [
      {
        explanation: 'İade talimatında müşterinin takip ettiği eşya cümlenin başına gelebilir. Etken cümlede “the technician” işi yapan özne, “the chargers” nesnedir. Edilgende “the chargers” özne olur. Çoğul olduğu için are, ardından fiilin üçüncü biçimi gelir.',
        example: 'The technician tests the chargers before resale. → The chargers are tested before resale.',
        mistake: 'The chargers test before resale yazarsan şarj aletleri işi yapan özne gibi görünür. Olağan işlemi anlatırken are tested kullan.',
      },
      {
        explanation: 'Dün biten işlem için tekilde was, çoğulda were kullan. İşlemi kimin yaptığı şikâyeti çözmek için önemliyse by ile ekleyebilirsin.',
        example: 'The receipt was emailed yesterday. The two return forms were signed by the manager.',
        mistake: 'The two return forms was signed cümlesinde özne çoğul. Were signed yaz.',
      },
    ],
    writingFocus: 'Müşteri mesajında önce teslim alınan eşyadan, sonra rutin kontrolden söz et. Mesajından ayrı bir cümlede iki edilgen yapının neden farklı zamanlarda olduğunu açıkla.',
  },
  'en.lost-property': {
    notes: [
      {
        explanation: 'Kaybı fark ettiğin anı past simple ile bildir. O sırada devam eden arka planı was/were + -ing ile anlat. Son gördüğün yeri ayrı bir bilgi olarak ver.',
        example: 'I noticed the scarf was gone while I was paying for lunch. I last saw it in the cloakroom.',
        mistake: 'I was notice yazma. Fark ettiğin an için noticed, sürmekte olan eylem için was paying kullan.',
      },
      {
        explanation: 'Görevlinin benzer eşyalar arasından doğru olanı bulması için ayırt edici bilgiyi doğrudan isme bağla. Eşya için that veya which kullanabilirsin. The one tekil, the ones çoğuldur. Bu örnekte that, has/have fiilinin öznesidir ve cümleden çıkarılamaz.',
        example: 'It’s the one that has a brass clasp. They’re the ones that have blue handles.',
        mistake: 'The ones that has blue handles yazma. Ones çoğul olduğu için have kullan. Eşyayı ayırt etmek için gerekli tümceyi virgülle ayırma.',
      },
    ],
    writingFocus: 'Görevlinin iki benzer anahtarlıktan seninkini seçebilmesi için ayırt edici ayrıntıyı doğrudan eşyanın adına bağla. Mesajından ayrı olarak hangi bilginin aramayı daralttığını söyle.',
  },
  'en.venue-rules': {
    notes: [
      {
        explanation: 'İki olumsuz yapı farklı kararlar doğurur. Mustn’t eylemi yapmayı yasaklar. Don’t have to eylemi yapıp yapmamayı ziyaretçiye bırakır.',
        example: 'You mustn’t open the display case. You don’t have to leave your coat at reception.',
        mistake: 'Ziyaretçinin vitrine dokunması yasaksa “You don’t have to touch the display” deme. Bu cümle dokunmanın şart olmadığını bildirir.',
      },
      {
        explanation: 'Have to burada giriş şartıdır. Can, ziyaretçiye izin verilen bir seçenek sunar. Üçüncü tekil kişide has to, çoğulda have to kullan.',
        example: 'Each visitor has to check in. Visitors can use either entrance.',
        mistake: 'Visitors can check in, kayıt yaptırmaya izin verildiğini söyler. Kayıt zorunluysa Visitors have to check in yaz.',
      },
    ],
    writingFocus: 'Kuralları bir ziyaretçinin uygulayacağı şekilde yaz. Mesajından ayrı olarak basılı biletin isteğe bağlı olması ile yiyecek yasağı arasındaki anlam farkını açıkla.',
  },
  'en.schedule-uncertainty': {
    useInGuidedRepair: true,
    notes: [
      {
        explanation: 'Might veya may + yalın fiil, eldeki bilgiyle bir ihtimali bildirir. Kip özneye göre değişmez. Durum tahmininde may not, olumsuz sonucun mümkün olduğunu gösterir. Bir yetkili “Visitors may not enter” derse aynı söz dizimi yasak bildirebilir.',
        example: 'No one has confirmed the room yet. → The booking may fall through. → I’ll warn the team now.',
        mistake: '“The booking might to fall through” yazma. Might sonrasında to kullanılmaz. Kesinleşmemiş aksaklığı “The booking might fall through” diye bildir.',
      },
      {
        explanation: 'In case ile tedbiri ihtimal gerçekleşmeden alırsın. If ile ikinci adımı koşul gerçekleştiğinde atarsın. Bir mesajda ikisi de varsa ekip hangi işi hemen yapacağını bilir.',
        example: 'Save a copy now in case the connection drops. If it drops, use the saved copy.',
        mistake: 'İnternet kesilmeden yedek istiyorsan “If the connection drops, save a copy” yanlış sırayı verir. In case ile yedeği şimdi al, if ile yedeği hangi koşulda kullanacağını söyle.',
      },
    ],
    writingFocus: 'Ekip mesajında bir olasılık, şimdi yapılacak bir hazırlık ve koşula bağlı bir adım yaz. Mesajından ayrı olarak hangi adımın beklemeden yapılacağını açıkla.',
  },
  'ru.home': {
    useInGuidedRepair: true,
    notes: [
      {
        explanation: '“Где?” sorusu bir şeyin bulunduğu yeri sorar. Bir yüzey için «на» kullan. «Полка» sözlük biçimi, «на полке» ise “rafta” demektir. Önce edatı, sonra yer bildiren isim sonunu seç.',
        example: 'Вот по́лка. Где кни́га? → Кни́га на по́лке.',
        mistake: '«Книга на полка» soruya doğru edatla başlar ama ismi sözlük biçiminde bırakır. Burada «на полке» kullan.',
      },
      {
        explanation: 'Birçok oda adıyla «в» kullanılır. «В спальне» “yatak odasında” demektir. «Кухня» için yerleşik kullanım farklıdır: «на кухне» “mutfakta” demektir.',
        example: 'Где су́мка? → Су́мка в спа́льне. Где ча́шка? → Ча́шка на ку́хне.',
        mistake: 'Her oda adına otomatik olarak «в» ekleme. Bu iki yer için kalıpları birlikte hatırla: «в спальне» ve «на кухне».',
      },
    ],
    writingFocus: 'Evde arayan birine iki eşyanın yerini yaz. Biri bir yüzeyin üzerinde, diğeri bir odanın içinde olsun.',
  },
  'es.cafe': {
    useInGuidedRepair: true,
    notes: [
      {
        explanation: 'Önce ürünü seç. «Un» veya «una» ismin cinsiyetine uyar. «Una botella de agua» içinde artikel şişeye, yani «botella» sözcüğüne aittir. İsteğini «Quisiera», «Quiero» veya «Para mí» ile başlatabilirsin.',
        example: 'Para mí, un té, por favor. / Quisiera una botella de agua, por favor.',
        mistake: '«Un botella» yazma. «Botella» dişil olduğu için «una botella» kullan.',
      },
      {
        explanation: '«Con» bir şeyin eklenmesini, «sin» çıkarılmasını ister. İki farklı tercihi aynı siparişte birleştir. Hesabı ayrı bir istek olarak «La cuenta, por favor» ile söyle.',
        example: 'Quiero un té con limón y sin azúcar. / ¿Me trae la cuenta, por favor?',
        mistake: 'Şeker istemiyorsan «sin azúcar» de. «Con azúcar» tam tersine şeker eklenmesini ister.',
      },
    ],
    writingFocus: 'Garsona kısa bir sipariş yaz. Bir içecek seç, bir malzeme ekle veya çıkar ve hesabı ayrı cümlede iste.',
  },
  'ru.product-fit': {
    notes: [
      {
        explanation: 'Rengi veya özelliği söyleyen sıfat, adın cinsiyetine uyar. Yalın hâldeki «новый» bu örnekte eril, «новая» dişil, «новое» nötr. Çekim ekini seçmeden önce etiketlenen nesnenin sözlük biçimini düşün.',
        example: 'Вот новый рюкзак, новая куртка и новое пальто.',
        mistake: '«Новый шапка» yanlış. «Шапка» dişil olduğu için «новая шапка» kullan.',
      },
      {
        explanation: '«Покажите» ile istenen eşya belirtme hâline geçer. Bu dişil örnekte isim -а → -у, sıfat -ая → -ую olur. Cansız eril ve nötr tekil örneklerde yalın biçim korunur.',
        example: 'Вот красная куртка. → Покажите красную куртку, пожалуйста. / Покажите серое пальто.',
        mistake: '«Покажите красная куртка» bir etiket biçimini rica cümlesine taşır. Hem sıfatı hem ismi çek: «красную куртку».',
      },
    ],
    writingFocus: 'Satıcı iki ürünü de teşhis edebilsin. Ricasında her rengin hangi ürüne ait olduğunu ve hangisini denemek istediğini belirt.',
  },
  'ru.numbered-seats': {
    notes: [
      {
        explanation: '«Есть» ile eldeki bilet sayısını verirken один + yalın tekil, два/три/четыре + ilgi tekil, пять–десять + ilgi çoğul kullan. Один cinsiyete uyar: один билет, одно место. İki için eril ve nötrde два, dişilde две kullanılır.',
        example: 'Один билет, четыре билета, шесть билетов. Одно место, два места, две группы.',
        mistake: '«Три билетов» yazma. Bu sayıyla ilgi tekil gerekir: «три билета».',
      },
      {
        explanation: '«Ещё» ek ihtiyacı, «всего» toplamı söyler. Bu kalıplar sayıdan sonraki isim biçimini değiştirmez. Örnekte «мест» ilgi çoğuldur.',
        example: 'У нас два места. Нужно ещё три места. Всего нужно пять мест.',
        mistake: '«Всего пять места» yazma. Beşten sonra «мест» kullan. İki ve üç kişi birlikteyse «ещё пять» deme, yoksa bunlara beş kişi daha eklenir.',
      },
    ],
    writingFocus: 'Önce yetişkin ve çocuk biletlerini ayrı belirt. Gişe görevlisinin ek koltuk isteğiyle toplamı karıştırmaması için toplamı ayrı bir cümlede ver.',
  },
  'ru.with-and-by': {
    notes: [
      {
        explanation: 'Eşlik eden kişi için «с кем?» sorusuna «с + araç hâli» ile yanıt ver. Bu örneklerde eril arkadaş adında -ом, dişil kişi adında -ой var. «Со мной» kalıbında biçim değişikliğini bir bütün olarak öğren.',
        example: 'Антон идёт с братом, а Вера — с сестрой. Ты идёшь со мной?',
        mistake: '«С сестра» yalın biçimi korur. «С сестрой» yaz. Buradaki «с» birlikte gidilen kişiyi tanıtır.',
      },
      {
        explanation: 'Kullanılan nesne veya ödeme yöntemi «чем?» sorusuna cevap verir. Bu örneklerde başına «с» gelmez. «Пишу» sürmekte olan işi, «подпишите» tamamlanması istenen işi anlatır. Fiil değişse de kalemin araç hâli korunur.',
        example: 'Я пишу карандашом. Подпишите бланк ручкой. Можно заплатить картой?',
        mistake: '«Я плачу с картой» burada ödeme aracını bildirmek için uygun değil. «Я плачу картой» kullan.',
      },
    ],
    writingFocus: 'Atölyeye kiminle geleceğini ve ödemenin hangi yöntemle yapılacağını ayrı cümlelerde yaz. Arkadaşına ne getirmesi gerektiğini de bildir.',
  },
}
