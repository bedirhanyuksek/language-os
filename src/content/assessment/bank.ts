import type { CEFRLevel, Language, Skill } from '../../domain/model'
import type { Exercise } from '../schema'

export const assessmentBankVersion = 2
export type Route = 'en-start' | 'en-a2' | 'en-b1' | 'en-advanced' | 'ru-start' | 'ru-a2' | 'ru-advanced' | 'es-start' | 'es-medium'
type Level = Extract<CEFRLevel, 'A1' | 'A2' | 'B1' | 'B2' | 'C1'>
export type AssessmentItem = {
  route: Route
  band: Level
  family: string
  focus: string
  stage: 'mini' | 'followup'
  lesson: string
  skill: Skill
  id: string
  exercise?: Extract<Exercise, { kind: 'single' | 'fill' | 'short' | 'open' }>
  passage?: string
  transcript?: string
  spokenPrompt?: string
}

function question(route: Route, band: Level, stage: AssessmentItem['stage'], id: string, family: string, focus: string,
  lesson: string, skill: Skill, prompt: string, options: [string, string, string], correct: 0 | 1 | 2,
  material?: Pick<AssessmentItem, 'passage' | 'transcript'> & { explanation?: string }): AssessmentItem {
  const { explanation = focus, ...source } = material ?? {}
  return { route, band, family, focus, stage, lesson, skill, id,
    exercise: { id, kind: 'single', skill, prompt, options, accepted: options[correct], explanation }, ...source }
}

function recall(route: Route, band: Level, stage: AssessmentItem['stage'], id: string, family: string,
  focus: string, lesson: string, skill: Skill, prompt: string, accepted: string[], explanation = focus): AssessmentItem {
  return { route, band, stage, id, family, focus, lesson, skill,
    exercise: { id, kind: 'short', skill, prompt, accepted, explanation } }
}

function production(route: Route, band: Level, id: string, lesson: string, prompt: string): AssessmentItem[] {
  return [
    { route, band, stage: 'followup', id: `${id}.write`, family: 'writing', focus: 'Yeni durumda açık yazı', lesson, skill: 'writing',
      exercise: { id: `${id}.write`, kind: 'open', skill: 'writing', prompt, sample: 'İnceleme bekleyen yazı.', explanation: 'Yazı örneği inceleme bekliyor.' } },
    { route, band, stage: 'followup', id: `${id}.speak`, family: 'speaking', focus: 'Takip sorusuyla isteğe bağlı sözlü örnek',
      lesson, skill: 'speaking', spokenPrompt: route.startsWith('ru-') ? 'Yeni birine adını söyle ve adını sor. Sana nerede yaşadığını sorarsa örnek cümleye bakmadan yanıtla.' :
        route === 'en-advanced' ? 'Bir pilotun neden hemen genişletilmemesi gerektiğini sözlü açıkla. Muhatap kanıtın yetersizliğini sorarsa yanıtla.' :
          'Daha önce yaptığın bir işi sesli anlat. Birisi “When did that happen?” diye sorarsa örnek cümleye bakmadan yanıtla.' },
  ]
}

const englishBeginner = [
  question('en-start', 'A1', 'mini', 'en.assess.start.g1', 'basic-forms', 'Tanışmada kişi ve fiil', 'en.identity', 'grammar',
    'My name ___ Jess.', ['are', 'is', 'am'], 1),
  question('en-start', 'A1', 'mini', 'en.assess.start.r1', 'basic-reading', 'Kısa mesajda yer', 'en.identity', 'reading',
    'Where will Pat wait?', ['Outside the library', 'At the station', 'Inside the café'], 0,
    { passage: 'Hi Sam. The café is closed. I’m at the library. I’ll wait outside. Pat' }),
  question('en-start', 'A1', 'mini', 'en.assess.start.r2', 'basic-reading-detail', 'Farklı kısa mesajda zaman', 'en.identity', 'reading',
    'When will Lee call?', ['This evening', 'Tomorrow morning', 'At lunchtime'], 0,
    { passage: 'Hi Jo. I am at work now. I will call you this evening. Lee' }),
  question('en-start', 'A1', 'mini', 'en.assess.start.vr1', 'basic-places', 'Gündelik yer sözcüğünü tanıma', 'en.identity', 'vocabulary',
    'Which place do people use to borrow books?', ['A library', 'A station', 'A kitchen'], 0),
  recall('en-start', 'A1', 'mini', 'en.assess.start.gp1', 'basic-forms', 'Kişi ve fiil uyumunu kurma', 'en.identity', 'grammar',
    'Complete the sentence: “My friend ___ in Ankara.” Use one word.', ['lives']),
  recall('en-start', 'A1', 'mini', 'en.assess.start.vp1', 'basic-places', 'Gündelik yer sözcüğünü hatırlama', 'en.identity', 'vocabulary',
    'Write the English word for a place where people borrow books.', ['library']),
  recall('en-start', 'A1', 'followup', 'en.assess.start.v1', 'basic-places', 'Yer adını hatırlama', 'en.identity', 'vocabulary',
    'İnsanların tren beklediği yeri bir İngilizce sözcükle yaz.', ['station']),
  ...production('en-start', 'A1', 'en.assess.start', 'en.identity', 'Yeni sınıf arkadaşına adını ve yaşadığın şehri söyleyen iki kısa İngilizce cümle yaz.'),
]

