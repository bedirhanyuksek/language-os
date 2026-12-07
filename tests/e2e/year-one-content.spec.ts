import { expect, test, type Page } from '@playwright/test'
import { beginPlacementTrack, finishMiniPlacement } from '../../src/domain/adaptive-placement'
import { independentCorrect, usedAnswerSupport } from '../../src/domain/assessment'
import yearOneTts from '../../src/content/year-one-tts-recordings.json' with { type: 'json' }
import { previousPoolVocabulary, vocabularyIndex, vocabularyPool, vocabularyReviewExercise } from '../../src/content/vocabulary'
import { finishPlacement } from '../../src/domain/progress'
import { initialState, type LearningState } from '../../src/domain/state'
import { studyContentRevision } from '../../src/domain/study-session'
import { exportBackup } from '../../src/persistence/repository'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'
import { sampleAnswers } from '../teaching-fixture'

const at = '2026-12-03T08:00:00.000Z'
const profile = {
  id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6',
  estimate: 'A1' as const, target: 'A1' as const, minutes: 15, goals: ['general' as const], days: [0, 1, 2, 3, 4, 5, 6],
}

async function restore(page: Page, state: LearningState) {
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({
    name: 'synthetic-year-one.json', mimeType: 'application/json', buffer: Buffer.from(exportBackup(state)),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
}

test('Cyrillic model uses upright text and keeps Turkish reading assistance in instruction', async ({ page }, info) => {
  const state = finishMiniPlacement(beginPlacementTrack(initialState({ ...profile, language: 'ru', selfEstimateUnknown: true }), at), at)
  await restore(page, state)
  await page.getByRole('button', { name: 'Derse başla', exact: true }).click()
  await page.getByRole('button', { name: 'Örneklerle başla' }).click()
  await expect(page.getByRole('heading', { name: 'Kısa Türkçe açıklama' })).toBeVisible()
  const help = page.locator('details.russian-reading-help')
  await expect(help).not.toHaveAttribute('open', '')
  const marked = page.getByText('Рома́н · Ни́на · Со́ня', { exact: true })
  await expect(marked).toBeHidden()
  await help.locator('summary').click()
  await expect(marked).toBeVisible()
  const rendered = await marked.evaluate(async (node) => {
    await document.fonts.ready
    const style = getComputedStyle(node)
    return { family: style.fontFamily, style: style.fontStyle, fits: document.documentElement.scrollWidth <= innerWidth }
  })
  expect(rendered).toMatchObject({ family: /Onest/, style: 'normal', fits: true })
  await page.screenshot({ path: info.outputPath('cyrillic-instruction.png') })
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await expect(page.getByRole('heading', { name: 'Rehberli pratik' })).toBeVisible()
  await expect(help).toHaveCount(0)
})

test('Paket 5A keeps an old Spanish draft and opens the repaired review blank', async ({ page }) => {
  const course = catalog.es
  const cardId = 'es.pool-year-one-zz-4.084.card'
  const previous = previousPoolVocabulary(course, cardId)!
  const state = finishPlacement(initialState({ ...profile, language: 'es' }), course, null, '2026-12-02T08:00:00.000Z')
  const draft = {
    id: 'd322828e-a794-4fe1-9004-c4a4f507c3dd', task: { kind: 'review' as const, cardId },
    reason: 'due_review' as const, itemIds: [cardId], contentVersion: 2 as const,
    contentRevision: studyContentRevision([previous.card, previous.learning, previous.delayedRecall]),
    openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0, supports: {},
    answers: { [cardId]: 'sendero' }, budget: 15, minutes: 1,
  }
  await restore(page, { ...state, studyDrafts: [draft], reviews: [{ cardId, step: 0, introducedAt: state.placementAt!, dueAt: at }] })
  await expect(page.getByText('Eski taslaklar', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
  const answer = page.getByRole('textbox', { name: 'Hatırladığın ifade' })
  await expect(answer).toHaveValue('')
  await answer.fill('sendero')
  await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
  await expect(page.getByText('Bu ifade için kısa bir tekrar planlanacak.')).toBeVisible()
  await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
  const saved = await storedLearning(page)
  expect(saved.reviewHistory.at(-1)).toMatchObject({ cardId, answer: 'sendero', result: 'again' })
  expect(saved.studyDrafts).toContainEqual(draft)
})

test('Paket 5B resumes a pre-update review with its original prompt and answer', async ({ page }) => {
  const course = catalog.es
  const cardId = 'es.pool-foundations-a1.cold.card'
  const entry = vocabularyIndex(course).get(cardId)!
  const state = finishPlacement(initialState({ ...profile, language: 'es' }), course, null, '2026-12-02T08:00:00.000Z')
  await restore(page, { ...state, reviews: [{ cardId, step: 0, introducedAt: state.placementAt!, dueAt: at }],
    studyDrafts: [{
      id: 'd322828e-a794-4fe1-9004-c4a4f507c3dd', task: { kind: 'review', cardId },
      reason: 'due_review', itemIds: [cardId], contentVersion: 2, contentRevision: studyContentRevision([entry.card, entry.learning]),
      openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0, supports: {},
      answers: { [cardId]: 'frío' }, budget: 15, minutes: 1,
    }] })
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await expect(page.getByText(entry.learning!.recall.prompt, { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Hatırladığın ifade' })).toHaveValue('frío')
  await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
  await expect(page.getByText('Doğru hatırladın.')).toBeVisible()
  await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
  expect((await storedLearning(page)).reviewHistory.at(-1)).toMatchObject({ cardId, answer: 'frío', result: 'remembered' })
})

for (const [pack, isNew] of [
  ['Paket 3', (id: string) => /\.pool-year-one-[123]\./u.test(id)],
  ['Paket 4A', (id: string) => /\.pool-year-one-next-[12]\./u.test(id)],
  ['Paket 4B', (id: string) => /\.pool-year-one-z-\d+\./u.test(id)],
] as const) {
  test(`Spanish ${pack} pool card reaches own production without a missing recording control`, async ({ page }) => {
    const course = catalog.es
    const state = finishPlacement(initialState({ ...profile, language: 'es' }), course, null, at)
    const older = [...vocabularyPool(course).values()].filter(({ sense }) => !isNew(sense.id) && sense.band === 'A1')
    await restore(page, { ...state, reviews: older.map(({ card }) => ({
      cardId: card.id, step: 0, introducedAt: '2026-12-02T08:00:00.000Z', dueAt: '2026-12-05T08:00:00.000Z',
    })) })
    await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
    await page.getByRole('button', { name: 'Kelime', exact: true }).click()
    await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
    await page.getByRole('radio', { name: '5 dk', exact: true }).check()
    await page.getByRole('button', { name: 'Başla', exact: true }).click()
    const question = page.getByRole('group', { name: /Anlamı bağlamdan çıkar/ })
    await expect(question).toBeVisible()
    const draft = (await storedLearning(page)).studyDrafts?.find(({ task }) => task.kind === 'vocabulary')
    if (draft?.task.kind !== 'vocabulary') throw new Error('Expected a vocabulary draft')
    const [id] = draft.task.cardIds
    expect(isNew(id)).toBe(true)
    const entry = vocabularyPool(course).get(id)!
    const { recognize, recall, use } = entry.learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open') throw new Error('Expected all four learning operations')
    await question.getByRole('radio', { name: recognize.accepted, exact: true }).check()
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await page.getByText('Kullanım örneğini gör').click()
    await expect(page.getByText(entry.card.example, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Örneği dinle' })).toHaveCount(0)
    await expect(page.locator('audio')).toHaveCount(0)
    await page.getByRole('button', { name: 'Devam et', exact: true }).click()
    await page.locator(`fieldset[id="${recall.id}"]`).getByRole('textbox').fill(entry.card.term)
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await page.locator(`fieldset[id="${use.id}"]`).getByRole('textbox').fill(use.sample)
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await expect(page.getByRole('heading', { name: 'Kelime çalışmasının sonucu' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'İnceleme bekliyor' }).last()).toBeVisible()
    await page.getByText('Kendi cümleni kontrol et', { exact: true }).click()
    await expect(page.getByText(use.explanation, { exact: true })).toBeVisible()
    const saved = await storedLearning(page)
    expect(saved.attempts.at(-1)?.evidence.outcome).toBe('review_required')
    expect(saved.reviews.at(-1)).toMatchObject({ cardId: id, dueAt: '2026-12-04T08:00:00.000Z' })
  })
}

test('Russian beginner listening plays its Silero recording', async ({ page }) => {
  const state = finishMiniPlacement(beginPlacementTrack(initialState({ ...profile, language: 'ru', selfEstimateUnknown: true }), at), at)
  await restore(page, state)
  await page.getByText('Neden bu çalışma?', { exact: true }).click()
  await page.getByRole('button', { name: /Kayıttan anlama çalışması ile devam et/ }).click()
  const audio = page.getByLabel('Dinleme kaydı', { exact: true })
  const local = process.env.LOS_EXPECT_LOCAL_TTS === '1'
  await expect(audio).toHaveAttribute('src', local ? /[a-f0-9]{64}\.[a-f0-9]{64}/ : /ru\.intro\.silero/)
  await expect(page.getByText(/Sentetik ses · Silero/)).toBeVisible()
  await audio.evaluate(async (element: HTMLAudioElement) => {
    element.playbackRate = 2
    await element.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
})

for (const language of ['en', 'ru', 'es'] as const) {
  test(`Paket 4C ${language} teaches a new word and tests it independently the next day`, async ({ page }) => {
    const course = catalog[language]
    const estimate = language === 'en' ? 'B1' : 'A1'
    const state = finishPlacement(initialState({ ...profile, language, estimate, target: estimate }),
      course, language === 'es' ? null : sampleAnswers(course.placement), at)
    const pool = vocabularyPool(course)
    const older = [...pool.values()].filter(({ sense }) => !sense.id.includes('.pool-year-one-zz-'))
    await restore(page, { ...state, reviews: older.map(({ card }) => ({
      cardId: card.id, step: 0, introducedAt: '2026-12-02T08:00:00.000Z', dueAt: '2026-12-06T08:00:00.000Z',
    })) })
    await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
    await page.getByRole('button', { name: 'Kelime', exact: true }).click()
    await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
    await page.getByRole('radio', { name: '5 dk', exact: true }).check()
    await page.getByRole('button', { name: 'Başla', exact: true }).click()
    const recognition = page.getByRole('group', { name: /Anlamı bağlamdan çıkar/ })
    await expect(recognition).toBeVisible()
    const draft = (await storedLearning(page)).studyDrafts?.find(({ task }) => task.kind === 'vocabulary')
    if (draft?.task.kind !== 'vocabulary') throw new Error('Expected a vocabulary draft')
    const [id] = draft.task.cardIds
    expect(id).toContain('.pool-year-one-zz-')
    const entry = pool.get(id)!
    const { recognize, recall, use } = entry.learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open' || !entry.delayedRecall) {
      throw new Error('Expected meaning, recall, production and delayed recall')
    }
    await expect(recognition).toContainText(entry.card.example)
    await page.getByText('İpucu göster', { exact: true }).click()
    await expect(page.locator('details.word-hint')).toContainText(entry.card.context)
    const unlikely = recognize.options.find((option) => option !== recognize.accepted)!
    await recognition.getByRole('radio', { name: unlikely, exact: true }).check()
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await expect(page.getByText('Seçtiğin anlam bu örnekteki duruma uymuyor.')).toBeVisible()
    await expect(page.getByText(entry.card.example, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Devam et', exact: true }).click()
    await page.locator(`fieldset[id="${recall.id}"]`).getByRole('textbox').fill(recall.accepted[0])
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await page.locator(`fieldset[id="${use.id}"]`).getByRole('textbox').fill(use.sample)
    await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
    await expect(page.getByRole('heading', { name: 'Kelime çalışmasının sonucu' })).toBeVisible()
    await expect(page.getByText('İpucusuz yazılı hatırlama.', { exact: true })).toBeVisible()
    await page.getByText('Kendi cümleni kontrol et', { exact: true }).click()
    await expect(page.getByText(use.explanation, { exact: true })).toBeVisible()
    const saved = await storedLearning(page)
    const attempts = saved.attempts.filter(({ conceptId }) => conceptId === id)
    expect(usedAnswerSupport(attempts.find(({ exerciseId }) => exerciseId === recognize.id)!)).toBe(true)
    expect(independentCorrect(attempts.find(({ exerciseId }) => exerciseId === recall.id)!)).toBe(true)
    expect(attempts.find(({ exerciseId }) => exerciseId === use.id)?.evidence.outcome).toBe('review_required')
    const due = '2026-12-04T08:00:00.000Z'
    expect(saved.reviews.find(({ cardId }) => cardId === id)?.dueAt).toBe(due)

    await page.clock.setFixedTime(new Date('2026-12-04T07:59:59.999Z'))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kelimeleri tekrar et' })).toHaveCount(0)
    await page.clock.setFixedTime(new Date(due))
    await page.reload()
    await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
    await expect(page.getByText(entry.delayedRecall.prompt, { exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Hatırladığın ifade' }).fill(entry.card.term)
    await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
    await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
    const reviewed = await storedLearning(page)
    expect(reviewed.reviewHistory.at(-1)).toMatchObject({ cardId: id, result: 'remembered', mode: 'typed', at: due })
    expect(reviewed.attempts).toEqual(saved.attempts)
  })
}

for (const [language, cardId, wrong, explanation] of [
  ['en', 'en.pool-wave2-b1.deadline.card', 'appointment', 'Appointment bir görüşme randevusudur.'],
  ['ru', 'ru.pool-foundations-a1.cup.card', 'чашку', 'Нужна чистая ... burada yalın чашка ister.'],
  ['es', 'es.pool-foundations-a1.cold.card', 'fría', 'Cümlede nitelediğin isim té ve eril.'],
] as const) {
  test(`Paket 5B ${language} contextual review explains an observed mistake`, async ({ page }) => {
    const course = catalog[language]
    const estimate = language === 'en' ? 'B1' : 'A1'
    const state = finishPlacement(initialState({ ...profile, language, estimate, target: estimate }),
      course, language === 'es' ? null : sampleAnswers(course.placement), '2026-12-02T08:00:00.000Z')
    await restore(page, { ...state, reviews: [{ cardId, step: 0, introducedAt: state.placementAt!, dueAt: at }] })
    const entry = vocabularyIndex(course).get(cardId)!
    const review = vocabularyReviewExercise(entry)!
    await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
    await expect(page.getByText(review.prompt, { exact: true })).toBeVisible()
    await expect(page.getByText(entry.learning!.recall.prompt, { exact: true })).toHaveCount(0)
    await expect(page.getByText(explanation, { exact: false })).toHaveCount(0)
    await page.getByRole('textbox', { name: 'Hatırladığın ifade' }).fill(wrong)
    await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
    await expect(page.getByText(explanation, { exact: false })).toBeVisible()
    await expect(page.getByText('Bu ifade için kısa bir tekrar planlanacak.')).toBeVisible()
    await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
    expect((await storedLearning(page)).reviewHistory.at(-1)).toMatchObject({ cardId, answer: wrong, result: 'again' })
  })
}

test('Paket 4B offline production cache decodes every approved synthetic replacement', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  const files = Object.values(yearOneTts).map(({ file }) => file)
  const decoded = await page.evaluate(async (names) => {
    const cacheName = (await caches.keys()).find((key) => key.startsWith('language-os-'))
    if (!cacheName) throw new Error('Missing production offline cache')
    const cache = await caches.open(cacheName)
    const entries = await cache.keys()
    const audio = new AudioContext()
    try {
      return await Promise.all(names.map(async (name) => {
        const prefix = name.replace(/\.mp3$/u, '-')
        const request = entries.find(({ url }) => new URL(url).pathname.split('/').at(-1)?.startsWith(prefix))
        if (!request) throw new Error(`Uncached asset: ${name}`)
        const response = await fetch(request)
        const buffer = await audio.decodeAudioData(await response.arrayBuffer())
        return { name, duration: buffer.duration }
      }))
    } finally { await audio.close() }
  }, files)
  expect(decoded).toHaveLength(24)
  expect(decoded.every(({ duration }) => duration > 1)).toBe(true)
})

for (const [language, cardId, answer] of [
  ['en', 'en.opinion.word.1', 'propose a change'],
  ['ru', 'ru.pool-foundations-a1.cheese.card', 'сыра'],
  ['es', 'es.horario-servicio.word.3', 'estar abierta'],
] as const) {
  test(`Paket 5C ${language} opens and records the new contextual review from the daily plan`, async ({ page }) => {
    const course = catalog[language]
    const state = finishPlacement(initialState({ ...profile, language }), course,
      language === 'es' ? null : sampleAnswers(course.placement), '2026-12-02T08:00:00.000Z')
    const entry = vocabularyIndex(course).get(cardId)!
    const review = vocabularyReviewExercise(entry)!
    await restore(page, { ...state, reviews: [{ cardId, step: 0, introducedAt: state.placementAt!, dueAt: at }] })
    await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
    await expect(page.getByText(review.prompt, { exact: true })).toBeVisible()
    await expect(page.getByText(entry.learning!.recall.prompt, { exact: true })).toHaveCount(0)
    const input = page.getByRole('textbox', { name: 'Hatırladığın ifade' })
    await expect(input).toHaveValue('')
    await input.fill(answer)
    await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
    await expect(page.getByText('Doğru hatırladın.')).toBeVisible()
    await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
    expect((await storedLearning(page)).reviewHistory.at(-1)).toMatchObject({ cardId, answer, result: 'remembered' })
  })
}

test('Paket 5C resumes a Russian review on the old prompt and grades the original case', async ({ page }) => {
  const course = catalog.ru
  const cardId = 'ru.pool-foundations-a1.cheese.card'
  const entry = vocabularyIndex(course).get(cardId)!
  const state = finishPlacement(initialState({ ...profile, language: 'ru' }), course,
    sampleAnswers(course.placement), '2026-12-02T08:00:00.000Z')
  await restore(page, { ...state, reviews: [{ cardId, step: 0, introducedAt: state.placementAt!, dueAt: at }],
    studyDrafts: [{
      id: 'd322828e-a794-4fe1-9004-c4a4f507c3dd', task: { kind: 'review', cardId },
      reason: 'due_review', itemIds: [cardId], contentVersion: 2, contentRevision: studyContentRevision([entry.card, entry.learning]),
      openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0, supports: {},
      answers: { [cardId]: 'сыр' }, budget: 15, minutes: 1,
    }] })
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await expect(page.getByText(entry.learning!.recall.prompt, { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Hatırladığın ifade' })).toHaveValue('сыр')
  await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
  await expect(page.getByText('Doğru hatırladın.')).toBeVisible()
  await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
  expect((await storedLearning(page)).reviewHistory.at(-1)).toMatchObject({ cardId, answer: 'сыр', result: 'remembered' })
})
