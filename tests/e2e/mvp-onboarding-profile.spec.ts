import { expect, test, type Page } from '@playwright/test'
import type { LearningState } from '../../src/domain/state'
import { catalog } from './catalog-fixture'

test.setTimeout(60_000)

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const continueUntilPlaced = async (page: Page) => {
  for (let index = 0; index < 18 && !(await stored(page)).placementAt; index++) {
    const previousCount = (await stored(page)).placementTrack?.samples.length ?? 0
    await button(page, 'Bilmiyorum').click()
    await expect.poll(async () => (await stored(page)).placementTrack?.samples.length ?? 0).toBeGreaterThan(previousCount)
  }
  expect((await stored(page)).placementAt).toBeTruthy()
  await expect(page.getByRole('heading', { name: 'Tarama tamamlandı', exact: true })).toBeVisible()
}

async function stored(page: Page): Promise<LearningState> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('language-os')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('workspace', 'readonly')
      const read = transaction.objectStore('workspace').get('active')
      transaction.oncomplete = () => { db.close(); resolve(read.result.state) }
      transaction.onerror = () => { db.close(); reject(transaction.error) }
    }
  }))
}

async function startUnknownEnglishProfile(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'))
  await page.goto('/')
  await page.getByRole('radio', { name: /İngilizce/ }).check()
  await page.getByLabel('Seviyemi henüz bilmiyorum').check()
  await page.getByLabel('Hedef seviyen').selectOption('A2')
  await page.getByLabel('Günlük süre (dk)').fill('15')
  await page.getByLabel('Genel dil becerisi').uncheck()
  await page.getByLabel('Profesyonel iletişim').check()
  await page.getByLabel('Okuma', { exact: true }).check()
  await button(page, 'Başlangıç taramasına geç').click()
  await expect(page.getByRole('heading', { name: 'Başlangıç taraması', exact: true })).toBeVisible()
}