const englishIntermediate = [
  question('en-b1', 'B1', 'mini', 'en.assess.b1.g1', 'time-reference', 'Bitmiş zaman ve deneyim ayrımı', 'en.experience', 'grammar',
    'The interview was last Tuesday. Which message fits the timing?', ['I have met the manager last Tuesday.', 'I meet the manager last Tuesday.', 'I met the manager last Tuesday.'], 2),
  recall('en-b1', 'B1', 'mini', 'en.assess.b1.v1', 'work-collocations', 'İş deneyiminde kalıp hatırlama', 'en.experience', 'vocabulary',
    'Bir sunum yaptığını söyle. I ___ a presentation yesterday. Boşluğa tek fiil yaz.', ['gave', 'delivered', 'did', 'made']),
  question('en-b1', 'B1', 'mini', 'en.assess.b1.l1', 'message-purpose', 'Sözlü mesajın ana amacı', 'en.experience', 'listening',
    'Why is Alex calling?', ['To change the collection time', 'To ask for a refund', 'To cancel the order'], 0,
    { transcript: 'Hi, this is Alex from the cycle shop. Your bike is ready. The shop opens at nine tomorrow, but the mechanic wants to check the brakes once more. Could you pick it up after lunch instead? There is no extra charge.' }),
  question('en-b1', 'B1', 'mini', 'en.assess.b1.r1', 'practical-reading', 'Duyuruda eylem ve ayrıntı', 'en.experience', 'reading',
    'What must a volunteer who cannot come on Thursday do?', ['Pay for the session', 'Reply before Wednesday evening', 'Turn up without booking'], 1,
    { passage: 'Volunteer notice. Thursday’s induction is now in Room 4. Bring your ID. If you cannot attend, email us by 6 p.m. on Wednesday so that we can offer your place to someone else.' }),
  question('en-b1', 'A2', 'mini', 'en.assess.b1.r-foundation', 'practical-reading', 'Kısa mesajda yer değişikliği', 'en.experience', 'reading',
    'Where will Eva wait for Dan?', ['By the café', 'At the bus stop', 'Inside the station'], 0,
    { passage: 'Dan, the bus stop is busy today. Let’s meet by the café across the road at six. I’ll wait there. Eva' }),
  question('en-b1', 'B1', 'mini', 'en.assess.b1.vr1', 'work-collocations', 'İş kalıbını bağlamda tanıma', 'en.experience', 'vocabulary',
    '“Mia takes minutes at the monthly meeting.” What does Mia do?', ['Checks how long each person speaks', 'Keeps the written record of the meeting', 'Arrives several minutes early'], 1),
  recall('en-b1', 'B1', 'mini', 'en.assess.b1.gp1', 'time-reference', 'Bağımsız geçmiş zaman üretimi', 'en.experience', 'grammar',
    'Complete: “Last year, I ___ for a local charity.” (work)', ['worked']),
  question('en-b1', 'B1', 'mini', 'en.assess.b1.r3', 'practical-reading-detail', 'Farklı kısa kayıtta eylemi bulma', 'en.experience', 'reading',
    'Where should visitors leave a parcel?', ['At the front desk', 'In the meeting room', 'Outside the building'], 0,
    { passage: 'The reception desk closes at five. Visitors arriving later should leave parcels in the secure box beside the main entrance.' }),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.g3', 'time-reference', 'Yeni bağlamda zaman gönderimi', 'en.experience', 'grammar',
    'The exhibition ended in April. Which sentence gives a finished event in its own time?', ['I helped at the exhibition in March.', 'I have helped at the exhibition in March.', 'I am helping at the exhibition last March.'], 0),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.g4', 'time-reference', 'Bağımsız bir soruda zaman gönderimi', 'en.experience', 'grammar',
    'Yesterday’s ferry was cancelled. Which update fits that finished event?', ['They have booked a bus yesterday.', 'They booked a bus yesterday.', 'They are booking a bus yesterday.'], 1),
  recall('en-b1', 'B1', 'followup', 'en.assess.b1.g2', 'experience-construction', 'Tarihi belirtilmeyen deneyimi kurma', 'en.experience', 'grammar',
    'Write the verb group for a current interview: (work) “Before this interview, I ___ with customers in two countries.” Use the present perfect.', ['have worked']),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.v2', 'work-meaning', 'Kalıbı farklı iş bağlamında ayırt etme', 'en.experience', 'vocabulary',
    'A note says “Mia takes minutes at the monthly meeting.” What does Mia do?', ['Checks how long each person speaks', 'Keeps the written record of the meeting', 'Arrives several minutes early'], 1),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.l2', 'message-purpose', 'Yeni sesli mesajın ana amacı', 'en.experience', 'listening',
    'What does the speaker want listeners to do?', ['Pay at the front desk', 'Leave their bags outside', 'Use another entrance'], 2,
    { transcript: 'A quick message for anyone coming to the rehearsal. The main doors are locked while the floor is being repaired. Walk around to the entrance beside the car park. We are starting at the usual time, and you can leave your bag in the hall as normal.' }),
  question('en-b1', 'B2', 'followup', 'en.assess.b1.l3', 'message-purpose', 'Dolaylı talep ve koşulu ayırma', 'en.experience', 'listening',
    'What does Priya want the team to decide today?', ['Whether to move every appointment now', 'Who can cover the existing afternoon sessions', 'Whether to cancel the afternoon programme'], 1,
    { transcript: 'The survey makes a good case for morning appointments, but changing the whole timetable this week would leave nobody at the afternoon desk. Before we move anything, could we settle who is able to keep that desk open? We can come back to the proposed change on Friday.' }),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.r2', 'cause-inference', 'Kısa iş kaydında neden çıkarımı', 'en.experience', 'reading',
    'Why is the mentor likely to miss the first session?', ['She needs a new ticket.', 'The session was cancelled.', 'She won’t be able to enter the building in time.'], 2,
    { passage: '9.00 First session, Room B. 9.15 Security desk opens. The mentor’s pass expired yesterday. Staff cannot issue a temporary pass before the security desk opens.' }),
  ...production('en-b1', 'B1', 'en.assess.b1', 'en.experience', 'Yeni bir gönüllü koordinatörüne, daha önce yaptığın bir işi ve ne zaman gerçekleşen bir ayrıntıyı anlatan 3–4 İngilizce cümle yaz.'),
]

