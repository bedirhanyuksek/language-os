# Language OS · Öğrenci deneyimi ve UI/UX planı

**İncelenen sürüm** `feature/mvp-onboarding-profile`, `92f2703`

**Kapsam** MVP-3D Görev 1 · Masaüstü ve mobil web

Bugünkü plan tek bir sonraki eylemi öne çıkarmalı. Müfredatı keşfetme işi mevcut yol haritasına, isteğe bağlı etkinlik seçimi Çalışma Merkezi’ne, kanıt ve geçmiş Gelişimim’e ait olmalı. Dört alan mevcut React ekranlarının sorumluluğunu netleştirerek oluşturulabilir.

## İnceleme ve ölçümler

Yerel uygulama Chromium’da 1440×900, 390×844 ve 360×800 boyutlarında çalıştırıldı. B1 başlangıç tahmini, B2 hedefi ve 15 dakikalık günlük hedefi olan sentetik İngilizce öğrenci yedeği geri yüklendi. Dört ana ekran arasında geçildi, kilitli bir konu arandı, Merkez’den ek kelime çalışması açıldı ve taslağa Plan üzerinden dönüldü. Hedef sonrası devam akışı ayrıca mevcut tarayıcı testiyle doğrulandı.

| Gözlem | 1440×900 | 390×844 | 360×800 |
|---|---:|---:|---:|
| Bugünkü plan, belge yüksekliği | ~12.500 px | ~21.400 px | ~22.200 px |
| Yol haritam, B1 açıkken belge yüksekliği | ~8.100 px | ~9.600 px | ~10.100 px |
| Bugünkü plan, etkileşimsiz ders satırı | 103 | 103 | 103 |
| Yol haritam, açık B1 bölümündeki konu başlığı | 32 | 32 | 32 |

Üç boyutta da yatay taşma görülmedi. 360×800’de menü 88 px yer kapladı ve planın ana düğmesi belgenin yaklaşık 827. pikselinde başladı. Bu konumda sayfa en üstteyken düğme için kaydırma gerekiyor. Bazı menü geçişleri odağı ana içeriğe taşırken üst menüyü görünümden çıkardı. 390 px’de beceri özetleri yaklaşık 171 px genişliğinde iki sütuna bölündü. Uzun durum metinleri sık satır kırdı. Ölçüler sentetik kayıt ve seçilen etkinliğe bağlı. İnceleme Chromium emülasyonunu kapsıyor. Fiziksel cihaz, Safari, ekran okuyucu ve kullanıcı araştırması yapılmadı.

## Mevcut ekranlar ve yolculuk

| Ekran veya geçiş | Mevcut davranış ve kod |
|---|---|
| Profil → başlangıç taraması | Dil, hedef, süre ve öncelikler seçilir. Tarama tamamlanır, ertelenir veya sürdürülür. Yeni ve eski tarama biçimleri günlük sisteme bağlanır. [App](../src/features/App.tsx) · [ProfileForm](../src/features/ProfileForm.tsx) · [PlacementView](../src/features/PlacementView.tsx) |
| Plan → etkinlik → sonuç | Adaptif iş ve gerekçesi görünür. Ders, onarım, kelime, tekrar ve konuşma aynı başlatıcıdan açılır. Sonuç ekranları çoğunlukla Plan’a döner. [Dashboard ve sonuçlar](../src/features/StudyViews.tsx) · [dailyProgram](../src/domain/daily-program.ts) · [App](../src/features/App.tsx) |
| Yol haritam | Seviyeler katlanır. Şu anki ders, tahmini rota, ders durumları ve ön koşullar gösterilir. Konu ve ders satırları bilgi amaçlıdır. [RoadmapView](../src/features/RoadmapView.tsx) · [buildRoadmap](../src/domain/roadmap.ts) |
| Çalışma Merkezi | Öneri, beceri ve konu görünümleri vardır. Konu seviye, grup ve aramayla filtrelenir. Sayfada altı kart gösterilir. 5/10/15/30 dk bütçeyle, günlük hedefin durumundan bağımsız ek çalışma seçilebilir. [StudyCenter](../src/features/StudyCenter.tsx) · [buildStudyCenter](../src/domain/study-center.ts) |
| Beceri profili | Hedef, seçilen öncelikler, altı beceride son örnekler, başlangıç aralığı ve kaynaklar gösterilir. Günlük işi başlatma, taramayı yenileme ve ayarlara gitme eylemleri de burada bulunur. [SkillProfile](../src/features/StudyViews.tsx) · [skillProfile](../src/domain/skill-profile.ts) |
| Taslağa dönme ve hedef sonrası devam | Plan en son geçerli taslağı yukarıda gösterir. Hedef tamamlandığında uygun ek etkinlik doğrudan açılır. Merkez ve hedef sonrası devam aynı oturum ve kayıt altyapısını kullanır. [App](../src/features/App.tsx) · [StudySession](../src/features/StudySession.tsx) |

