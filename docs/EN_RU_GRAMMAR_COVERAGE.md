# İngilizce ve Rusça Gramer / Öğretim Kapsamı

**İnceleme kapsamı:** çalışma ağacındaki etkin katalog ve müfredat, kazanım envanteri, `languageAudit` gramer haritası, paket derslerinin gramer etiketleri ve günlük plan/Çalışma Merkezi akışı. Bu belge içerik üretmez.

## Yönetici özeti

| Seviye | Kazanım planı | Oynanabilir | Açık kazanım | Etkin ders söz varlığı* | Gramer kontrol fırsatı (rehberli / transfer / gecikmeli) |
|---|---:|---:|---:|---:|---:|
| İngilizce A1 | 12 | 10 | 2 | 18 | 15 / 15 / 15 |
| İngilizce A2 | 13 | 11 | 2 | 22 | 21 / 21 / 21 |
| İngilizce B1 | 32 | 32 | 0 | 105 | 60 / 60 / 60 |
| İngilizce B2 | 35 | 33 | 2 | 116 | 61 / 61 / 61 |
| Rusça A1 | 30 | 30 | 0 | 99 | 54 / 54 / 54 |
| Rusça A2 | 32 | 32 | 0 | 116 | 63 / 63 / 63 |
| Rusça B1 (önkoşul kontrolü) | 13 | 13 | 0 | 27 | 24 / 24 / 24 |

\* Söz varlığı sayıları etkin kazanım derslerindeki etkin terimlerin normalize edilip yinelenenlerinin çıkarılmış sayısıdır; bağımsız kelime havuzunu içermez. “Gramer kontrol fırsatı” her grammar işaretli kavram için rehberli, aktarım ve gecikmeli kontrolü sayar; konu başına kaç ayrı ders olduğu veya öğretim açıklamasının doğruluğu değildir.

## Denetim yöntemi ve kanıt sınırı

`inventory.ts` planlanan kazanım, etkin ders bağlantısı ve ölçülebilir yapı fırsatlarını verir. `language-audit.ts` ise her seviye için seçilmiş bir gramer başlıkları listesine ders kimliği atar; paket derslerini de yalnızca etkin kazanım derslerinden bulduğu `grammarStrands` etiketleriyle ekler. Dolayısıyla bu tablodaki `open`, konu hiçbir yerde geçmiyor demek değildir: katalogda bulunan ama ilgili kazanıma bağlanmamış paket dersi haritadan kaçabilir. Tersi de geçerlidir: bir konunun `grammarStrands` etiketi olması, öğrencinin kuralı açıklamalı biçimde öğrendiğini veya bağımsız üretimde ustalaştığını kanıtlamaz.

Pedagoji ölçümleri bir derste rehberli grammar kavramı ve bunlara bağlı transfer/gecikmeli kontrol bulunduğunu gösterir. Açıklama, bağlamlı örnek, kontrollü alıştırma, bağımsız üretim ve gecikmeli kontrol ayrı ayrı ancak gerçek ders ve alıştırma içeriği incelenerek doğrulanabilir. Mevcut ölçüm toplu yapısal varlığı doğruluyor; görev kalitesini veya her hedef için tutarlı öğretim zincirini doğrulamıyor. Bu nedenle aşağıdaki “derinleştir” kararları içerik iddiası değil, öğretim zincirini hedefli inceleme/sağlamlaştırma önerisidir.

## Somut boşluk matrisi

Durum: **Öğretiliyor** = denetim haritasında belirli dersle eşleştirilmiş. **Karşılaşma** = dersle karşılaşma var, fakat hedefli öğretim kanıtı yok. **Harita/açık** = hedef haritasında eşleşme yok; içerik paketlerinde ek kanıt aranmalı. **Yeni ders** = oynanabilir kazanım eksik ve bağımsız söz varlığı bunu kapatamaz.

