# MVP-3C / Görev 1 — Kelime ve Müfredat Kapsam Denetimi

**Ölçüm anı:** 2026-11-29 · **Branch:** `feature/mvp-onboarding-profile` · **HEAD:** `4a715ba`

Bu rapor, çalışma ağacındaki MVP-3A/3B değişiklikleri dahil mevcut etkin katalog ve kelime havuzunu inceler. Bu görevde hiçbir ders, kelime veya uygulama kodu üretilmedi. README, milestone belgeleri, kişisel öğrenme verileri ve TTS varlıkları değiştirilmedi.

## Sayım yöntemi

- **Dersli kayıt:** Etkin `catalog` derslerindeki kelime kartı. Aynı kartın farklı derslerde bulunması ayrı kart ve ayrı tekrar kimliği olsa da kapsam hedefinde aynı normalize edilmiş `lemma + anlam` bir kez sayıldı.
- **Bağımsız kayıt:** `vocabularyPool` içindeki ders bağlantısı olmayan sense. `sense.band` seviyesine yazıldı.
- Çok kelimeli ifade bir kapsam öğesidir. Aynı lemma ve anlam tekrarını yeni kelime saymadım. Farklı anlam ancak editoryal olarak ayrı bir sözlük anlamı olduğu doğrulandığında ayrı sayılmalı. Çekim, yazım varyantı, cinsiyet veya telaffuz biçimi yeni kelime sayılmaz; metadata alanıdır.
- Aşağıdaki “benzersiz toplam” otomatik normalize edilmiş lemma+anlam sayımıdır; eş anlamlı olabilecek ayrı lemaları ve anlamı belirsiz glossları insan incelemesi olmadan birleştirmez. Bu yüzden 3.000 hedefi için denetlenebilir bir başlangıç ölçüsüdür, son editoryal onay değildir.

## Mevcut etkin kelime kapsamı

| Dil | Etkin ders | Ham ders kartı | Tekrarsız dersli öğe | Bağımsız havuz | Benzersiz toplam | 3.000'e kalan | Metadata bağlantılı ders sense'i | Sense kaydı olmayan eski ders kartı |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| İngilizce | 104 | 309 | 307 | 4 | **311** | **2.689** | 186 | 123 |
| Rusça | 100 | 306 | 303 | 4 | **307** | **2.693** | 184 | 122 |
| İspanyolca | 49 | 168 | 168 | 4 | **172** | **2.828** | 150 | 18 |

“Metadata bağlantılı sense” mevcut kartın sayısına ek değildir; o kart için `lemma`, POS ve sense kaydının bulunduğunu gösterir. Bağımsız havuz, dersli kelime kartlarından ayrı olarak `vocabularyIndex` içinde kullanılabiliyor. Havuz dışındaki eski kartlar `legacy:` sense kimliğiyle çalışmaya devam ediyor.

### Seviye dağılımı

B2+ dersleri B2 toplamına katıldı. Tekrar eden aynı lemma+anlamı yalnızca en düşük karşılaşılan CEFR bandında tuttum. Hedef dağılımı her dil için 3.000 öğeye ulaşacak ortak planlama çıpasıdır; kullanıcıya gösterilen CEFR eşdeğerliği iddiası değildir.

| CEFR | Hedef | İngilizce şimdi | Açık | Rusça şimdi | Açık | İspanyolca şimdi | Açık |
|---|---:|---:|---:|---:|---:|---:|---:|
| A1 | 450 | 19 | 431 | 100 | 350 | 81 | 369 |
| A2 | 600 | 24 | 576 | 118 | 482 | 84 | 516 |
| B1 | 600 | 106 | 494 | 28 | 572 | 7 | 593 |
| B2 | 600 | 116 | 484 | 31 | 569 | 0 | 600 |
| C1 | 450 | 29 | 421 | 15 | 435 | 0 | 450 |
| C2 | 300 | 17 | 283 | 15 | 285 | 0 | 300 |
| **Toplam** | **3.000** | **311** | **2.689** | **307** | **2.693** | **172** | **2.828** |