## Sorunlar ve kod karşılıkları

| Öncelik | Bulgu | Neden ve etkisi |
|---|---|---|
| P0 | Bugünkü plan müfredat listesine dönüşüyor. | `Dashboard` altındaki `Curriculum`, çoğu dersi statik satır olarak basıyor. “Başlanabilir” satırında da açma eylemi yok. Sonraki öğrenme adımı ile katalog tarama aynı kaydırma alanında kalıyor. [StudyViews](../src/features/StudyViews.tsx) |
| P0 | Yol haritası konuyu bulduruyor, çalışmaya geçiş sunmuyor. | `buildRoadmap` çoğu kazanımı tek derse karşılık gelen bir konu olarak kuruyor. Bir seviye açıldığında bütün alt başlıklar birlikte gösteriliyor. “Sıradaki ders” katalog sırasından gelebiliyor ve kilitli olabiliyor. Plan ve Merkez ayrıca hedef, başlangıç rotası ve bütçe kontrolleri uyguluyor. [RoadmapView](../src/features/RoadmapView.tsx) · [buildRoadmap](../src/domain/roadmap.ts) · [studyRouteAccess](../src/domain/progress.ts) |
| P0 | Mobilde ana eylem aşağıda kalıyor. | Numaralı menü dar ekranda satır sarıyor, `plan-cover` dekoratif harf için 180 px alt boşluk ayırıyor. `go` kaydırmayı sıfırladıktan sonra ana içeriğe odaklanıyor. Gözlenen bazı geçişlerde bu odak hareketi menüyü görünümden çıkardı. [style.css](../src/style.css) · [App](../src/features/App.tsx) |
| P1 | Merkez’e dönünce önceki seçimi yeniden kurmak gerekiyor. | Bütçe `App`’te kalıyor. Görünüm, filtre ve sayfa `StudyCenter` yeniden bağlandığında sıfırlanıyor. Etkinlikte “Ek çalışma” etiketi var, sonuçtan dönüş ise çoğunlukla Plan’a çıkıyor. [App](../src/features/App.tsx) · [StudyCenter](../src/features/StudyCenter.tsx) |
| P1 | Önerinin gerekçesi her zaman belirli bir ihtiyacı adlandırmıyor. | Plan gerekçeyi ve koşullu adımları gösteriyor. Merkez tekrar vadesini, son hataları, beceri önceliğini ve ders durumunu kullanıyor. Bazı kartlarda “Bu beceride destek” ifadesi beceriyi adlandırmıyor. Boş durumda süre ile ön koşul birlikte anılıyor. [Dashboard](../src/features/StudyViews.tsx) · [buildStudyCenter](../src/domain/study-center.ts) |
| P1 | Ders tamamlanması ve tekrar gereksinimi aynı ekranda ayırt edilmiyor. | Yol haritası `ready` ve `retained` durumlarını “tamamlandı” olarak birleştiriyor. “Önce” satırı bütün ders ön koşullarını listeliyor. Merkez eksik ön koşulu daha ayrıntılı gösteriyor. Beceri profilindeki tekrar satırı yalnız ders kartlarını taradığı için bağımsız havuz kartının adını bulamıyor. [buildRoadmap](../src/domain/roadmap.ts) · [StudyCenter](../src/features/StudyCenter.tsx) · [SkillProfile](../src/features/StudyViews.tsx) |
| P1 | Altı beceri ve geçmiş tek bakışta anlaşılmıyor. | Rota ve başlangıç kanıtı beceri özetlerinden önce geliyor. Özet ve açılır bölümlerde benzer kanıt durumları tekrar ediliyor. Plan yalnız son üç etkinliği, Merkez yalnız ek çalışma geçmişini gösteriyor. Buna karşılık yardım koşulu ve kanıtın kaynağı ayrıntıda değerli. [Dashboard ve SkillProfile](../src/features/StudyViews.tsx) · [StudyCenter](../src/features/StudyCenter.tsx) |

## Önerilen bilgi mimarisi

