import { catalog as indexedCatalog } from '../../src/content/catalog'
import { vocabularyPool } from '../../src/content/vocabulary'
import { buildOpenReviewRequest, openReviewInput } from '../../src/domain/open-review'
import { expect, test } from '@playwright/test'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'
import { finishPlacement, finishPoolVocabulary, poolVocabularyTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { sampleAnswers } from '../teaching-fixture'

test('choosing instruction preserves overdue reviews and distinguishes an opened word from learned vocabulary', async ({ page }) => {
  const at = '2026-11-20T10:00:00.000Z'
  const course = catalog.en
  const state = finishPlacement(initialState({
    id: '3320d688-4265-4aba-b198-0ff90807cd31', language: 'en', estimate: 'B1', target: 'C1', minutes: 30,
    goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, sampleAnswers(course.placement), at)
  const reviews = course.unit.lessons.flatMap(({ vocabulary }) => vocabulary).slice(0, 8).map(({ id }) => ({
    cardId: id, step: 0, dueAt: '2026-11-19T10:00:00.000Z', introducedAt: '2026-11-18T10:00:00.000Z',
  }))
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'program.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup({ ...state, reviews })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByText('Neden bu çalışma?', { exact: true }).click()
  await page.getByText('Bugünkü çalışma sırası', { exact: true }).click()
  await expect(page.locator('details[aria-label="Günlük çalışma sırası"]')).toContainText('Vadesi gelen tekrar')
  await page.getByRole('button', { name: /Kelime edinimi · \d+ ifade ile devam et/ }).click()
  await expect(page.getByRole('group', { name: /Anlamı bağlamdan çıkar/ })).toContainText('lead a workshop')
  await expect(page.getByRole('button', { name: 'Yanıtı kaydet', exact: true })).toBeVisible()
  expect((await storedLearning(page)).attempts).toEqual(state.attempts)
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Yanıtı kaydet', exact: true })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.reviews).toEqual(reviews)
  expect(saved.reviewHistory).toEqual([])
  expect(saved.attempts).toEqual(state.attempts)
  await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
  await expect(page.getByText('lead a workshop', { exact: true })).toHaveCount(0)
  expect((await storedLearning(page)).attempts).toEqual(state.attempts)
})

test('measured time and the daily plan stay separate through continuation and stopping', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const course = catalog.en
  const placed = finishPlacement(initialState({
    id: '3320d688-4265-4aba-b198-0ff90807cd31', language: 'en', estimate: 'B1', target: 'B2', minutes: 30,
    goals: ['general', 'professional', 'exam'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, sampleAnswers(course.placement), '2026-11-30T10:00:00.000Z')
  const state = { ...placed, activity: [{ id: 'prior', kind: 'lesson' as const, itemId: 'en.experience', at, minutes: 28, elapsedSeconds: 538 }] }
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'program-v3.json', mimeType: 'application/json', buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Günlük plan tamamlandı' })).toHaveCount(0)
  await expect(page.getByText(/Sırada kayıttan anlama çalışması/)).toBeVisible()
  const meter = page.getByRole('progressbar', { name: 'Ölçülen etkin süre hedefi' })
  await expect(meter).toHaveAttribute('value', '538')
  await expect(meter).toHaveAttribute('max', '1800')
  await expect(page.getByText('28 dk', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '30 dakikalık hedefime devam et', exact: true }).click()
  await expect(page.getByText('Bugünkü çalışma', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dinleme çalışması', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await page.getByRole('button', { name: 'Bugünlük bitir', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Bugünlük bitti' })).toBeVisible()
  await page.reload()
  await expect(meter).toHaveAttribute('value', '538')
  await expect(page.getByRole('heading', { name: 'Bugünlük bitti' })).toBeVisible()
  await page.getByRole('button', { name: 'Ek çalışmaya devam et', exact: true }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  expect((await storedLearning(page)).activity).toEqual(state.activity)
})

test('an open answer stays in progress for later review and never holds the daily plan', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const course = indexedCatalog.en
  const placed = finishPlacement(initialState({
    id: 'd69b04ee-be27-438e-877a-16fb7cd72b13', language: 'en', estimate: 'B1', target: 'B2',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), course, sampleAnswers(course.placement), at)
  const cardId = vocabularyPool(course).values().next().value!.card.id
  const state = finishPoolVocabulary(placed, course, [cardId], sampleAnswers(poolVocabularyTasks(course, [cardId])),
    at, 'Europe/Istanbul', undefined, undefined, { opened: true })
  const attempt = state.attempts.at(-1)!
  const request = buildOpenReviewRequest(course, attempt, attempt.openReview!)
  const report = { ...openReviewInput(request, attempt.openReview!).output, corrections: [], revision: 'Yer bilgisini daha açık belirt.' }
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'review.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan', exact: true })).toBeVisible()
  const openSavedAnswer = async () => {
    await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
    await page.getByRole('button', { name: /^Kelime\b/ }).click()
    await page.getByText('Açık yanıtlarım', { exact: true }).click()
    await page.locator('summary').filter({ hasText: /^(İnceleme bekliyor|İncelendi · Geri bildirim hazır) · 1$/ }).click()
    await page.getByRole('button', { name: attempt.openReview!.prompt, exact: true }).click()
  }
  await openSavedAnswer()
  await expect(page.getByRole('heading', { name: 'İnceleme bekliyor', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'İnceleme iste' }).click()
  await page.getByText('ChatGPT’de aç ve raporu içe aktar').click()
  await page.getByRole('textbox', { name: 'JSON geri bildirim raporu' }).fill(JSON.stringify(report))
  await page.getByRole('button', { name: 'Raporu doğrula ve kaydet' }).click()
  await expect(page.getByRole('heading', { name: 'İncelendi · Geri bildirim hazır' })).toBeVisible()
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan', exact: true })).toBeVisible()
  await page.reload()
  await openSavedAnswer()
  await expect(page.getByText(report.revision, { exact: true })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.attempts.at(-1)?.evidence).toEqual(attempt.evidence)
  expect(saved.attempts.at(-1)?.answer).toEqual(attempt.answer)
  expect(saved.activity).toEqual(state.activity)
})

test('explicit next curriculum lesson after nominal completion stays extra', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const placed = finishPlacement(initialState({
    id: '08953f4d-0191-4cb3-aa15-0678d87c1991', language: 'es', estimate: 'A1', target: 'A2', minutes: 5,
    goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), catalog.es, null, at)
  const state = { ...placed, activity: [
    { id: 'finished', kind: 'lesson' as const, itemId: 'es.saludos', at, minutes: 5, elapsedSeconds: 300 },
  ] }
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'extra.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Süre hedefi tamamlandı' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ek çalışmaya devam et', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Sonraki müfredat dersi/ }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Örneklerle başla', exact: true }).click()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await page.locator('fieldset[id="es.saludos.form.1.guided.1"]').getByRole('textbox').fill('Buenos')
  await page.locator('fieldset[id="es.saludos.form.2.guided.1"]').getByRole('textbox').fill('llamo')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByRole('heading', { name: 'Ders sonucu' })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.activity[0]).toEqual(state.activity[0])
  expect(saved.activity.at(-1)).toMatchObject({ extraDay: '2026-12-01', minutes: 5 })
})