Dağılım, ham ders kartı sayısından farklıdır; örneğin Rusça B2/C1/C2 tekrarları bir kez sayılır. İngilizce mevcut içerik B1/B2'de yoğun, Rusça A1/A2'de yoğun, İspanyolca ise A1/A2'de yoğunlaşmıştır. İspanyolca B2+ için şu anda ne dersli ne bağımsız öğe vardır.

### Tek sözcük, ifade, anlam ve biçim

| Dil | Benzersiz tek-sözcük öğesi | Benzersiz çok-sözcüklü ifade | Havuzun yapısı |
|---|---:|---:|---|
| İngilizce | 11 | 300 | 4/4 çok sözcüklü isim öbeği |
| Rusça | 44 | 263 | 3 isim öbeği, 1 görünüşlü fiil öbeği |
| İspanyolca | 31 | 141 | 4/4 çok sözcüklü isim öbeği |

Havuzun tamamı çok sözcüklü ifade. İngilizce ve İspanyolca havuzlarında fiil yok; günlük çalışma için bu, POS ve eylem çeşitliliğini ciddi biçimde sınırlar. İspanyolca havuzundaki 4 öğe isim öbeği; mevcut `forms` alanları cinsiyet/çoğul veriyor. Rusça örnekler isim cinsiyeti ve hâl biçimleri ile bir fiil görünüş çifti içeriyor.

Bağımsız havuzun `forms` kaydı **12/12** öğede var. Bağlantılı authored sense kayıtlarında açık `forms` alanı İngilizcede **2/186**, Rusçada **0/184**, İspanyolcada **0/150**. Eski ders kartlarında çekim bilgisi `grammar` metninde bulunabilir; bu yapılandırılmış lemma biçimlerinin yerini tutmaz. `forms` zorunluluğu POS'a uygun olmalı: çekimlenen sözcükte gereken biçimler belirtilmeli, değişmeyen bir öğeye yapay biçim uydurulmamalı.

### Tekrarlar, anlamlar ve kimlikler