| Öncelik | Dil / hedef | Mevcut ders ve kazanım kanıtı | Teşhis | İçerik kararı |
|---|---|---|---|---|
| P0 | İngilizce B2: konuşma vurgusu, doğal aksanlı dinleme ve tonlama/prosodi | `B2.accents`, `B2.prosody` oynanabilir kazanıma bağlı değil; B2 toplamı 33/35 | Gerçek iletişim/dinleme çıktısı açığı. Kelime paketi aksan anlama ve sesle anlam ayrımını ölçemez. | **İki hedefi tek dinleme-etkileşim dersi veya iki kısa fakat ayrı ölçülebilir dersle tamamla.** Doğal çeşitlilik, vurgu/tonlama karşıtlığı, anlam teyidi ve yeni konuşmacıyla gecikmeli kontrol olmalı. |
| P0 | İngilizce B1: edilgen, ilgi tümceleri ve modal zorunluluk/olasılık | Gramer denetim haritasında B1’de bu üç başlık açık; katalog paketlerinde `en.return-process` (etken/edilgen işlem), `en.public-faq` (eylemi yapan/yapılan), `en.lost-property` (ayırt edici niteleme), `en.venue-rules` (izin/yasak), `en.access-criteria` (karşılaştırma/ölçüt) ve başka iletişim dersleri bulunuyor | “Hiç öğretilmiyor” demek doğru değil; harita ve ders çıktıları birbirini izlemiyor. B1’de 32 oynanabilir ders olmasına rağmen bu gramer ailelerinin kazanım/önkoşul bağı görünür değil. | **Önce mevcut dersleri harita ve kazanımlara bağla, sonra öğretim zincirini güçlendir.** `en.return-process`/`en.public-faq` edilgen; `en.lost-property`/`en.repair-request` niteleme; `en.venue-rules` modalite için aday. Konu başına açıklama, kontrollü dönüşüm, serbest iletişim ve gecikmeli yeni bağlam kontrolünü doğrula. |
| P0 | Rusça A1: cinsiyet-sıfat uyumu, çoğul/sayı, olumsuzluk ve nesne hâli | A1’de 30/30 kazanım oynanabilir; gramer denetim haritasında bu üç başlık açık. Temel seri `ru.intro`, `ru.roles`, `ru.city`, `ru.home`, `ru.family`, `ru.order` var. | Oynanabilirlik iyi, fakat temel biçimlerin hangi derste açıklanıp hangi derste yalnızca kullanıldığı haritada görünmüyor. Bu, Rusça A2 hâl ve sayı önkoşullarında risk. | **Yeni ders varsaymadan önce üç mevcut başlangıç dersini derinleştir ve eşle:** `ru.family` (iyelik/sıfat uyumu), `ru.order` (nesne hâli/olumsuzluk), `ru.city` veya `ru.home` (yer ve uyum). Birikimli kontrollü üretim ve gecikmeli kontrolü ekle/kanıtla. |
| P0 | Rusça A2: araç hâli; sayı ve saat kullanımı | A2 gramer denetim haritasında araç hâli ile karmaşık sayı/saat açık; A2 kazanımlarının tamamı oynanabilir (32/32). Paket derslerinde `ru.culture`, `ru.with-and-by`, `ru.instructions` araç hâliyle ilişkili bağlamlar içeriyor. | Araç hâlinin iletişimsel kullanımı mevcut olabilir; tam çekim ve seçim kuralının öğretildiği kanıtı yok. Sayı-saat ise kullanım bağlamlarına dağılmış ama hedefli kazanım olarak izlenmiyor. | **`ru.with-and-by`/`ru.culture` derslerini araç hâli açıklama + biçim seçimi + üretim + gecikmeli kontrol zinciriyle derinleştir.** Sayı/saat için `ru.quantity`, `ru.calendar-date`, `ru.meeting` derslerini haritada birleştir; tekrarlı mini ders üretme. |
| P1 | İngilizce A1: artikel/çoğul, sahiplik/işaret, can ve temel olumsuzluk | 3 gramer hedefi açık. Paket kanıtları: `en.family-profile` (sahiplik/yaş), `en.shopping` (this/these), `en.repair` ve `en.phone-message` (can/can’t), `en.platform-check` (soru biçimleri). Oynanabilir A1 hedeflerinde `A1.routine`, `A1.feelings` açık. | Başlıklar bazı paketlerde karşılanıyor; ancak artikel/çoğul haritada hâlâ açık. `A1.routine` ve `A1.feelings` dersleri gerçekten eksik; İngilizce günlük rutin ve duygu iletişimi için önkoşul tabanını tamamlamıyor. | **Önce A1 kazanım eşleşmesini düzelt ve mevcut paket zincirini kontrol et.** `A1.routine` ile `A1.feelings` için birleştirilmiş günlük yaşam dersi; artikel/çoğul içeren somut isim tanımlama iletişimi gerekiyorsa yeni hedefli ders. Sahiplik/can için yeni ders yerine mevcut dersleri güçlendir. |
| P1 | İngilizce A2: karşılaştırma, miktar/sayılabilirlik, gelecek planı ve fiil kalıpları | Karşılaştırma ve miktar açık; gelecek `en.update` içinde yalnızca karşılaşma. `A2.housing` ve `A2.online` oynanabilir kazanımları eksik. `en.course-choice` karşılaştırma ve ihtiyaç anlatımına; `en.everyday-past`, `en.instructions`, `en.make-it-up` diğer yapılara temas ediyor. | Karşılaştırma içerikte bulunuyor ancak kazanım etiketlemesi yok. Sayılabilirlik/miktar ve -ing/to seçimi için hedefli öğretim kanıtı yok. Online uzlaşma ise kelime değil iletişim becerisi açığı. | **`en.course-choice` ile karşılaştırmayı derinleştir/eşle.** `A2.online` için yeni çevrim içi uzlaşma dersi; `A2.housing` için yeni konut/masraf iletişim dersi. Sayılabilirlik ve fiil kalıbı karşıtlığı bu derslerden birine bağlanabiliyorsa orada öğret; yalnız kelime ekleme olarak bırakma. `en.update` gelecek planını hedefli kontrolle tamamla. |
| P1 | İngilizce B1→B2: koşul, kiplik, aktarılan söz ve karmaşık cümle | B1’de `en.tradeoff`, `en.conditional`, `en.uncertainty`, `en.report`; B2’de `en.conditional`, `en.report`, `en.uncertainty` ve ilişkili iletişim dersleri var. Gramer haritası B2 karmaşık edilgen/causative, ilgi/participle clause ve mixed conditional/gönderimi açık gösteriyor. | Konular katalogda parça parça öğretiliyor; B1-B2 ilerleme/önkoşul zinciri ve açık hedef için tümleşik üretim belirsiz. Özellikle B2 grameri B1’den bağımsız kalırsa kümülatif yük artar. | **Yeni konu başlıkları çoğaltma; mevcut `en.conditional`/`en.report`/`en.evidence-brief` derslerinde karşıt örnek ve birleşik üretimle derinleştir.** B2 mixed conditional ve karmaşık ilgi/edilgen yalnız ayrı B2 kazanımı olarak hedefli ölçüm gerektirirse yeni ders aç. |
| P1 | Rusça A2→B1: ilgi tümcesi, hâl yönetimi ve hareket-görünüş birleşimi | A2 önkoşulları `ru.directions`, `ru.quantity`, `ru.weekend`, `ru.meeting`, `ru.housing`, `ru.culture`, `ru.with-and-by`; B1’de `ru.routes`, `ru.aspect`, `ru.progress`, `ru.relative`, `ru.cultural-visit`. B1 haritasında ilgi tümcesi/hâl yönetimi/birleşik kullanım açık. | `ru.relative` ilgi tümcesinde `который` kullanımını, `ru.cultural-visit` farklı yön/yer hâllerini içeriyor; `ru.routes` ve `ru.aspect` hareket/görünüşü öğretiyor. Sorun içerik yokluğundan çok A2 önkoşul biçimlerinin B1 görevlerinde geri çağrılmasının ve hâl seçiminin izlenmemesi. | **Yeni bir B1 gramer dersi yerine mevcut `ru.relative` ve `ru.routes`/`ru.aspect` derslerini A2 hâl ve araç hâli kanıtına bağla.** Önkoşul kontrolünde biçim seçimi ve birleşik yeni durum görevi ekle. |
| P2 | Kelime/kalıp kapsamı | B1/B2 İngilizce 105/116; A1/A2 Rusça 99/116 etkin ders terimi. Bağımsız havuz ayrı, derslerden bağımsız seçilebiliyor. | Bu sayı dilbilgisel biçim, anlam başına ayrı kayıt veya üretimde kullanılabilirlik kalitesini ölçmez. | **Eksik grameri bağımsız kelime paketiyle kapatma.** Yalnız terim/kalıp çeşitliliği veya yoğun tekrar desteği gereken açık alanlarda kelime/ek çalışma paketi yeterlidir. |

