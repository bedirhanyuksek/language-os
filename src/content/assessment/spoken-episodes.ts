const episodes = [
  { lessonId: 'en.weekend-compromise', sourceId: 'en.weekend-compromise.listen-compromise.v1',
    voiceId: 'en.weekend-compromise.voice.after-listening.v1', checkId: 'en.weekend-compromise.voice.indoor-fallback.v1',
    coachFacts: 'Sal leaves work at 7. The outdoor film starts at 6:30. Jo’s last bus is at 10. The park film ends at 10:15. The station film runs from 8 to 9:45, with a five-minute walk to the bus stop. Seat availability is unknown.',
    handoff: 'İşten çıkış ve son otobüs kısıtlarını arkadaşına kendi sözlerinle aktar. Uygun bir karşı teklif sun ve arkadaşının vereceği yeni bilgiye göre değiştir.' },
  { lessonId: 'en.clarify', sourceId: 'en.clarify.listen-voa-plan-b.v1',
    voiceId: 'en.clarify.voice.after-listening.v1', checkId: 'en.clarify.voice.pickup-change.v1',
    coachFacts: 'Anna is downtown without money. Marsha cannot come in person because she has a presentation in one hour.',
    handoff: 'Marsha’ya durumunu anlat. Onun neden gelemeyeceğini hesaba kat, yapabileceği başka bir yardımı iste ve eksik ayrıntıyı sor.' },
  { lessonId: 'ru.order', sourceId: 'ru.order.listen-cafe.v1',
    voiceId: 'ru.order.voice.after-listening.v1', checkId: 'ru.order.voice.station-cafe.v1',
    coachFacts: 'The original order is tea, at 80 rubles. The customer has 100 rubles.',
    handoff: 'Rusça sipariş ver ve duyduğun fiyatı teyit et. Kasiyerin sonraki sözü anlaşılmazsa tekrar söylemesini iste.' },
] as const

export const episodeForSource = (sourceId: string) => episodes.find((entry) => entry.sourceId === sourceId)
export const episodeForVoice = (taskId?: string) => episodes.find((entry) => entry.voiceId === taskId || entry.checkId === taskId)
export const episodeForLesson = (lessonId: string) => episodes.find((entry) => entry.lessonId === lessonId)