const englishAdvanced = [
  question('en-advanced', 'B2', 'mini', 'en.assess.adv.r1', 'source-limits', 'İki kaynakta çıkarımın sınırı', 'en.evidence', 'reading',
    'Which conclusion is best supported?', ['Noise caused fewer complaints.', 'Noise was measured more accurately after May.', 'The decline in written complaints does not identify what happened to noise.'], 2,
    { passage: 'They recorded 14 fewer written complaints after May. The site manager credits the barrier. The community liaison notes that the online form was unavailable on four weekends after May and noise levels were not measured at the site.' }),
  question('en-advanced', 'B2', 'mini', 'en.assess.adv.g1', 'qualification', 'Kip ve kanıtın kesinlik düzeyi', 'en.evidence', 'grammar',
    'Low response makes the result uncertain. Choose the conclusion that preserves this limitation.', ['The result must reflect everyone’s experience.', 'The result may reflect the views of those who responded.', 'The result would have reflected no one’s experience.'], 1),
  question('en-advanced', 'B2', 'mini', 'en.assess.adv.v1', 'precision', 'Bağlamda iddia kalıbı', 'en.evidence', 'vocabulary',
    '“The findings warrant a closer look” suggests that the findings…', ['justify more investigation', 'make the decision final', 'reproduce another study'], 0),
  question('en-advanced', 'B2', 'mini', 'en.assess.adv.l1', 'speaker-stance', 'Konuşmacının çekincesi', 'en.evidence', 'listening',
    'What makes the speaker reluctant to endorse the recommendation?', ['The team reviewed too many sites.', 'The review did not include overnight cases.', 'The analyst made no recommendation.'], 1,
    { transcript: 'The analyst has suggested extending the trial. I can see why: the two sites reported shorter waits. What worries me is that the review stops at six in the evening. We don’t know what happens overnight. I’m happy to keep the trial running while we collect that information, but I wouldn’t extend it yet.' }),
  question('en-advanced', 'B2', 'followup', 'en.assess.adv.r2', 'source-limits', 'Başka kaynakta örneklem sınırı', 'en.evidence', 'reading',
    'Which comparison is justified?', ['Ratings rose for all students.', 'Ratings rose among the survey respondents.', 'The workshop caused students to complete more courses.'], 1,
    { passage: 'The subject committee reports higher satisfaction after introducing workshops. The survey appendix says the first sample included all tutorial groups. For the second survey, only students who attended a workshop received an invitation. The report does not give completion figures.' }),
  question('en-advanced', 'B2', 'followup', 'en.assess.adv.r4', 'source-limits', 'Bağımsız bir metinde nedensellik sınırı', 'en.evidence', 'reading',
    'What can readers infer about the new poster?', ['It might have helped, but the report cannot separate its effect from the discount.', 'The poster lowered the ticket price.', 'The discount left ticket sales unchanged.'], 0,
    { passage: 'An arts centre says attendance rose after a new poster campaign. Its box office reports that a weekday discount began in the same week. The centre collected no attendance data for a venue with only one of these changes.' }),
  question('en-advanced', 'C1', 'followup', 'en.assess.adv.r3', 'source-limits', 'Çelişen veri ve ikinci açıklama', 'en.evidence', 'reading',
    'Which distinction best reconciles the two sources?', ['The authors disagree on whether telephone support existed.', 'The survey and the audit measured the same households.', 'Take-up among invited households can rise while overall access falls.'], 2,
    { passage: 'The evaluation cites a rise from 30 to 41 percent in take-up among households invited to apply. A parallel audit finds that two districts stopped sending invitations after the pilot started and that applications submitted by telephone were excluded. Both teams used accurate denominators for the questions they asked.' }),
  question('en-advanced', 'B2', 'followup', 'en.assess.adv.g2', 'qualification', 'Koşulu ve olasılığı ayrı tutma', 'en.evidence', 'grammar',
    'The board is still waiting for an inspection. Which announcement avoids a promise?', ['The wing may reopen, provided it passes inspection.', 'The wing is reopening, although no inspection is planned.', 'The wing would have opened if it had already passed inspection.'], 0),
  recall('en-advanced', 'B2', 'followup', 'en.assess.adv.v2', 'precision-recall', 'Kalıbı bağımsız hatırlama', 'en.evidence', 'vocabulary',
    'Complete the set phrase meaning “while allowing for the limits of the estimate”: take the estimate with a ___ of salt.', ['pinch', 'grain']),
  question('en-advanced', 'B2', 'followup', 'en.assess.adv.l2', 'speaker-stance', 'Yeni kayıtta öne sürülen koşul', 'en.evidence', 'listening',
    'What does the speaker propose?', ['Continue the pilot and test an excluded group', 'Treat the current responses as final', 'Stop collecting information'], 0,
    { transcript: 'The pilot got useful responses from the people who booked online. That tells us rather less about the people who never got to the booking page. Let’s keep one site open and invite that group to try a different booking method. We can then decide whether the first result holds.' }),
  ...production('en-advanced', 'C1', 'en.assess.adv', 'en.evidence',
    'At one library the number of late returns fell after a reminder. Another library changed its opening hours at the same time and recorded no change. Write a short recommendation to a council. Keep observation and explanation separate.'),
]

const russian = [
  question('ru-start', 'A1', 'mini', 'ru.assess.a1.r1', 'cyrillic', 'Kiril harfleriyle tabela okuma', 'ru.cyrillic', 'reading',
    'Metro girişini arıyorsun. Hangi tabelayı izlersin?', ['МУЗЕЙ', 'МЕТРО', 'КАССА'], 1, { passage: 'МУЗЕЙ · МЕТРО · КАССА' }),
  question('ru-start', 'A1', 'mini', 'ru.assess.a1.g1', 'introduction', 'Selamlaşmada zamir ve hâl', 'ru.intro', 'grammar',
    '— Как вас зовут? — ___ зовут Оля.', ['Мне', 'Я', 'Меня'], 2),
  question('ru-start', 'A1', 'mini', 'ru.assess.a1.l1', 'spoken-identity', 'Temel konuşmada kişi adı', 'ru.intro', 'listening',
    'Bilet kimin için?', ['Дима', 'Нина', 'Анна'], 0,
    { transcript: 'Здравствуйте! Меня зовут Нина. А это Дима. Билет для Димы. Спасибо.' }),
  question('ru-start', 'A1', 'mini', 'ru.assess.a1.r2m', 'cyrillic-detail', 'Farklı tabelada yeri bulma', 'ru.cyrillic', 'reading',
    'Касса nerede?', ['У входа', 'У выхода', 'На улице'], 1,
    { passage: 'Вокзал. Касса у выхода. Платформа у входа.' }),
  question('ru-start', 'A1', 'mini', 'ru.assess.a1.vr1', 'basic-places', 'Gündelik yer sözcüğünü tanıma', 'ru.intro', 'vocabulary',
    '«Книги можно взять в библиотеке.» Библиотека nedir?', ['Kütüphane', 'İstasyon', 'Mutfak'], 0),
  recall('ru-start', 'A1', 'mini', 'ru.assess.a1.gp1', 'introduction', 'Tanışma kalıbını kurma', 'ru.intro', 'grammar',
    '— Как вас зовут? — ___ зовут Анна. Yalnızca eksik sözcüğü yaz.', ['меня']),
  recall('ru-start', 'A1', 'mini', 'ru.assess.a1.vp1', 'basic-places', 'Gündelik yer sözcüğünü hatırlama', 'ru.intro', 'vocabulary',
    'Kütüphane sözcüğünü Rusça yaz.', ['библиотека']),
  question('ru-start', 'A1', 'followup', 'ru.assess.a1.r2', 'cyrillic', 'Yeni Kiril yazısında aynı kişiyi bulma', 'ru.cyrillic', 'reading',
    'Нина adına ayrılan pakette ne yazıyor?', ['РОМАН', 'НАТАША', 'НИНА'], 2, { passage: 'Посылки. Имена на этикетках: РОМАН · НИНА · НАТАША' }),
  question('ru-start', 'A1', 'followup', 'ru.assess.a1.v1', 'service-words', 'Gündelik bir mekân sözcüğü', 'ru.intro', 'vocabulary',
    '«Билет можно купить в кассе.» Burada «касса» ne işe yarıyor?', ['Para çekilir.', 'Bilet alınır.', 'Bagaj teslim edilir.'], 1),
  recall('ru-start', 'A1', 'followup', 'ru.assess.a1.g2', 'introduction-construction', 'Yeni tanışmada kalıp kurma', 'ru.intro', 'grammar',
    '— Как тебя зовут? — ___ зовут Миша. Yalnızca eksik sözcüğü yaz.', ['меня']),
  question('ru-start', 'A1', 'followup', 'ru.assess.a1.l2', 'spoken-identity', 'Farklı konuşmada kişi adı', 'ru.intro', 'listening',
    'Мария’nın yanında kim var?', ['Иван', 'Павел', 'Олег'], 1,
    { transcript: 'Доброе утро. Я Мария. Со мной Павел. Иван ещё дома. Мы ждём автобус.' }),
  question('ru-start', 'A2', 'followup', 'ru.assess.a1.l3', 'spoken-identity', 'Değişen plan ve sorumlu kişi', 'ru.intro', 'listening',
    'Biletleri istasyona kim götürecek?', ['Олег', 'Лена', 'Саша'], 2,
    { transcript: 'Лена не сможет поехать на вокзал: у неё встреча. У Олега нет билетов. Саша заедет к Лене после работы и привезёт билеты на вокзал.' }),
  ...production('ru-start', 'A1', 'ru.assess.a1', 'ru.intro', 'Yeni komşuna Rusça kısa bir selam yaz. Adını söyle ve onun adını sor.'),
  question('ru-a2', 'A2', 'mini', 'ru.assess.a2.g1', 'case-goal', 'Hareket yönünde hâl', 'ru.intro', 'grammar',
    '«Завтра я иду …, чтобы купить подарок.» Hangi ifade uygun?', ['в магазине', 'в магазин', 'из магазина'], 1),
  question('ru-a2', 'A2', 'mini', 'ru.assess.a2.r1', 'practical-reading', 'Yeni randevu mesajında eylem', 'ru.intro', 'reading',
    'Ziyaretçi önce nereye uğramalı?', ['В аптеку', 'К врачу', 'В регистратуру'], 2,
    { passage: 'Приём у врача в 15.30. Сначала зайдите в регистратуру и покажите паспорт. Кабинет врача на втором этаже.' }),
  question('ru-a2', 'A2', 'mini', 'ru.assess.a2.r2', 'practical-reading-detail', 'Farklı randevu kaydında zamanı bulma', 'ru.intro', 'reading',
    'Когда начинается встреча?', ['В 10.00', 'В 12.00', 'В 14.00'], 1,
    { passage: 'Встреча с преподавателем назначена на 12.00. Сначала подойдите к стойке информации на первом этаже.' }),
  question('ru-a2', 'A2', 'mini', 'ru.assess.a2.vr1', 'service-words', 'Gündelik hizmet sözcüğünü tanıma', 'ru.intro', 'vocabulary',
    '«Я записался к врачу на понедельник.» Что значит «записался»?', ['Randevu aldı', 'Yolunu kaybetti', 'Mektup gönderdi'], 0),
  recall('ru-a2', 'A2', 'mini', 'ru.assess.a2.gp1', 'case-goal', 'Hareket yönünü bağımsız kurma', 'ru.intro', 'grammar',
    'Complete: «Завтра я иду ___, чтобы купить хлеб.» Write the missing word.', ['в магазин']),
  recall('ru-a2', 'A2', 'mini', 'ru.assess.a2.vp1', 'service-words', 'Hizmet sözcüğünü bağımsız hatırlama', 'ru.intro', 'vocabulary',
    'Rusça “randevu almak” fiilini yaz.', ['записаться']),
  recall('ru-a2', 'A2', 'followup', 'ru.assess.a2.v1', 'service-words', 'Randevu kalıbını hatırlama', 'ru.intro', 'vocabulary',
    '“Doktordan randevu almak” kalıbını tamamla. ___ к врачу.', ['записаться']),
  ...production('ru-a2', 'A2', 'ru.assess.a2', 'ru.intro', 'Bir arkadaşına Rusça yaz. Görüşme saati değişti; bir sebep, yeni saat ve yer ver.'),
]