## Öğretim zinciri ve parçalanma

- İngilizce B1’de 32 kazanım dersi, B2’de 33 ders var; A2 ve Rusça A1/A2’de de kazanım sayısı 11, 30 ve 32. Her oynanabilir ders için aggregate envanterde yazma, revizyon ve grammar kavramlarının kontrollü/transfer/gecikmeli kontrol fırsatı sayılıyor. Bu, öğretim varlığının güçlü yapısal zemini; her dersin beş basamaklı zincirini tek tek kalite açısından onaylamaz.
- B1/B2 İngilizce ve A2 Rusça paket derslerinde gramer parçaları çoğunlukla işlevsel iletişim görevlerinin içine serpiştirilmiş. Bu gerçekçi bağlam sağlıyor; aynı gramerin hangi önceki örnekten devralındığı ve sonraki gecikmeli kontrolde nasıl hatırlatıldığı görünür kılınmalı.
- Tekrar riski yüksek olan kümeler: İngilizce B1’de iş/aksaklık/aktarım başlıklı kısa kazanımlar (`en.return-process`, `en.pending-repair`, `en.stock-update`, `en.instruction-handoff`, `en.process-checklist`, `en.appointment-relay`); Rusça A2’de hizmet/seyahat takip görevleri (`ru.return-journey`, `ru.round-trip-errand`, `ru.repair-deadline`, `ru.receipt-repair`, `ru.counter-exchange`, `ru.pickup-handoff`, `ru.appointment-change`). Bunlar silinmesi gereken tekrarlar değildir; her dersin ayrı hedef yapısını, bağlamını ve ölçümünü gösterin. Aynı kalıp ve aynı konuşma hareketi yalnız isim değiştirerek tekrar ediyorsa birleştirin.
- İngilizce A1’deki 10/12, A2’deki 11/13 ve B2’deki 33/35 farkı; Rusça incelenen A1-B1’de yoktur. Eksik hedefi dersle eşleştirmeden önce aynı kazanım için katalogda içerik bulunup bulunmadığını araştırın; sırf `open` sayısını azaltmak için kopya ders açmayın.