- Normalleştirilmiş aynı lemma+anlam tekrarları: İngilizcede **2 çift**, Rusçada **3 çift**, İspanyolcada **0**. İngilizce: `ask for feedback` (`en.update`, `en.education-talk`; POS metadata'sı da farklı) ve `departure board` (`en.station`, `en.platform-check`). Rusça: `читать между строк` (`ru.fiction`, `ru.literary`), `оставить вопрос открытым` (`ru.recast`, `ru.public-media`) ve `единица учёта` (`ru.reports`, `ru.panel-corrections`). Ayrı kart ID'leri olduklarından bugün ayrı öğrenme/tekrar kayıtları yaratırlar; kapsam sayımında tekrar sayılmamalılar.
- Aynı lemma için farklı gloss adayları: `hand in` iki bağlamda yakın anlamlı glosslarla; `сделать предварительный вывод` iki yakın Türkçe karşılıkla yer alıyor. Bunlar ayrı sense sayılmadan önce editoryal olarak karara bağlanmalı. Aynı lemma farklı ve doğrulanmış anlamda kullanılıyorsa sense ayrı tutulabilir.
- Bağımsız havuzla dersli içerik arasında normalize edilmiş tam lemma veya lemma+anlam çakışması: **0**. Otomatik doğrulama, tekrar eden sense ID'lerini, kart ID çakışmalarını, aynı lemma/POS/anlam kaydını ve havuz kartının ders kartı ID'siyle çakışmasını reddediyor. Ders paket yükleyicisi de ders ve kazanım ID'lerini kontrol ediyor.
- Bu denetim eş anlamlıları otomatik kanıtlayamaz. Farklı lemma ve aynı Türkçe gloss yalnızca inceleme adayı üretir; gerçek eş anlamlı, yakın anlamlı, farklı register veya çeviri tercihi ayrımı iki dilli editörce yapılmalı.

## Yeni havuzun öğrenme sistemine bağlanması

`catalog.ts` dil havuzlarını `registerVocabularySenses` ile kaydediyor; her sense için kart, tanıma, yazılı hatırlama ve serbest kullanım görevleri türetiliyor. Havuz kimliği `sense.id + ".card"` biçiminde kararlı. Yerleştirme sonrası `selectPoolCards`, seviye/target, daha önce karşılaşılan sense/anlam, hedef ve beceri önceliği ile günlük bütçeye göre seçiyor. Öğrenme denemeleri, 24 saat sonraki ilk tekrar planı, yazılı tekrar sonucu ve eski yedeklerdeki kart ID'leri mevcut review akışına giriyor. Ek çalışma da aynı seçiciyi ek bütçeyle kullanıyor; vadesi gelmiş tekrar varsa yeni havuz seçimi erteleniyor.

İlgili hafif doğrulama başarılı: `npx vitest run tests/vocabulary-pool.test.ts tests/curriculum-inventory.test.ts` — **2 dosya, 11 test geçti**. Bu görevde tam Verify çalıştırılmadı.

Havuz içeriği şu an dil başına yalnızca dört öğe olduğundan yeni paketlerin seviye, domain ve POS çeşitliliği mevcut test kapsamının ötesinde ayrıca kontrol edilmeli. Yeni havuz paketleri bugün `catalog.ts` içinde açıkça import edilip `poolSenses` listesine ekleniyor; gelecekteki her pakette kart/sense ID'leri ve `assessmentRevision` sabit kalmalı. Raw Node yolunda da havuz import edilir; havuz dışındaki tarihî linked-sense manifestlerinin çalışma ortamına göre farklı kayıt edilmesi, sayım doğrulamasında göz önünde tutulmalı.

## Müfredat ve dil bilgisi boşlukları

### Mevcut planın oynanabilirliği

| Dil | Planlı kazanım | Oynanabilir | Açık plan hedefi |
|---|---:|---:|---:|
| İngilizce | 116 | 104 | 12 |
| Rusça | 109 | 100 | 9 |
| İspanyolca | 49 | 49 | 0 |

İngilizce açık hedefler: **A1** rutin, duygu; **A2** konut, çevrim içi uzlaşma; **B2** doğal aksanları izleme, prosodi; **C1** uzun ders/sunum dinleme ve akademik ses; **C2** mizah, gündelik bölgesel sesler, yaratıcı üslup ve prosodik nüans. Rusça açık hedefler: **B2** doğal çoklu konuşmacı dinleme ve ses/tutum; **C1** uzun sunum, akademik araştırma ve prosodi; **C2** aksan, nüans, çoklu ses ve prosodik nüans.

İspanyolcanın planında A1/A2'de 46 baseline kazanımı, B1'de yalnızca 3 ek audit hedefi var; B2, C1 ve C2 için planlı kazanım ya da ders yok. `languageAudit`'te İspanyolca A1/A2 gramer başlıkları ve altı B1 başlığı mevcut; B1 iletişim hacmi yine de yalnızca üç oynanabilir dersten oluşuyor. B2+ için kazanım grafiği, dil bilgisi ilerleyişi ve iletişim görevleri yeni ders gerektirir.

İngilizce ve Rusça açık hedefler; kaynak dinleme, konuşmacı/aksan ayrımı, prosodi, mizah, register ve uzun söylemde nüans gibi bütünleşik becerileri ölçüyor. Bağımsız kelime paketi terim ve deyim ekleyebilir, fakat bu hedeflerin öğretim, okuma/dinleme, aktarım ve üretim basamaklarının yerini alamaz. Buna karşılık market, seyahat, ev, hizmet, iş ve eğitim gibi mevcut kazanımların çevresindeki eksik adlar, fiiller ve kalıplar, yeni gramer kazanımı gerektirmiyorsa bağımsız havuzda karşılanabilir.

## 3.000 öğeye ölçekleme planı

### Aşamalı hedefler

Ortak CEFR bütçesi: **A1 450, A2 600, B1 600, B2 600, C1 450, C2 300** benzersiz lexical sense/dil. Her kilometre taşında sayım; exact tekrarları, biçimleri ve onaylanmamış anlam varyantlarını hariç tutmalı.

| Kilometre taşı | Her dil için toplam | Açıklama |
|---|---:|---|
| Mevcut başlangıç | EN 311 · RU 307 · ES 172 | Bu denetimde sayılan kapsam |
| İlk üretim dalgası sonrası | EN 911 · RU 907 · ES 772 | Dil başına +600, toplam +1.800 |
| Ara hedef 1 | 1.500 | İlk dalgadan sonra EN +589, RU +593, ES +728 |
| Ara hedef 2 | 2.250 | Her dile +750 |
| Hedef | 3.000 | Her dile +750 |

### İlk üretim dalgası — dil başına 600 yeni, tekrarsız sense

Bu büyüklük, bağımsız havuzu 4'ten 604'e çıkararak her dilde hedefin yaklaşık beşte birine yeni kapasite ekler. Seviye dağılımı mevcut açığı dengelemeye yöneliktir; her satırdaki sayı yeni lexical sense hedefidir.

| Dil | A1 | A2 | B1 | B2 | C1 | C2 | Yeni |
|---|---:|---:|---:|---:|---:|---:|---:|
| İngilizce | 150 | 150 | 75 | 75 | 75 | 75 | **600** |
| Rusça | 75 | 75 | 150 | 125 | 90 | 85 | **600** |
| İspanyolca | 90 | 90 | 150 | 130 | 80 | 60 | **600** |

Paketleri **50–100 sense** aralığında, seviye ve 1–2 yakın gündelik domain'e göre bölmek önerilir. İlk dalga dil başına yaklaşık 8 paket (toplam 24) eder; tek bir 600 öğelik dosya oluşturulmamalı. A1/A2 günlük ihtiyaçları, B1/B2 çalışma-eğitim-hizmet/seyahat ifadeleri ve C1/C2 register, collocation ve söylem bağlayıcıları kapsansın. İspanyolca B2+ havuz öğeleri leksik kapasite ekler; bunlar B2+ iletişim müfredatı varmış gibi sunulmamalı.

### Her dil için gerekli metadata

Her kayıtta stable sense/card ID, CEFR bandı, lemma, POS, anlam ayrımı, kısa bağlam ve doğal örnek, register/domain, collocation/valans, telaffuz, en az iki kaliteli collocation, tanıma/hatırlama/kullanım görevleri, distractor kalitesi, doğru alternatifler ve `assessmentRevision` bulunmalı. `forms` bir liste olarak değil biçim türüyle etiketlenmeli ve yeni kelime sayımına katılmamalı.

- **İngilizce:** isimlerde countability ve çoğul; fiillerde transitive/intransitive, phrasal verb particle/ayrılabilirlik, üçüncü tekil ve past/participle (özellikle irregular); sıfat-zarf biçimleri; UK/US yazım ve register varyantı.
- **Rusça:** sözlük biçimi ve vurgu; isim cinsiyeti, canlılık ve gerekli hâl tekil/çoğul; fiil görünüşü ve aspect pair, çekim kökü/ana biçimler; fiil/adjective + hâl/edat valansı; `ё` ve stress notasyonu.
- **İspanyolca:** isimde cinsiyet ve artikel/çoğul; fiilde mastar, kişi çekimi ve düzensiz kök, gerekli olduğunda pretérito/imperfecto/subjuntivo biçimleri; sıfat uyumu; clitic/zamir yeri ve edat valansı; bölgesel varyant ve aksan işareti.

### Günlük ve ekstra çalışma çeşitliliği

Üç görev türü (anlamı tanı, kapalı ipucuyla yazılı hatırla, yeni cümlede kullan) bağımsız kelime çalışma döngüsüne uygundur. 3.000 öğede tekrar kuyruğu bütün havuzdan aynı gün öğe sunmamalı: seviye, domain, POS ve yeni/hatırlanmış/ertelenmiş durumları dengeleyen seçki raporlanmalı. Hedef çeşitlilik: dil başına ilk 600'de en az 6 domain; her bandda tek bir POS'a yığılmama; tekrar edilen sense ve eşanlamlı yığılmasını editoryal ön incelemeden geçirme. `vocabularyLoad` günlük bütçe, due-review pressure, ekstra süre ve seen kayıtlarına göre sınırlar; havuz büyüdüğünde özellikle aynı gün seçiminde tüm kayıtları tarama ve sıralama ölçülmeli.

## Ders mi, bağımsız havuz mu?

- **Bağımsız havuz:** Yeni gramer hedefi veya bütünleşik iletişim senaryosu gerektirmeyen lexical derinlik; ör. günlük eşyalar, seyahat/hizmet adları, collocation, rutin iş/okul fiilleri, tekrar eden tema varyantları. Bunlar stable sense ve kaliteli kullanım göreviyle havuzdan eklenebilir.
- **Yeni ders:** Yeni CEFR kazanımı; yeni gramer/sözdizimi ilerleyişi; doğru seçimi bağlamda dinleme/okuma ve ardından üretme; rol, register, pragmatik veya uzun söylem görevi; ya da mevcut graph'ta açık bırakılmış kazanım. İngilizce/Rusça yukarıdaki açık hedefler ile İspanyolca B1 genişlemesi ve B2–C2'nin tamamı bu sınıftadır.
- **Bağlı kelime kartı:** Belirli bir derste kontrollü öğretim, ses veya beceri hedefi gerektiğinde ders kartı olmalı. Aynı lexical item havuza ve bir derse kopyalanmamalı; gerekiyorsa tek sense'e kararlı link verilerek tekrar kimliği korunmalı.

## 3.000 öğede doğrulama planı

Bu görevde çalıştırılmadı. İçerik hedefi yaklaştıkça ayrı doğrulama işi:

1. Her dilde 3.000 kayıtla schema, ID, `assessmentRevision`, cross-package exact lemma/POS/meaning ve olası synonym aday denetimi; biçim varyantlarının ayrı item sayılmadığını kontrol et.
2. Katalog kurulum zamanı ve bellek; ana JS ve gerçekten yayımlanan content chunk'larının raw/gzip boyutu; cold browser startup, JS heap ve service-worker ilk kurulum indirme/cache boyutu. Mevcut sistem eager katalog/paket yüklediği ve service worker yayımlanan asset'leri topluca cache'lediği için büyüme bütçesi belirle.
3. Yeni öğe seçimini 3.000'lik havuzda başlangıç/orta/ileri profil, prior exposure, ekstra çalışma ve skills/goals önceliğiyle ölç; aynı gün duplicate olmamasını doğrula.
4. Uzun dönem tekrar testinde 3.000 öğeden öğrenilmiş örneklem ve 100/500/1.000 vadesi geçmiş kart yükü kullan; `dailyPlan`, `dailyProgram`, seçki, review history ve skill profile gecikmesi/belleğini ölç. Günlük yeni kayıt sınırı, gecikmiş tekrarın adil seçimi ve tüm tarihî kayıtları tarama maliyeti için p50/p95 eşiği koy.
5. Eski backup'ları açma, yeni paketi append etme, eski kartların attempt/review/task ID'lerinin değişmediğini ve silinen/yeniden adlandırılan içeriğin eski kayıtları orphan bırakmadığını kontrol et.

**Karar:** Mevcut açıklar, kelime havuzu ile ders graph'ı ayrı hedeflerle büyütülmeli. İlk dalga dil başına 600 bağımsız ve editoryal olarak onaylanmış lexical sense önerir; aynı zamanda açık CEFR iletişim/gramer kazanımları için ayrı ders planı sürdürülmelidir. Bu belge sayı ve sıra önerisidir; içerik üretim izni veya yeni mimari kararı değildir.
