export const teachingPaths: Readonly<Record<string, { focus: string; transfer: string; delayed: string }>> = {
  'en.return-process': {
    focus: 'Bir süreçte yapılan işlemi ve işlemi yapan kişiyi birbirinden ayır.',
    transfer: 'Yeni süreçte mesajın odağını belirle, sonra cümleyi yardım açmadan kur.',
    delayed: 'Başka bir süreçte neyin düzenli olarak yapıldığını hatırla ve ifade et.',
  },
  'en.weekend-compromise': {
    focus: 'İki kişinin farklı ihtiyaçlarını fark et ve ortak bir öneri kur.',
    transfer: 'Yeni koşullarda iki tarafın da kabul edebileceği bir öneri kur.',
    delayed: 'Yeni bir anlaşmazlıkta ihtiyaçları bir araya getiren bir yanıt ver.',
  },
  'en.schedule-uncertainty': {
    focus: 'Olası bir gecikmeyi bildir, önceden yapılacak hazırlığı ve gecikme olursa atılacak adımı ayır.',
    transfer: 'Yeni bir ekip durumunda ihtimali ve hangi eylemin ne zaman yapılacağını kendin ifade et.',
    delayed: 'Başka bir aksaklık ihtimalinde hazırlık ve koşula bağlı adım arasındaki farkı hatırla.',
  },
  'ru.home': {
    focus: 'Önce eşyanın yerini seç, sonra “nerede?” sorusuna uygun edat ve isim sonunu kullan.',
    transfer: 'Farklı eşya ve yerlerle nerede olduğunu yardımsız söyle.',
    delayed: 'Yeni bir odada eşyanın yerini doğru edat ve isim sonuyla bildir.',
  },
  'ru.cyrillic': {
    focus: 'Gördüğün harfi tanı, sesini hatırla ve bir sözcükte kullan.',
    transfer: 'Harflerin sesini yeni bir sözcükte eşleştir.',
    delayed: 'Gördüğün yeni örnekte ses sırasını hatırla.',
  },
  'ru.weekend': {
    focus: 'Hafta sonu hakkında konuşurken zamanı ve eylemi birbirine bağla.',
    transfer: 'Farklı bir hafta sonu durumunda kimin ne yaptığını belirt.',
    delayed: 'Yeni bir geçmiş olayda zamanı ve eylemi birlikte ifade et.',
  },
  'es.saludos': {
    focus: 'Karşındaki kişiye göre uygun selamı ve kendini tanıtma biçimini seç.',
    transfer: 'Yeni karşılaşmada bir örneğe bakmadan selamlaş ve kendini tanıt.',
    delayed: 'Farklı bir karşılaşmada uygun selamı ve tanışma biçimini hatırla.',
  },
  'es.cafe': {
    focus: 'Ürünü, eklenen veya çıkarılan malzemeyi ve hesabı ayrı ayrı ifade et.',
    transfer: 'Yeni bir siparişte içeceği doğru artikel ile iste ve malzeme tercihini ekle.',
    delayed: 'Başka bir kafede ürün, tercih ve hesap isteme kalıplarını hatırla.',
  },
  'es.direcciones': {
    focus: 'Bir yerin konumunu ve oraya gitmek için izlenecek adımı ayır.',
    transfer: 'Yeni bir konumda muhatabın izlemesi gereken yönü belirt.',
    delayed: 'Yeni bir güzergâhta konumu ve doğru yönü yeniden hatırla.',
  },
}