## Günlük plan ve Çalışma Merkezi bağlantısı

`dailyProgram` önce rota/önkoşul planını kurar, uygun olduğunda bağımsız kelime planını mevcut plan veya alternatif olarak sunar. Bağımsız kelime havuzu CEFR seviyesi ve tekrar yükü üzerinden seçim yapar; bir gramer kazanımına ders bağlantısı/öğrenme kanıtı oluşturmaz. Bu nedenle kelime paketini genişletmek A1/A2 İngilizce açık kazanımını veya B2 prosodi hedefini kapatmaz.

`buildStudyCenter` oynanabilir dersleri hedef seviye, önkoşul ve mastery durumuna göre listeler; son yanlış beceriye göre destek seçebilir ve kelime/tekrar seçeneklerini de sunar. Yeni veya derinleştirilmiş dersler `inventory.ts` içindeki doğru outcome/prerequisite bağlantısı ve katalogda etkin ders olarak yayımlanmalı. Böylece günlük plan rotaya alabilir, Çalışma Merkezi konu/onarım çalışmasını gösterebilir ve yanlış yanıttan sonraki onarım aynı ölçülebilir hedefe dönebilir. Sadece `grammarStrands` etiketi eklemek bu akışı sağlamaz.

## Üretim planı

### İlk dalga — kapsamı gerçekten kapatan işler