| Alan | Kullanıcının sorusu | Mevcut ekranla karşılığı |
|---|---|---|
| **Bugün** | Şimdi ne yapacağım? | `home` ve `Dashboard`. Geçerli taslak varsa “Kaldığın yerden devam et”. Diğer durumda günlük iş, hedef tamamlandığında uygun devam işi birincil eylem olur. Vadesi gelen tekrarlar ve günlük hedef süresi üstte kısaca görünür. Plan sırası, koşullu adımlar, ölçülen süre ve ek çalışma ayrıntısı aşağıda açılır. |
| **Öğrenme Yolum** | Rotada neredeyim ve ne açılabilir? | `roadmap`. Ortak dil seçici → seviye → konu grubu → ders. Varsayılan seviye günlük dersin bandı, o yoksa rotada erişilebilir ilk band. Bir seviye seçildiğinde grup başlıkları gösterilir, yalnız açılan grubun dersleri listelenir. “Bugünkü çalışmayı aç” Bugün’e, “Bu konuda çalış” Merkez’e seçili ders kimliğiyle götürür. |
| **Çalışma Merkezi** | Şimdi kendi seçtiğim neyi çalışabilirim? | `center`. Öneri, beceri ve konu görünümleri ile süre seçimi korunur. Kart etkinliği ve gerekçeyi adlandırır. Destek gerekçesinde beceri veya mevcut onarım konusu görünür. Yol’dan gelindiğinde ilgili ders hazır açılır. Boş durumda bilinen neden ve varsa geçerli alternatif sunulur. |
| **Gelişimim** | Hangi beceride hangi ilerleme gözlendi? | `skills`. Altı beceri özeti önce gelir. Son kanıt, varsa yardım koşulu ve sonraki ihtiyaç kartta görünür. Tarama sonuçları ve kaynaklar açılır ayrıntıda kalır. Ortak geçmiş, mevcut `state.activity` üzerinden günlük ve ekstra etiketleriyle sunulabilir. |

Ayarlar yardımcı menüde, dil seçici ortak üst çubukta kalır. Yeni ekran tipi veya yönlendirme kütüphanesi gerekmiyor. Menü ilgili bölümde `aria-current="page"`, seçili yol satırı `aria-current="step"` kullanmayı sürdürür. Etkinlik başlığı altında “Bugünkü çalışma” veya “Ek çalışma” bağlamı görünür. Merkez’den başlayan çalışmanın sonucundan aynı seçime geri dönülebilir, Bugün’e geçiş de erişilebilir kalır.

### Durum ve öneri kuralları

- **Bugünkü iş** güncel `dailyProgram.current` veya geçerli taslaktan gelir. Katalogdaki ders “Rotada sırada” olarak gösterilebilir. Açma kararı her zaman güncel rota ve ön koşul verisinden gelir.
- **Başlanabilir / Devam ediyor** açılabilen ya da geçerli taslağı veya yarım adımı olan içeriği belirtir. Hedef üstü, başlangıç rotası dışında ve ön koşul bekleyen dersler ayrı metinlerle gösterilir.
- **Kazanım kontrolü tamam / Gecikmeli aktarım gözlendi** sırasıyla `ready` ve `retained` sinyallerini kullanır. **Tekrar zamanı gelmedi / Tekrar zamanı geldi** ek iş durumudur. Kelimelerde `dueCards` ve `vocabularyIndex`, gecikmeli ders kontrolünde mevcut pedagoji zaman kuralları kullanılır.
- **Henüz ölçülmedi**, inceleme bekleyen açık yanıt ve doğrulanmış örnek Gelişimim’de ayrılır. Öğrencinin öz tahmini ve hedefi ayrı kalır. Yalnız mevcut kanıtla desteklenen bant ve güven düzeyi gösterilir.

### Masaüstü ve mobil akış

- **Masaüstü:** Üst menüde dört alan. Bugün’de birincil eylem ve günlük özet aynı görsel alanda. Öğrenme Yolum’da seviye ve grup seçimi solda, ilgili dersler sağda gösterilebilir. Merkez’in mevcut duyarlı kart ızgarası kullanılır.
- **Mobil:** Kısa etiketli iki satırda dört erişilebilir menü düğmesi. Bugün’de kısa başlık → birincil eylem → açılabilir plan ayrıntısı. Yol’da her aşamada tek seçim, alt adımda açık bir “Seviyelere dön” veya “Gruplara dön” eylemi. Dar ekranda metinli beceri kartları tek sütunda. Klavye açıldığında etkinlik yanıtı ve kaydetme düğmesi erişilebilir kalır.

## İlk geliştirme dalgası