const spanishBeginner: AssessmentItem[] = [
  question('es-start', 'A1', 'mini', 'es.assess.start.g1', 'basic-forms', 'Kişi ve fiil uyumu', 'es.saludos', 'grammar',
    '“Marta ___ en Ankara.” Hangi fiil uygun?', ['vivo', 'vive', 'viven'], 1),
  question('es-start', 'A1', 'mini', 'es.assess.start.r1', 'basic-reading', 'Kısa mesajda yer', 'es.saludos', 'reading',
    '¿Dónde espera Ana?', ['En la estación', 'En el café', 'En la biblioteca'], 1,
    { passage: 'Hola Luis. Estoy en el café, junto a la puerta. Te espero aquí. Ana' }),
  question('es-start', 'A1', 'mini', 'es.assess.start.r2', 'basic-reading-detail', 'Farklı kısa mesajda zaman', 'es.saludos', 'reading',
    '¿Cuándo llama Pablo?', ['Esta tarde', 'Mañana', 'A mediodía'], 0,
    { passage: 'Hola. Trabajo hasta las cinco. Te llamo esta tarde. Pablo' }),
  question('es-start', 'A1', 'mini', 'es.assess.start.vr1', 'basic-places', 'Gündelik yer sözcüğünü tanıma', 'es.saludos', 'vocabulary',
    '“Compro pan en la panadería.” Panadería nedir?', ['Fırın', 'İstasyon', 'Okul'], 0),
  recall('es-start', 'A1', 'mini', 'es.assess.start.gp1', 'basic-forms', 'Kişi ve fiil uyumunu kurma', 'es.saludos', 'grammar',
    '“Mis amigos ___ en Madrid.” Boşluğu bir fiille tamamla.', ['viven']),
  recall('es-start', 'A1', 'mini', 'es.assess.start.vp1', 'basic-places', 'Gündelik yer sözcüğünü hatırlama', 'es.saludos', 'vocabulary',
    'İnsanların kitap ödünç aldığı yerin İspanyolca adını yaz.', ['biblioteca']),
  ...production('es-start', 'A1', 'es.assess.start', 'es.saludos', 'Yeni sınıf arkadaşına İspanyolca adını ve yaşadığın şehri söyleyen iki kısa cümle yaz.'),
]

const spanishMedium: AssessmentItem[] = [
  question('es-medium', 'A2', 'mini', 'es.assess.a2.g1', 'time-reference', 'Geçmiş zamanı bağlama göre seçme', 'es.perfect', 'grammar',
    '“Ayer ___ con la directora.” Hangi fiil uygun?', ['hablo', 'hablé', 'hablaré'], 1),
  question('es-medium', 'A2', 'mini', 'es.assess.a2.r1', 'practical-reading', 'Duyuruda eylem ve ayrıntı', 'es.perfect', 'reading',
    '¿Qué debe hacer quien no puede asistir el jueves?', ['Pagar una multa', 'Avisar antes del miércoles', 'Ir sin reservar'], 1,
    { passage: 'La reunión es el jueves a las seis. Si no puedes venir, avisa por correo antes del miércoles para que otra persona ocupe tu plaza.' }),
  question('es-medium', 'A2', 'mini', 'es.assess.a2.r2', 'cause-inference', 'Farklı kayıtta neden çıkarımı', 'es.perfect', 'reading',
    '¿Por qué llegará tarde Julia?', ['El autobús sale antes', 'La estación está cerrada', 'Su tren llega con retraso'], 2,
    { passage: 'Julia escribe: “El tren debía llegar a las ocho, pero anuncian veinte minutos de retraso. Avísame si cambia la hora de la reunión.”' }),
  question('es-medium', 'A2', 'mini', 'es.assess.a2.vr1', 'work-collocations', 'İş kalıbını bağlamda tanıma', 'es.perfect', 'vocabulary',
    '“Marta tomó acta durante la reunión.” ¿Qué hizo Marta?', ['Anotó los acuerdos', 'Dirigió el tren', 'Canceló la reunión'], 0),
  recall('es-medium', 'A2', 'mini', 'es.assess.a2.gp1', 'time-reference', 'Geçmişte bitmiş olayı kurma', 'es.perfect', 'grammar',
    'Completa: “Ayer ___ una presentación.” (hacer)', ['hice']),
  recall('es-medium', 'A2', 'mini', 'es.assess.a2.vp1', 'work-collocations', 'İş kalıbını hatırlama', 'es.perfect', 'vocabulary',
    '“Toplantı tutanağı” için İspanyolcada kullanılan iki sözcüğü yaz.', ['acta de reunión', 'acta']),
  ...production('es-medium', 'A2', 'es.assess.a2', 'es.perfect', 'Yeni bir arkadaşına bu hafta yaptığın bir işi anlatan 3–4 İspanyolca cümle yaz.'),
]