1. **İngilizce B2:** `B2.accents` ve `B2.prosody` için iki oynanabilir hedefi tamamla. Dinleme-konuşma çıktısı, farklı konuşmacı, anlaşılabilirlik stratejisi ve gecikmeli ses/ton ayrımı birlikte ölçülsün.
2. **İngilizce B1/B2:** yeni başlık üretmeden `en.return-process`, `en.public-faq`, `en.lost-property`, `en.venue-rules`, `en.access-criteria`, `en.conditional`, `en.report` ve `en.evidence-brief` derslerini hedef gramer kazanımlarına bağla; model/açıklama → bağlamlı örnek → kontrollü uygulama → bağımsız görev → gecikmeli farklı bağlam zincirini hedef başına denetle. Gerçekten eksik zinciri olan hedefi mevcut ders içinde tamamla.
3. **Rusça A1:** `ru.family`, `ru.order`, `ru.city`/`ru.home` üzerinde cinsiyet-uyum, çoğul/sayı, olumsuzluk/nesne hâli açıklama ve üretim kanıtını tamamla. Bunlar var olan 30 dersin derinleştirilmesidir; ilk hamlede 30 yeni ders değildir.
4. **Rusça A2:** `ru.with-and-by`, `ru.culture`, `ru.quantity`, `ru.calendar-date`, `ru.meeting` derslerini araç hâli ve sayı/saat hedefleriyle bağla; öğretim/önkoşul/gecikmeli kontrolü güçlendir.
5. **İngilizce önkoşullar:** A1 `routine`, `feelings` ve A2 `housing`, `online` açık kazanımlarını ders tasarımıyla kapat. `A1.feelings` mevcut içerikte uygun konuşma hedefiyle birleştirilebiliyorsa `A1.routine` ile tek kazanımda birleştir; A2 online uzlaşma ile konut/masraf farklı iletişim ve kelime alanları olduğundan ayrı hedef kalsın. A1 artikel/çoğul ile A2 sayılabilirlik ve fiil kalıbını uygun bu derslerde hedeflemek mümkün değilse ancak o zaman ayrı ders ekle.

### İkinci dalga — geçiş ve harita bütünlüğü

- İngilizce B1→B2 ve Rusça A2→B1 için açık önkoşul grafiği kur: hangi biçim önce tanıtılır, hangi ders kontrollü pratik verir, hangi sonraki ders yeni bağlamda geri çağırır.
- Rusça B1 `ru.relative`, `ru.routes`, `ru.aspect` derslerini A2’deki araç hâli ve sayı/saat kazanımlarıyla ilişkilendir; gereksinim ölçülürken A2 önbilgisi varsayma.
- Denetim haritasını yalnız etiket sayacı olmaktan çıkar: her grammar outcome için açıklama/model, kontrollü görev, bağımsız üretim, delayed check, lesson/outcome/prerequisite ID bağlarını görünür yap.

### Paket kararı

Bağımsız kelime/ek çalışma paketi; var olan gramer hedefi için ek isim, fiil, eşdizim ve kalıp çeşitliliği sağlar. Yeni kural açıklaması, hâl seçimi, cümle kuruluşu, karşılaştırmalı kullanım, aksan ayırt etme veya konuşma stratejisi öğretmez. Bu yüzden bağımsız paketler A1/A2 iletişim alanlarında günlük kelime çeşitliliği ve B1/B2 konu alanı çeşitliliğine destek olarak kullanılsın; yukarıdaki açık gramer/iletişim kazanımlarının yerine sayılmasın.

## Uygulama kabul ölçütleri

Her güçlendirme veya yeni ders, ilgili outcome ID’ye bağlanmadan tamamlanmış sayılmamalı. İçerik incelemesinde en az şu kanıtlar bulunmalı:

1. Öğrenciye hedef biçimin anlamı ve biçim seçimi açıkça öğretiliyor.
2. Aynı hedef bağlamlı örnekte gösteriliyor; örnek yalnız alıştırma seçeneklerinden çıkarılmıyor.
3. Önce ipuçlu/kontrollü, ardından kendi mesajını kurduğu bağımsız üretim bulunuyor.
4. Gecikmeli kontrol farklı kişi, amaç veya bağlamla yapılabiliyor.
5. Sık hata/önkoşul eksikliği daily plan ve Study Center’da hedefli onarım dersine yönlendiriyor; bağımsız kelime kartı dilbilgisi kanıtı yerine geçmiyor.
6. Seviye ölçümleri kazanımı oynanabilir sayıyor ve önceki derslerin kimlikleri, kayıtları ve tekrar planları bozulmuyor.