1. **Bugün’ü kısalt ve kabuğu düzenle.** Mevcut menü girişlerini yeni başlıklarla hizala. Uzun `Curriculum` listesini Bugün’den çıkar ve Öğrenme Yolum bağlantısını ekle. Günlük iş ile geçerli taslağı tek eylem önceliğinde göster. Öneri gerekçesi ve hedef sonrası devam korunur. Mobil kapak ve menüdeki dekoratif boşluğu küçült. Ana içeriğe odaklanırken `focus({ preventScroll: true })` seçeneğini klavyeyle doğrula.
2. **Yol ve Merkez arasında seçili dersle geçiş kur.** `RoadmapView` seviye özetleri ile `buildRoadmap` ilerleme verisini kullan. Merkez’in konu gruplamasını iki yüzeyde paylaş, kazanım açıklamasını ders detayına al. Yalnız açılmış ders grubunu göster, uzun gruplarda mevcut altı kart sınırından yararlan. `studyRouteAccess` ve Merkez’in uygunluk hesabını kullan. Merkez seçimini dil profiline bağlı React durumunda tut ve Merkez kaynaklı sonuçtan dönünce geri yükle.
3. **Beceri özetini öne al.** `SkillProfile` ve `skillProfile` ile altı kartı ilk görünümde göster. Ayrıntılar mevcut bölümlerde kalır. Bekleyen bağımsız kelime kartlarının adını `vocabularyIndex` üzerinden çöz. Ortak geçmiş ve haftalık tahmin sunumunun yeniden tasarımı sonraki UI adımına kalabilir.

`StudySession`, `LessonStudy`, `PedagogyView`, `ExerciseForm` ve mevcut sonuç bileşenleri yeniden kullanılır. Başlatma `App.start` ve mevcut görev tanımından geçer. Merkez çalışmaları `extraOrigin`, `extraDay` ve `extraBudget` bilgisini taşımayı sürdürür. Gezinme ve filtre seçimi öğrenme kaydına yazılmaz. Ders, kart, egzersiz ve taslak kimlikleri ile içerik revizyonu korunur.

## Uygulama dalgasının kabul testleri

| Kontrol | Geçiş ölçütü |
|---|---|
| İlk görünüm | 1440×900, 390×844 ve 360×800’de yatay taşma yok. 360×800’de temiz Bugün yüklemesinde birincil eylem kaydırmadan görünür. Bugün’de tam katalog satırı bulunmaz. Menü ve eylemler klavye ve dokunmayla erişilir. |
| Yol ve erişim | EN B1→B2, RU A1→A2 ve ES A1→A2’de dil → seviye → grup → ders çalışır. Kapalı grupların dersleri görünmez. Kilit nedeni doğru ve başlatma eylemi uygun içerikte görünür. Günlük aday bir tekrar olduğunda katalog sırasındaki ders ana iş diye gösterilmez. |
| Günlük plan | Sabit tarih, profil, cevap ve katalog için görev kimlikleri, sırası, tahmini süre ve tekrar önceliği UI değişikliği öncesiyle eşleşir. Hedef sonrası devam ve hedef bitmeden Merkez’den çalışma ek süre olarak işlenir. Günlük hedef süresi ve ölçülen etkin süre ayrı kalır. |
| Taslak ve gezinme | Yarım kalan günlük ders, Merkez kaynaklı kelime ve hedef sonrası etkinlik yenileme sonrasında aynı adım, yanıt ve desteklerle açılır. Merkez’e dönünce beceri veya konu seçimi ve süre korunur. Dil geçişinde ilgili dilin kayıtları yüklenir. Menü ve filtre işlemleri yeni deneme veya çalışma kaydı oluşturmaz. |
| Vade, ön koşul ve kanıt | Kilitli görev açılamaz. Gecikmeli kontrol 24 saatin bir milisaniye öncesinde kapalıdır ve vadesinde mevcut sıra kurallarıyla açılır. Aynı etkinlik ikinci tamamlanma üretmez. İncelenmemiş yanıt, yardımlı örnek ve puanlanmayan metin provası bağımsız yeterlilik sayılmaz. |
| Eski veri | Sentetik v1–v5 yedekleri geri yüklenir. Önceki denemeler, ustalık kanıtları, tekrar vadeleri ve açık taslak içerik anahtarı aynı kalır. |

Bu incelemede üç ölçüm senaryosu ve mevcut sekiz kısa masaüstü/mobil test geçti. Kabul tablosu önerilen UI değişikliğinin sonraki uygulamada doğrulanması içindir. [Yol haritası](../tests/e2e/roadmap.spec.ts) · [Çalışma Merkezi](../tests/e2e/study-center.spec.ts) · [Günlük hedef sonrası devam](../tests/e2e/adaptive-daily-target.spec.ts) · [Oturum sürekliliği](../tests/e2e/session-continuity.spec.ts)
