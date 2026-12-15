import { expect, test, type Page } from '@playwright/test'
import { finishPlacement } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const now = '2026-11-30T10:00:00.000Z'
const course = catalog.es

async function openWithBackup(page: Page, minutesDone = 0, dueReview = false) {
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
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 2, state: dueReview ? { ...state, reviews: [{
      cardId: 'es.pool-everyday.1.card', introducedAt: '2026-11-29T10:00:00.000Z', dueAt: now, step: 0,
    }] } : state })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
}

async function center(page: Page) {
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Çalışma Merkezi', exact: true })).toBeVisible()
}

test('starts extra vocabulary before the daily target, resumes and shows separate history @smoke', async ({ page }) => {
  await openWithBackup(page)
  await center(page)
  const before = await storedLearning(page)
  await expect(page.getByRole('heading', { name: 'Ne çalışmak istersin?' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Ek çalışma süresi' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Başla', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Eksiklerimi çalış', exact: true }).click()
  await expect(page.getByText('Şu anda bekleyen tekrar veya eksik konu yok.')).toBeVisible()
  await page.getByRole('button', { name: 'Başka çalışma seç' }).click()
  await page.getByRole('button', { name: 'Kelime', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Ek çalışma süresi' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
  await page.getByRole('radio', { name: '5 dk', exact: true }).check()
  expect(await storedLearning(page)).toEqual(before)
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'botella reutilizable' })).toHaveCount(0)
  await page.getByRole('radio', { name: 'yeniden kullanılabilir şişe' }).check()
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await expect(page.getByText('Bağlamdaki anlamı buldun.')).toBeVisible()
  await expect.poll(async () => (await storedLearning(page)).studyDrafts?.[0]?.answers['es.pool-everyday.1.card.recognize'])
    .toBe('yeniden kullanılabilir şişe')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Yarım kalan ek çalışma' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Süre hedefi tamamlandı' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click()
  await expect(page.getByText('Bağlamdaki anlamı buldun.')).toBeVisible()
  await page.getByRole('button', { name: 'Çalışmayı bitir' }).click()
  await expect(page.getByRole('heading', { name: 'Kelime çalışmasının sonucu' })).toBeVisible()
  await expect(page.getByText('İnceleme bekliyor', { exact: true })).toHaveCount(0)
  const saved = await storedLearning(page)
  expect(saved.activity).toMatchObject([{ kind: 'vocabulary', extraOrigin: 'center' }])
  expect(saved.profile.minutes).toBe(5)
  expect(saved.attempts.map(({ evidence }) => evidence.observation)).toEqual(['recognition'])
  expect(saved.reviews).toMatchObject([{ cardId: 'es.pool-everyday.1.card', dueAt: '2026-12-01T10:00:00.000Z' }])

  await center(page)
  await page.getByText('Ek çalışma geçmişi', { exact: true }).click()
  await expect(page.locator('details[open]')).toContainText('Bağımsız kelime çalışması')
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Selamlaş ve kendini tanıt/ })).toBeVisible()
  await expect(page.locator('.plan-budget')).toContainText('Henüz ölçülmedi / 5 dk')
})

test('legacy estimated minutes keep continuation and center filters lead to an actual grammar lesson', async ({ page }) => {
  await openWithBackup(page, 5)
  await expect(page.getByRole('button', { name: '5 dakikalık hedefime devam et' })).toBeVisible()
  await center(page)
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('A1')
  await page.getByLabel('Konu grubu').selectOption('Günlük iletişim')
  await page.getByLabel('Konu ara').fill('Kimlik ve durum')
  await expect(page.getByText(/Önce tamamla: Selamlaş ve kendini tanıt/)).toBeVisible()
  await expect(page.locator('.center-topic button')).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('C2')
  await expect(page.getByText('Bu seçimle eşleşen konu yok.')).toBeVisible()

  await page.getByRole('button', { name: 'Başka çalışma seç' }).click()
  await page.getByRole('button', { name: 'Dinleme', exact: true }).click()
  await expect(page.getByText(/Bu beceride şu anda/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Başla', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Başka çalışma seç' }).click()
  await page.getByRole('button', { name: 'Gramer', exact: true }).click()
  await expect(page.locator('.center-list').getByRole('button', { name: /Selamlaş ve kendini tanıt/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Başka çalışma seç' }).click()
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('A1')
  await page.getByLabel('Konu grubu').selectOption('Günlük iletişim')
  await page.getByLabel('Konu ara').fill('Selamlaş')
  await page.getByRole('button', { name: /^Dersi çalış/ }).click()
  await page.getByRole('radio', { name: '5 dk', exact: true }).check()
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Örneklerle başla' }).click()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await page.locator('fieldset[id="es.saludos.form.1.guided.1"]').getByRole('textbox').fill('Buenos')
  await page.locator('fieldset[id="es.saludos.form.2.guided.1"]').getByRole('textbox').fill('llamo')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await page.getByRole('button', { name: 'Çalışma Merkezi’ne dön', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Konuya göre çalışma' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Seviye', exact: true })).toHaveValue('A1')
  await expect(page.getByLabel('Konu grubu')).toHaveValue('Günlük iletişim')
  await expect(page.getByLabel('Konu ara')).toHaveValue('Selamlaş')
  await page.getByRole('button', { name: /^(Alıştırma yap|Kelimeleri öğren)/ }).click()
  await expect(page.getByRole('radio', { name: '5 dk', exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await expect(page.getByRole('button', { name: '5 dakikalık hedefime devam et' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Ölçülen etkin süre hedefi' })).toHaveAttribute('value', '0')
  const saved = await storedLearning(page)
  expect(saved.activity.at(-1)).toMatchObject({ itemId: 'es.saludos', extraOrigin: 'center' })
  expect(saved.attempts.filter(({ lessonId }) => lessonId === 'es.saludos')).toHaveLength(2)
})

test('offers a due review as extra work without reopening or counting toward the daily target', async ({ page }) => {
  await openWithBackup(page, 5, true)
  await center(page)
  await page.getByRole('button', { name: 'Eksiklerimi çalış', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Yeni kelimeler/ })).toHaveCount(0)
  await page.getByRole('button', { name: /^Vadesi gelen kelimeler/ }).click()
  await page.getByRole('radio', { name: '5 dk', exact: true }).check()
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Hatırladığın ifade' }).fill('botella reutilizable')
  await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
  await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
  await expect(page.getByRole('heading', { name: 'Eksiklerimi çalış', exact: true })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.activity.at(-1)).toMatchObject({ kind: 'review', extraOrigin: 'center', extraDay: '2026-11-30' })
  expect(saved.activity.filter(({ extraDay }) => !extraDay).map(({ minutes }) => minutes)).toEqual([5])
  expect(saved.reviewHistory.at(-1)).toMatchObject({ cardId: 'es.pool-everyday.1.card', result: 'remembered' })
})