const legacyBank: readonly AssessmentItem[] = [...englishBeginner, ...englishIntermediate, ...englishAdvanced, ...russian, ...spanishBeginner, ...spanishMedium]

const englishWave = [
  recall('en-start', 'A1', 'mini', 'en.assess.start.vp2', 'everyday-words', 'Mutfak eşyası', 'en.identity', 'vocabulary',
    'Çay karıştırmak için kullandığın “kaşık” sözcüğünü İngilizce yaz.', ['spoon', 'a spoon'], 'Spoon kaşık demektir.'),
  question('en-a2', 'A2', 'mini', 'en.assess.a2.g1', 'quantity', 'Alışverişte miktar', 'en.cafe', 'grammar',
    'You have two eggs. Which question asks what is still needed?', ['How much eggs do we need?', 'How many eggs do we need?', 'How any eggs do we need?'], 1,
    { explanation: 'Eggs sayılabilen çoğul bir isimdir. Sayıyı how many ile sorarsın.' }),
  recall('en-a2', 'A2', 'mini', 'en.assess.a2.g2', 'comparison', 'Yolculuk seçeneklerini karşılaştırma', 'en.rebook', 'grammar',
    'The bus takes 40 minutes. The train takes 20. Complete: The train is ___ than the bus. (fast)', ['faster'], 'Than ile iki yolculuğu karşılaştırırken fast sözcüğü faster olur.'),
  question('en-a2', 'A2', 'mini', 'en.assess.a2.r1', 'schedule-exception', 'Saate göre teslim yeri', 'en.rebook', 'reading',
    'Where should someone who arrives at 5.30 p.m. collect a key?', ['At reception', 'In the garden', 'At the café'], 2,
    { passage: 'Collect your key at reception before 5 p.m. If you arrive later, ask the staff at the café next door.', explanation: '17.30, resepsiyon için verilen 17.00 sınırından sonra. Bu durumda anahtar kafeden alınır.' }),
  question('en-a2', 'A2', 'mini', 'en.assess.a2.r2', 'message-change', 'Değişen buluşma planı', 'en.invite', 'reading',
    'Which part of the plan stays the same?', ['The meeting time', 'The meeting place', 'What to bring'], 0,
    { passage: 'We’ll still meet at four. The park is closed, so come to the library instead. Don’t bring cups this time; I’ll get some.', explanation: 'Saat dört olarak kalıyor. Buluşma yeri ve bardak getirme planı değişiyor.' }),
  question('en-a2', 'A2', 'mini', 'en.assess.a2.v1', 'travel-sign', 'Yolculuk duyurusunda ifade anlamı', 'en.rebook', 'vocabulary',
    'The app says “Your train has been cancelled.” What does that mean?', ['The train will leave a little later.', 'The train will not run.', 'The train has no free seats.'], 1,
    { explanation: 'Cancelled, seferin yapılmayacağını belirtir. Geciken sefer için delayed kullanılır.' }),
  recall('en-a2', 'A2', 'mini', 'en.assess.a2.v2', 'service-words', 'Hizmette kullanılan kelimeyi hatırlama', 'en.cafe', 'vocabulary',
    'Tamamla: “Could I have the ___, please?” Restoranda ödeyeceğin tutarı gösteren hesabı istiyorsun.', ['bill', 'check'], 'Restoran hesabı Britanya İngilizcesinde bill, Amerikan İngilizcesinde check olabilir.'),
  question('en-b1', 'B1', 'mini', 'en.assess.b1.r5', 'service-exception', 'Teslimatta saat sınırı ve doğru konum', 'en.experience', 'reading',
    'Where should a visitor arriving at 5.30 p.m. leave a parcel?', ['At the front desk', 'In the secure box by the main entrance', 'In the meeting room'], 1,
    { passage: 'The reception desk closes at five. Visitors arriving later should leave parcels in the secure box beside the main entrance.', explanation: '17.30 kapanıştan sonra olduğu için paket girişin yanındaki güvenli kutuya bırakılır.' }),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.v3', 'service-collocations', 'Hizmet mesajında bir kalıbı yorumlama', 'en.experience', 'vocabulary',
    'The technician says “I’ll look into the issue this afternoon.” What will she do?', ['Postpone it until tomorrow', 'Investigate the problem', 'Tell the customer it is fixed'], 1,
    { explanation: 'Look into the issue, sorunu incelemek demektir. Teknisyen sorunun çözüldüğünü söylemiyor.' }),
  recall('en-b1', 'B1', 'followup', 'en.assess.b1.g5', 'passive-process', 'Süreç bildiren cümle', 'en.return-process', 'grammar',
    'Rewrite the routine rule, starting with “Each parcel”: Staff weigh each parcel before dispatch.',
    ['Each parcel is weighed before dispatch', 'Each parcel is weighed before shipping', 'Each parcel is weighed before it is dispatched', "Each parcel is weighed before it's dispatched"],
    'Rutin işlem geniş zamanda. Each parcel tekil özne olduğundan is weighed kullanılır.'),
  question('en-b1', 'B1', 'followup', 'en.assess.b1.g6', 'permission-obligation', 'Bir kuralda zorunluluğu ayırma', 'en.venue-rules', 'grammar',
    'Visitors may bring water, but it is fine to arrive without it. Which sign preserves that meaning?',
    ['You must not bring water.', 'You have to bring water.', 'You don’t have to bring water.'], 2,
    { explanation: 'Don’t have to zorunluluk olmadığını belirtir. Must not ise yasak anlamına gelir.' }),
  recall('en-advanced', 'B2', 'mini', 'en.assess.adv.g3', 'past-perspective', 'İki geçmiş olayın sırası', 'en.report', 'grammar',
    'The crew signed the forms at 7.30. The inspection began at 8.00. Complete the report: When the inspection began, the crew ___ the forms. (sign)',
    ['had signed', 'had already signed'], 'İmzalama, denetim başladığında zaten tamamlanmıştı. Had signed önceki işlemi belirtir.'),
  question('en-advanced', 'B2', 'mini', 'en.assess.adv.r5', 'policy-exception', 'Politikada geçici istisna', 'en.evidence', 'reading',
    'Which booking would the new rule prohibit?', ['A new private booking outside repair weeks', 'A new private booking during a repair week', 'A private booking already confirmed during a repair week'], 1,
    { passage: 'The council will decline all new private bookings during repair weeks. Bookings already confirmed will be honoured. Outside those weeks the current booking policy will continue.', explanation: 'Kısıtlama yalnızca onarım haftalarında alınan yeni özel rezervasyonlar için geçerli.' }),
  recall('en-advanced', 'B2', 'mini', 'en.assess.adv.v3', 'investigation-language', 'İnceleme sonucunu bildiren kalıp', 'en.report', 'vocabulary',
    'The technician’s test showed the cable was not the cause. Complete the note with a two-word verb: “We can now ___ a loose cable.”',
    ['rule out'], 'Rule out, bir olasılığı kanıta dayanarak elemek demektir.'),
  question('en-advanced', 'C1', 'followup', 'en.assess.adv.cg1', 'scope-negation', 'Resmî metinde olumsuzluğun kapsamı', 'en.evidence', 'grammar',
    'The review questioned one recommendation, while leaving the others open. Which statement reflects that?',
    ['The review endorsed none of the recommendations.', 'The review did not endorse every recommendation.', 'The review endorsed all of the recommendations.'], 1,
    { explanation: 'Did not endorse every, en az bir öneriye onay verilmediğini söyler. None bütün önerilerin elendiğini ileri sürer.' }),
  recall('en-advanced', 'C1', 'followup', 'en.assess.adv.cg2', 'formal-inversion', 'Resmî koşulu yeniden kurma', 'en.evidence', 'grammar',
    'Rewrite the condition without if. Start with “Should”: If demand falls below the threshold, the board may review the policy.',
    ['Should demand fall below the threshold, the board may review the policy'], 'Should ile başlayan resmî koşulda sıra should + özne + yalın fiildir.'),
  question('en-advanced', 'C1', 'followup', 'en.assess.adv.cv1', 'qualification-register', 'Rapor dilinde ihtiyat payı', 'en.evidence', 'vocabulary',
    '“The projected savings are contingent on retaining the grant.” What does contingent on mean here?',
    ['Measured separately from', 'Guaranteed by', 'Dependent on'], 2,
    { explanation: 'Contingent on, tasarrufun gerçekleşmesinin hibeyi koruma koşuluna bağlı olduğunu belirtir.' }),
  recall('en-advanced', 'C1', 'followup', 'en.assess.adv.cv2', 'evidence-register', 'Kanıt ile iddia arasındaki ilişki', 'en.evidence', 'vocabulary',
    'An editor asks the author to demonstrate that a claim is true. Complete with one verb: “Please ___ this claim with the original records.”',
    ['substantiate', 'corroborate', 'verify', 'support', 'validate', 'confirm', 'prove'], 'Substantiate veya corroborate, iddiayı destekleyen kanıt sunmayı ifade eder.'),
  question('en-advanced', 'C1', 'followup', 'en.assess.adv.cr1', 'implicit-stance', 'Dolaylı çekinceyi çıkarma', 'en.evidence', 'reading',
    'What is the reviewer chiefly implying?', ['The minutes should name a new supplier.', 'The apparent agreement may reflect who was heard.', 'The residents rejected the changes in the meeting.'], 1,
    { passage: 'The minutes describe the decision as unanimous. That wording is defensible if it refers only to those who spoke. Residents who had submitted written objections were not invited to speak, and their letters were omitted from the papers. The minutes are accurate, in that rather narrow sense.', explanation: 'Yazar açıkça yalan söylendiğini ileri sürmüyor. Oybirliğinin kimlerin görüşünün kayda alındığına bağlı olduğunu ima ediyor.' }),
]

