type BeginnerGuide = {
  goal: string
  note: string
  examples: readonly [string, string][]
}

export const russianBeginnerGuides: Readonly<Partial<Record<string, BeginnerGuide>>> = {
  'ru.intro': {
    goal: 'Karşındaki kişiye uygun selamı seç, adını söyle ve onun adını sor.',
    note: 'İlk tanışmada «вас», arkadaşınla konuşurken «тебя» kullan. «Меня зовут Оля» bütün olarak “Benim adım Olya” demektir. Adı söylenen kişi cümlede «меня» ile gösterilir.',
    examples: [['Меня́ зову́т О́ля.', 'minyá zavút ólya'], ['Как вас зову́т?', 'kak vas zavút?'], ['Приве́т!', 'privyét!']],
  },
  'ru.roles': {
    goal: 'Birinin kim olduğunu ya da mesleğini kısa bir cümleyle söyle.',
    note: 'Türkçedeki “-im” ekine karşılık gelen ayrı bir fiil Rusçada şimdiki zamanda çoğu kez söylenmez. «Я инженер» içinde «я» kişi, «инженер» meslektir. «Он» erkek, «она» kadın için kullanılır.',
    examples: [['Я инжене́р.', 'ya injinér'], ['Она́ врач.', 'aná vraç']],
  },
  'ru.city': {
    goal: 'Nerede yaşadığını söyle ve aynı bilgiyi karşındaki kişiye sor.',
    note: '«Где?» “nerede?” sorusudur. «в» ile şehirde bulunmayı söylerken bazı şehir adlarının sonu değişir. «Москва» şehir adı, «в Москве» ise “Moskova’da” demektir.',
    examples: [['Где вы живёте?', 'gde vı jivyóti?'], ['Я живу́ в Москве́.', 'ya jivú v maskvyé']],
  },
  'ru.cyrillic': {
    goal: 'Kiril harfini gördüğünde sesini eşleştir ve sözcüğü soldan sağa oku.',
    note: '«Н» Türkçedeki n, «Р» r, «С» s sesine karşılık gelir. Görüntüsü tanıdık olan harfin sesi değişebilir. «метро́» sözcüğündeki küçük eğik vurgu işareti, son hecenin baskın olduğunu gösterir.',
    examples: [['Рома́н · Ни́на · Со́ня', 'ramán · nína · sónya'], ['метро́', 'mitró']],
  },
  'ru.order': {
    goal: 'Kafede içecek iste ve fiyatını öğren.',
    note: '«Мне чай, пожалуйста» sipariş verirken kullanılan kısa bir kalıptır. «Мне» “bana” anlamını taşır. «Сколько стоит чай?» içinde «стоит» burada “fiyatı olmak” anlamındadır.',
    examples: [['Мне чай, пожа́луйста.', 'mnye çay, pajáluysta'], ['Ско́лько сто́ит чай?', 'skólka stóit çay?']],
  },
  'ru.family': {
    goal: 'Ailenden birini tanıt ve bir aile bağı hakkında soru sor.',
    note: '«Мой брат» ve «моя сестра» aynı “benim” anlamını taşır. Biçimi, konuşan kişinin cinsiyetine göre değil, ardından gelen isme göre seç. «У меня есть» sahip olduğun bir şeyi veya aile bağını belirtir.',
    examples: [['Это мой брат.', 'éta moy brat'], ['Это моя́ сестра́.', 'éta mayá sistrá'], ['У меня́ есть сестра́.', 'u minyá yest sistrá']],
  },
  'ru.home': {
    goal: 'Evdeki bir eşyanın yerini “nerede?” sorusuna yanıt olarak belirt.',
    note: '«на столе» masanın üzerinde, «в комнате» odanın içinde demektir. Yer bildirirken «стол» → «столе» ve «комната» → «комнате» değişimlerine dikkat et.',
    examples: [['Ключ на столе́.', 'klyuç na stalyé'], ['Су́мка в ко́мнате.', 'súmka f kómnate']],
  },
  'ru.sound-contrast': {
    goal: 'Tek bir ses farkının sözcüğün anlamını değiştirdiğini fark et.',
    note: '«лук» soğan, «люк» kapak demektir. «ю», bu örnekte önceki «л» sesini yumuşatır. «ь» tek başına ses çıkarmaz. «угол» köşe, «уголь» kömür anlamındadır.',
    examples: [],
  },
  'ru.product-fit': {
    goal: 'Alışverişte ürünün rengini veya türünü söyle ve ürünü iste.',
    note: '«шарф» ile «новый», «шапка» ile «новая» kullanılır. Bereyi istemeye geçtiğinde «синяя шапка» birlikte «синюю шапку» olur. Sıfat ve isim aynı görev için birlikte değişir.',
    examples: [['Вот но́вая ша́пка.', 'vot nóvaya şápka'], ['Мо́жно си́нюю ша́пку?', 'mójna sínyuyu şápku?']],
  },
  'ru.destination-check': {
    goal: 'Bulunduğun yerle gittiğin yeri ayırt et.',
    note: '«Где?» bulunduğun yeri, «куда?» gittiğin yeri sorar. «Я в аптеке» “Eczanedeyim”, «Я иду в аптеку» “Eczaneye gidiyorum” demektir. İki cümlede «в» aynı kalır, isim sonu değişir.',
    examples: [['Я в апте́ке.', 'ya v aptyéke'], ['Я иду́ в апте́ку.', 'ya idú v aptyéku']],
  },
}