test('unknown estimate screening resumes, starts the recommended lesson, and keeps preference edits after reload @smoke', async ({ page }) => {
  await startUnknownEnglishProfile(page)
  await button(page, 'Bilmiyorum').click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples.length ?? 0).toBe(1)
  expect((await stored(page)).placementTrack?.samples[0]).toMatchObject({ itemId: 'en.assess.start.g1', status: 'unknown' })
  await button(page, 'Daha sonra devam et').click()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Başlangıç taraması', exact: true })).toBeVisible()
  await expect(page.locator('main fieldset[id="en.assess.start.r1"]')).toBeVisible()
  await continueUntilPlaced(page)

  const result = page.getByRole('heading', { name: 'Tarama özeti', exact: true }).locator('..')
  await expect(result).toContainText('Denediğin düzeyler · A1')
  await expect(result).toContainText('Dil bilgisi')
  await expect(result).toContainText('Kelime')
  await expect(result).toContainText('Okuma')
  await button(page, 'Gelişimime dön').click()
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
  await expect(page.locator('.skill-card')).toHaveCount(6)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect(page.getByText('Belirtilmedi', { exact: true })).toBeVisible()
  await expect(page.getByText('Yanıtlarımı incele', { exact: true })).toHaveCount(0)
  await expect(page.locator('main details')).toHaveCount(0)
  await page.getByRole('button', { name: /^Dinleme/ }).click()
  await expect(page.getByRole('heading', { name: 'Dinleme', exact: true })).toBeVisible()
  await expect(button(page, 'Dinleme değerlendirmesini başlat')).toBeVisible()
  await button(page, 'Gelişimime dön').click()
  await button(page, 'Tarama sonucunu aç').click()
  await expect(page.getByText('Yanıt kaydedilmedi', { exact: false })).toHaveCount(0)
  await button(page, 'Yanıtlarımı incele').click()
  await expect(page.getByRole('heading', { name: 'Tarama yanıtlarım' })).toBeVisible()
  await expect(page.getByText('Yanıt kaydedilmedi', { exact: false }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: /Tanışmada kişi ve fiil/ })).toBeVisible()
  await button(page, 'Tarama sonucuna dön').click()
  await button(page, 'Gelişimime dön').click()
  await button(page, 'Çalışmayı aç').first().click()
  const recommendedTitle = catalog.en.unit.lessons.find(({ id }) => id === 'en.identity')!.title
  await expect(page.getByRole('heading', { name: recommendedTitle, exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
  await button(page, 'Hedef ve beceri önceliklerini düzenle').click()
  await page.getByLabel('Hedef seviyen').selectOption('B1')
  await page.getByLabel('Günlük süre (dk)').fill('25')
  await page.getByLabel('Sınav hazırlığı').check()
  await page.getByLabel('Dinleme', { exact: true }).check()
  await button(page, 'Ayarları kaydet').click()
  await expect(page.getByText('Ayarlar kaydedildi.', { exact: true })).toBeVisible()
  await page.reload()
  const state = await stored(page)
  expect(state.profile).toMatchObject({ selfEstimateUnknown: true, target: 'B1', minutes: 25, goals: ['professional', 'exam'], prioritySkills: ['reading', 'listening'] })
  await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
  await expect(page.getByText('B1', { exact: true })).toBeVisible()
})

test('rescreening advances after an answer and resumes without archiving again', async ({ page }) => {
  await startUnknownEnglishProfile(page)
  await button(page, 'Bilmiyorum').click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples.length).toBe(1)
  await button(page, 'Öğretime geç').click()
  const before = await stored(page)
  const oldSamples = before.placementTrack!.samples
  const oldPlacementAt = before.placementAt
  const oldAttempts = before.attempts
  expect(oldSamples.length).toBeGreaterThan(0)
  expect(oldSamples[0]).toMatchObject({ itemId: 'en.assess.start.g1', status: 'unknown' })

  await button(page, 'Başlangıç taramasını yenile').click()
  await expect(page.getByRole('heading', { name: 'Başlangıç taramasını yenile', exact: true })).toBeVisible()
  await button(page, 'Bilmiyorum').click()
  await expect(page.getByText('2. soru · En fazla 18 soru', { exact: true })).toBeVisible()
  await button(page, 'Daha sonra devam et').click()
  await expect(button(page, 'Başlangıç taramasını yenile')).toHaveCount(0)
  await button(page, 'Başlangıç taramasına devam et').click()
  await expect(page.getByText('2. soru · En fazla 18 soru', { exact: true })).toBeVisible()
  const after = await stored(page)
  expect(after.placementAt).toBe(oldPlacementAt)
  expect(after.attempts).toEqual(oldAttempts)
  expect(after.placementHistory?.at(-1)?.samples).toEqual(oldSamples)
  expect(after.placementHistory).toHaveLength((before.placementHistory?.length ?? 0) + 1)
  expect(after.placementTrack?.samples).toHaveLength(1)
  expect(after.placementTrack?.origin).toBe('existing')
  expect(after.placementTrack?.policy).toBe('adaptive-v2')

  // Populate only this isolated Playwright profile with a larger archive.
  await button(page, 'Daha sonra devam et').click()
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('language-os')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('workspace', 'readwrite')
      const store = transaction.objectStore('workspace')
      const read = store.get('active')
      read.onsuccess = () => {
        const active = read.result as { state: LearningState }
        const source = active.state.placementHistory![0]
        const others = Array.from({ length: 20 }, (_, index) => {
          const at = new Date(Date.parse(source.startedAt) + (index + 1) * 1000).toISOString()
          return { ...source, origin: 'existing' as const, startedAt: at, completedAt: at, finishedAt: undefined, samples: [] }
        })
        store.put({ ...active, state: { ...active.state, placementHistory: [source, ...others] } })
      }
      transaction.oncomplete = () => { db.close(); resolve() }
      transaction.onerror = () => { db.close(); reject(transaction.error) }
    }
  }))
  await page.reload()
  await button(page, 'Gelişimim').click()
  await expect(page.locator('.skill-card')).toHaveCount(6)
  await expect(page.locator('main details')).toHaveCount(0)
  await expect(button(page, 'Sonucu aç')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await button(page, 'Değerlendirme geçmişim').click()
  await expect(page.getByRole('heading', { name: 'Değerlendirme geçmişim' })).toBeVisible()
  await expect(button(page, 'Sonucu aç')).toHaveCount(10)
  await button(page, 'Sonraki').click()
  await expect(button(page, 'Sonucu aç')).toHaveCount(10)
  await button(page, 'Sonraki').click()
  await expect(button(page, 'Sonucu aç')).toHaveCount(1)
  await button(page, 'Sonucu aç').click()
  await button(page, 'Yanıtlarımı incele').click()
  await expect(page.getByRole('heading', { name: 'Tarama yanıtlarım' })).toBeVisible()
})