const russianWave = [
  recall('ru-start', 'A1', 'mini', 'ru.assess.a1.gp2', 'basic-location', 'Yaşadığın yeri söyleme', 'ru.intro', 'grammar',
    'Tamamla: Я ___ в Туле. (жить)', ['живу'], 'Я ile жить fiilinin şimdiki zaman biçimi живу olur.'),
  recall('ru-start', 'A1', 'mini', 'ru.assess.a1.vp2', 'everyday-words', 'Alışverişte temel sözcük', 'ru.intro', 'vocabulary',
    'Alışveriş listesindeki “ekmek” sözcüğünü Rusça yaz.', ['хлеб'], 'Хлеб ekmek demektir.'),
  recall('ru-start', 'A1', 'followup', 'ru.assess.a1.g3', 'basic-possession', 'Tanışmada iyelik', 'ru.intro', 'grammar',
    'Tamamla: Это ___ книга. Kitap senin. “Benim” anlamındaki biçimi yaz.', ['моя'], 'Книга dişil tekil bir isimdir. Моя книга, benim kitabım demektir.'),
  recall('ru-a2', 'A2', 'mini', 'ru.assess.a2.gp2', 'case-goal', 'Yönelinen yeri cümlede kurma', 'ru.directions', 'grammar',
    'Tamamla: Я иду ___, чтобы отправить письмо. (почта) Edatı da yaz.', ['на почту'], 'Nereye? sorusu için на + belirtme hâli kullanılır: на почту.'),
  recall('ru-a2', 'A2', 'mini', 'ru.assess.a2.vp2', 'errand-words', 'Alışverişte belge adı', 'ru.order', 'vocabulary',
    'Kasada “fiş” iste: Дайте, пожалуйста, ___. Boşluğa Rusça belge adını yaz.', ['чек', 'кассовый чек'], 'Чек veya кассовый чек alışveriş fişidir.'),
  question('ru-a2', 'A2', 'followup', 'ru.assess.a2.v2', 'transport-words', 'Ulaşım duyurusunda yer adı', 'ru.directions', 'vocabulary',
    '«Поезд отправляется с третьей платформы.» Burada «платформа» nedir?', ['Gişe', 'Peron', 'Bekleme salonu'], 1,
    { explanation: 'Платформа trenin kalktığı perondur.' }),
  question('ru-advanced', 'B1', 'mini', 'ru.assess.b1.g1', 'narrative-aspect', 'Tamamlanmış adımı ayırt etme', 'ru.aspect', 'grammar',
    'Olya’nın raporu o saate kadar bitirdiğini hangi biçim anlatır? «К восьми Оля уже ___ отчёт.»', ['писала', 'будет писать', 'написала'], 2,
    { explanation: 'К восьми, saat sekize kadar demektir. Написала, Olya’nın raporu o saate kadar yazıp bitirdiğini anlatır.' }),
  recall('ru-advanced', 'B1', 'mini', 'ru.assess.b1.g2', 'embedded-request', 'Rica ile yan tümceyi kurma', 'ru.service', 'grammar',
    'Tamamla: Я хочу, ___ вы проверили номер заказа. İki parçayı bağlayan tek sözcüğü yaz.', ['чтобы', 'чтоб'],
    'Я хочу, чтобы… kalıbı, başka birinden beklenen işi bildirir. Чтоб konuşma dilinde kullanılan kısa biçimdir.'),
  question('ru-advanced', 'B1', 'mini', 'ru.assess.b1.r1', 'service-sequence', 'Değişen teslim alma koşulu', 'ru.service', 'reading',
    'Kod gelmezse müşterinin ne yapması gerekiyor?', ['Показать паспорт сотруднику.', 'Позвонить курьеру.', 'Прийти после закрытия.'], 0,
    { passage: 'Когда заказ будет готов, мы пришлём код. Если сообщение не придёт, покажите паспорт сотруднику в пункте выдачи. Курьер больше не работает с этим пунктом.', explanation: 'Mesaj gelmezse teslim noktasındaki görevliye pasaport göstermek gerekiyor.' }),
  question('ru-advanced', 'B1', 'mini', 'ru.assess.b1.r2', 'narrative-cause', 'Olaydaki çözümü nedenine bağlama', 'ru.account', 'reading',
    'Почему участники пошли пешком?', ['Они пропустили автобус.', 'Велосипеды нельзя было везти в автобусе.', 'Музей закрылся раньше.'], 1,
    { passage: 'После экскурсии пошёл дождь. Автобус был на остановке, но водитель не разрешил брать велосипеды. Мы решили идти до станции пешком.', explanation: 'Otobüs duraktaydı. Yürümelerinin nedeni sürücünün bisikletleri otobüse almamasıydı.' }),
  question('ru-advanced', 'B1', 'mini', 'ru.assess.b1.v1', 'service-status', 'Hizmet mesajında durum değişikliği', 'ru.service', 'vocabulary',
    '«Приём перенесли на пятницу.» Что произошло?', ['Приём отменили совсем.', 'Приём уже закончился.', 'У приёма теперь другая дата.'], 2,
    { explanation: 'Перенести приём, randevuyu başka bir zamana almak demektir.' }),
  recall('ru-advanced', 'B1', 'mini', 'ru.assess.b1.v2', 'written-status', 'Gecikmeyi bildiren eylem', 'ru.account', 'vocabulary',
    'Gecikmeyeceğine söz ver: «Обещаю, что не ___ на встречу.» “Geç kalmak” fiilinin uygun biçimini yaz.', ['опоздаю'], 'Опоздаю, опоздать fiilinin birinci tekil gelecek zaman biçimidir.'),
  question('ru-advanced', 'B2', 'followup', 'ru.assess.b2.g1', 'clause-reference', 'Ortaçla faili doğru bağlama', 'ru.participle', 'grammar',
    'Hangi cümlede raporu hazırlayan kişi stajyer?', ['Отчёт, подготовленный стажёром, лежит на столе.', 'Отчёт, подготовленный для стажёра, лежит на столе.', 'Отчёт стажёра подготовила его коллега.'], 0,
    { explanation: 'Подготовленный стажёром, raporun stajyer tarafından hazırlandığını söyler. Для стажёра amaç veya alıcı bildirir.' }),
  recall('ru-advanced', 'B2', 'followup', 'ru.assess.b2.g2', 'concession-case', 'Resmî duyuruda ödünleme', 'ru.handover', 'grammar',
    'Tamamla: «Несмотря на ___, смена сдала отчёт вовремя.» (серьёзная задержка)', ['серьёзную задержку'], 'Несмотря на sonrasında belirtme hâli gelir: серьёзную задержку.'),
  question('ru-advanced', 'B2', 'followup', 'ru.assess.b2.r1', 'evidence-limit', 'Vardiya kaydında kanıt sınırı', 'ru.handover', 'reading',
    'Какой вывод подтверждает журнал?', ['Ремонт к шести уже закончили.', 'Заявку зарегистрировали, но окончание ремонта не подтверждено.', 'Мастер отказался выполнять заявку.'], 1,
    { passage: 'В 17.40 мастер сообщил, что закончит ремонт к шести. В журнале есть запись о заявке, но отметки о завершении и подписи мастера пока нет.', explanation: 'Vardiya kaydı başvurunun açıldığını doğruluyor. Ustanın taahhüdü, onarımın tamamlandığına dair kayıt yerine geçmez.' }),
  question('ru-advanced', 'B2', 'followup', 'ru.assess.b2.r2', 'policy-scope', 'İstisnanın kapsamını çıkarma', 'ru.handover', 'reading',
    'Кого затронет новый срок?', ['Всех, кто подал документы лично.', 'Всех, кому уже подтвердили участие.', 'Тех, кто ещё не отправил документы через сайт.'], 2,
    { passage: 'Из-за сбоя приём заявок на сайте продлили на два дня. Новые сроки не касаются тех, кто подал документы лично. Уже подтверждённые заявки повторно отправлять не нужно.', explanation: 'Ek süre web üzerinden henüz başvurmamış kişilere uygulanıyor. Elden verilen veya onaylanan başvurular etkilenmiyor.' }),
  question('ru-advanced', 'B2', 'followup', 'ru.assess.b2.v1', 'administrative-status', 'İdari bildirimde işlem durumunu yorumlama', 'ru.handover', 'vocabulary',
    '«Рассмотрение заявки приостановлено до получения справки.» Что это значит?', ['Заявка отклонена навсегда.', 'Заявку временно не рассматривают.', 'Заявка уже одобрена.'], 1,
    { explanation: 'Приостановлено geçici olarak durduruldu demektir. Bu ifade başvurunun reddedildiğini söylemez.' }),
  recall('ru-advanced', 'B2', 'followup', 'ru.assess.b2.v2', 'report-purpose', 'Karar metninde gerekçe fiili', 'ru.handover', 'vocabulary',
    'Eksik fiili yaz: «Пожалуйста, ___ принятое решение фактами.» Gerekçeyi somut kanıtlarla desteklemelerini istiyorsun.',
    ['обоснуйте', 'подкрепите', 'подтвердите', 'аргументируйте'], 'Обосновать, kararı nedenleri veya kanıtlarıyla gerekçelendirmektir.'),
]

