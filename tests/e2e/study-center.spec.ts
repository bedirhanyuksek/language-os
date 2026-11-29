import { expect, test, type Page } from '@playwright/test'
import { finishPlacement } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const now = '2026-11-30T10:00:00.000Z'
const course = catalog.es

async function openWithBackup(page: Page, minutesDone = 0) {
  const learner = finishPlacement(initialState({
    id: 'edfad9d3-337e-471f-8a24-37dcc5e3da76', language: 'es', estimate: 'A1', target: 'A2', minutes: 5,
    goals: ['general'], days: [1, 2, 3, 4, 5],
  }), course, null, now)
  const state = minutesDone ? { ...learner, activity: [{ id: 'old.work', kind: 'lesson', itemId: 'es.saludos',
    at: now, minutes: minutesDone }] } : learner
  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'center-v2.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 2, state })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
}

async function center(page: Page) {
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Çalışma Merkezi', exact: true })).toBeVisible()
}

test('starts extra vocabulary before the daily target, resumes and shows separate history', async ({ page }) => {
  await openWithBackup(page)
  await center(page)
  await expect(page.getByRole('heading', { name: 'Önerilen çalışmalar' })).toBeVisible()
  await page.getByLabel('Ek çalışma süresi').selectOption('5')
  await page.getByRole('button', { name: 'Beceriye göre çalışma' }).click()
  await page.getByRole('button', { name: 'Kelime', exact: true }).click()
  await page.getByRole('button', { name: /Başla · Bağımsız kelime çalışması/ }).click()
  await expect(page.getByRole('heading', { name: 'botella reutilizable' })).toBeVisible()
  await page.getByRole('button', { name: 'Kelimeyi çalış' }).click()
  await page.getByRole('radio', { name: 'yeniden kullanılabilir şişe' }).check()
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await page.getByPlaceholder('Yanıtını yaz…').fill('botella reutilizable')
  await expect.poll(async () => (await storedLearning(page)).studyDrafts?.[0]?.answers['es.pool-everyday.1.card.recall'])
    .toBe('botella reutilizable')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Yarım kalan ek çalışma' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Günlük hedef tamamlandı' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Devam et', exact: true }).click()
  await expect(page.getByPlaceholder('Yanıtını yaz…')).toHaveValue('botella reutilizable')
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await page.getByRole('textbox', { name: 'Yanıtın' }).fill('Voy a llevar una botella reutilizable a la excursión.')
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await expect(page.getByText('İnceleme bekliyor', { exact: true })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.activity).toMatchObject([{ kind: 'vocabulary', extraOrigin: 'center' }])
  expect(saved.profile.minutes).toBe(5)
  expect(saved.reviews).toMatchObject([{ cardId: 'es.pool-everyday.1.card', dueAt: '2026-12-01T10:00:00.000Z' }])

  await center(page)
  await page.getByText('Ek çalışma geçmişi', { exact: true }).click()
  await expect(page.locator('details[open]')).toContainText('Bağımsız kelime çalışması')
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Selamlaş ve kendini tanıt/ })).toBeVisible()
  await expect(page.getByText(/Günlük hedef 5 dk · Tamamlanan tahmini süre 0 dk/)).toBeVisible()
})

test('completed target keeps continuation and center filters lead to an actual grammar lesson', async ({ page }) => {
  await openWithBackup(page, 5)
  await expect(page.getByRole('button', { name: 'Öğrenmeye devam et' })).toBeVisible()
  await center(page)
  await page.getByLabel('Ek çalışma süresi').selectOption('5')
  await page.getByRole('button', { name: 'Konuya göre çalışma' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('A1')
  await page.getByLabel('Konu grubu').selectOption('Günlük iletişim')
  await page.getByLabel('Konu ara').fill('Kimlik ve durum')
  await expect(page.getByText(/Önce tamamla: Selamlaş ve kendini tanıt/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Başla · Kimlik ve durum/ })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('C2')
  await expect(page.getByText('Bu filtrelerle eşleşen yayımlanmış konu yok.')).toBeVisible()

  await page.getByRole('button', { name: 'Beceriye göre çalışma' }).click()
  await page.getByRole('button', { name: 'Dinleme', exact: true }).click()
  await expect(page.getByText(/Bu beceride şu anda/)).toBeVisible()
  await page.getByRole('button', { name: 'Dil bilgisi', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: /Başla · Selamlaş ve kendini tanıt/ }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await page.locator('fieldset[id="es.saludos.form.1.guided.1"]').getByRole('textbox').fill('Buenos')
  await page.locator('fieldset[id="es.saludos.form.2.guided.1"]').getByRole('textbox').fill('llamo')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Günlük hedef tamamlandı' })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.activity.at(-1)).toMatchObject({ itemId: 'es.saludos', extraOrigin: 'center' })
  expect(saved.attempts.filter(({ lessonId }) => lessonId === 'es.saludos')).toHaveLength(2)
})