// Existing samples and open drafts retain their original definitions and selection order.
const superseded = new Set([
  'en.assess.start.vp1', 'en.assess.b1.r3', 'en.assess.b1.v2', 'en.assess.b1.g2', 'en.assess.b1.g4',
  'ru.assess.a1.gp1', 'ru.assess.a1.vp1', 'ru.assess.a1.g2', 'ru.assess.a2.gp1', 'ru.assess.a2.vp1', 'ru.assess.a2.v1',
])
const currentBank = [...legacyBank.filter(({ id }) => !superseded.has(id)), ...englishWave, ...russianWave]
// The older A2 items both test direction and case. Short placement needs a second grammar topic.
const russianA2Past = recall('ru-a2', 'A2', 'followup', 'ru.assess.a2.gp3', 'past-agreement',
  'Bir vardiya notunda geçmiş zaman ve özne uyumu', 'ru.weekend', 'grammar',
  'Katya’nın dünkü vardiyasını anlat: «Вчера Катя ___ до шести, а сегодня у неё выходной.» (работать)',
  ['работала'], 'Катя dişil tekil, вчера ise geçmiş zamanı gösterir. Bu yüzden работала kullanılır.')
const shortPlacementAdditions = [
  question('es-medium', 'A2', 'mini', 'es.assess.a2.g2', 'comparison', 'Dos horarios comparados', 'es.direcciones', 'grammar',
    'El autobús tarda veinte minutos y el metro diez. El metro es ___ rápido que el autobús.', ['tan', 'muy', 'más'], 2,
    { explanation: 'Más rápido que, iki ulaşım yolundan birinin daha hızlı olduğunu gösterir.' }),
  recall('es-start', 'A1', 'mini', 'es.assess.start.gp2', 'location', 'Buluşma yerini konumlandırma', 'es.saludos', 'grammar',
    'Completa con estar: «La mesa ___ junto a la ventana.»', ['está'], 'Konum belirtirken tekil la mesa ile está kullanılır.'),
  recall('es-start', 'A1', 'mini', 'es.assess.start.vp2', 'drinks', 'Kafede içecek isteme', 'es.cafe', 'vocabulary',
    'Tamamla: «Un vaso de ___, por favor.» Bir bardak su istiyorsun.', ['agua'], 'Agua su demektir. Un vaso de agua bir bardak sudur.'),
  recall('es-medium', 'A2', 'mini', 'es.assess.a2.vp2', 'availability', 'Yer ayırtmayı hatırlama', 'es.direcciones', 'vocabulary',
    'Tamamla: «Quiero ___ una mesa para dos.» İki kişilik masa ayırtmak istiyorsun.', ['reservar'], 'Reservar, bir yeri önceden ayırtmak demektir.'),
  recall('ru-start', 'A1', 'mini', 'ru.assess.a1.vp3', 'time-words', 'Buluşmada gün bilgisi', 'ru.meeting', 'vocabulary',
    '«Мы встретимся ___.» Boşluğa “yarın” sözcüğünü Rusça yaz.', ['завтра'], 'Завтра yarın demektir.'),
  { ...recall('en-b1', 'B1', 'mini', 'en.assess.b1.rt1', 'return-condition', 'İade için gereken belge', 'en.return-process', 'reading',
    'The tag is missing. What does the customer need to show?', ['the email receipt', 'email receipt', 'an email receipt', 'receipt', 'the receipt'],
    'Etiketi olmayan ürünü iade etmek için e-posta makbuzu gösterilmeli.'),
    passage: 'Returns are accepted within 30 days. Please leave the tag attached. If the tag is missing, show your email receipt at the desk.' },
  { ...recall('en-advanced', 'B2', 'mini', 'en.assess.adv.rt1', 'temporary-responsibility', 'Geçici sorumluluğun sınırı', 'en.report', 'reading',
    'Until Monday, which team can correct an address?', ['the support team', 'support team', 'support', 'customer support'],
    'Geçici süreçte adresi değiştirme yetkisi destek ekibinde. Depo ekibi değişikliği yalnızca kaydedebilir.'),
    passage: 'The dispatch system is read-only for warehouse staff until Monday. They should log address changes without editing the order. During the outage, only customer support can correct an address.' },
  { ...recall('en-advanced', 'C1', 'mini', 'en.assess.adv.crt1', 'unresolved-explanation', 'Raporun açık bıraktığı açıklama', 'en.evidence', 'reading',
    'What feature of the trial might account for the apparent improvement? Name the change in a few words.',
    ['the change in how incidents were recorded', 'the change in reporting', 'changes in reporting', 'the reporting change', 'the new reporting form', 'the new form', 'the change in recording'],
    'Gerçek düşüşe alternatif açıklama, olayları kaydetme biçiminin değişmesi.'),
    passage: 'Incidents fell after the trial began, but the reporting form was replaced at the same time. Since the new form excludes minor faults, the figures alone cannot establish that the trial improved safety.' },
  { ...recall('ru-advanced', 'B1', 'mini', 'ru.assess.b1.rt1', 'pickup-exception', 'Teslim için gereken belge', 'ru.service', 'reading',
    'Что нужно показать, если номер заказа потерян?', ['паспорт', 'свой паспорт', 'показать паспорт'],
    'Sipariş numarası kayıpsa teslim masasında pasaport gösterilir.'),
    passage: 'Заказ можно забрать до семи вечера. Если вы потеряли номер заказа, покажите паспорт. Без номера и документа заказ не выдадут.' },
  { ...recall('ru-advanced', 'B2', 'mini', 'ru.assess.b2.rt1', 'measurement-change', 'Kayıt değişikliğinin sonucu', 'ru.handover', 'reading',
    'С какого дня в журнале отмечают только опоздания дольше десяти минут?', ['со среды', 'с среды', 'в среду', 'среда'],
    'Sayım kuralı çarşamba değişti. Önceki ve sonraki sayılar aynı tür olayları kapsamıyor.'),
    passage: 'С понедельника по вторник в журнал вносили все опоздания. Со среды записывают только задержки дольше десяти минут. Поэтому снижение числа записей ещё не доказывает, что работа ускорилась.' },
]
export const shortAssessmentBankV3: readonly AssessmentItem[] = [...shortPlacementAdditions, ...currentBank, russianA2Past]
export const shortAssessmentBank: readonly AssessmentItem[] = [...currentBank, russianA2Past]
export const assessmentBank: readonly AssessmentItem[] = [...legacyBank, ...englishWave, ...russianWave, russianA2Past, ...shortPlacementAdditions]
export function assessmentItems(version: 1 | 2): readonly AssessmentItem[] {
  return version === 1 ? legacyBank : currentBank
}

export function routeLanguage(route: Route): Language {
  return route.startsWith('ru-') ? 'ru' : route.startsWith('es-') ? 'es' : 'en'
}

/** Published forms used by saved samples and drafts before the feedback audit. */
export const previousAssessmentItems = new Map(assessmentBank.flatMap<readonly [string, AssessmentItem]>((item) => {
  const exercise = item.exercise
  if (exercise?.kind !== 'single') return []
  if (item.id === 'en.assess.b1.v3') {
    const accepted = 'Investigate what caused it'
    return [[item.id, { ...item, exercise: { ...exercise, accepted,
      options: exercise.options.map((option) => option === exercise.accepted ? accepted : option),
      explanation: 'Look into a problem, nedenini araştırmak demektir.' } }] as const]
  }
  if (item.id === 'ru.assess.b1.g1') {
    return [[item.id, { ...item, exercise: { ...exercise,
      explanation: 'Rapor bitmiş ve gönderilmiş. Написала tamamlanmış yazma eylemini bildirir.' } }] as const]
  }
  return []
}))
