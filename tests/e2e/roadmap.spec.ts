import { expect, test } from '@playwright/test'
import { finishPlacement } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { sampleAnswers } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { restoreLegacy } from './legacy-profile'
import { storedLearning } from './teaching'

test('browses levels and groups, and hands an eligible lesson to the study center @smoke', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-20T10:00:00.000Z'))
  await page.goto('/')
  await restoreLegacy(page, catalog.es, { minutes: 15, days: [1, 3, 5] })
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
  const original = await storedLearning(page)
  const navigation = page.getByRole('navigation', { name: 'Ana menü' })
  await navigation.getByRole('button', { name: 'Öğrenme Yolum', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Öğrenme Yolum', exact: true })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Öğrenme Yolum' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.roadmap-lesson')).toHaveCount(0)
  await page.getByRole('button', { name: 'Günlük iletişim', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Günlük iletişim', exact: true })).toBeFocused()
  await expect(page.locator('[aria-current="step"]')).toContainText(catalog.es.unit.lessons[0].title)
  const locked = page.locator('.roadmap-lesson').filter({ has: page.locator('.roadmap-title').filter({ hasText: 'Kimlik ve durum' }) })
  await expect(locked.getByText(/Önce tamamla:/)).toBeVisible()
  await expect(locked.getByRole('button')).toHaveCount(0)
  expect(await page.locator('.roadmap-lesson').count()).toBeLessThanOrEqual(6)
  await page.getByRole('button', { name: 'Gruplara dön', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: 'Günlük iletişim', exact: true })).toBeFocused()
  await expect(page.locator('.roadmap-lesson')).toHaveCount(0)
  await page.getByRole('button', { name: 'C2', exact: true }).click()
  await expect(page.getByText('Bu seviyede ders henüz yayımlanmadı.', { exact: true })).toBeVisible()
  await page.getByText('Çalışma hızına göre rota tahmini', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Bu hafta', exact: true })).toBeVisible()
  await expect(page.getByText('Günde 15 dk × haftada 3 seçili çalışma günü = 45 dk/hafta.')).toBeVisible()
  await page.getByRole('button', { name: 'A1', exact: true }).click()
  await page.getByRole('button', { name: 'Günlük iletişim', exact: true }).click()
  await page.getByRole('button', { name: /Bu konuda çalış · Selamlaş ve kendini tanıt/ }).click()
  await expect(page.getByRole('heading', { name: 'Çalışma Merkezi', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Konuya göre çalışma' })).toBeVisible()
  await expect(page.locator('.center-topic')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: /Selamlaş ve kendini tanıt/ })).toBeVisible()
  await page.getByRole('button', { name: /^Kelimeleri öğren/ }).click()
  await expect(page.getByRole('button', { name: 'Başla', exact: true })).toBeEnabled()
  expect(await storedLearning(page)).toEqual(original)
})

test('switches the language from the roadmap without changing learning evidence', async ({ page }) => {
  const at = '2026-11-29T10:00:00.000Z'
  const russian = finishPlacement(initialState({ id: 'e286470a-7d0c-4a5b-9ebc-aa23c4696415', language: 'ru',
    estimate: 'A1', target: 'A2', minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  catalog.ru, sampleAnswers(catalog.ru.placement), at)
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await restoreLegacy(page, catalog.en, { estimate: 'B1', target: 'B2' })
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
  const english = await storedLearning(page)
  await page.evaluate((state) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('language-os')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const database = open.result
      const transaction = database.transaction('workspace', 'readwrite')
      transaction.objectStore('workspace').put({ key: 'ru', state })
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    }
  }), russian)
  await page.getByRole('button', { name: 'Öğrenme Yolum', exact: true }).click()
  await page.getByLabel('Çalışma dili').selectOption('ru')
  await expect(page.getByText('Rusça · Hedefin A2', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Öğrenme Yolum' })).toBeVisible()
  await page.getByRole('button', { name: 'A2', exact: true }).click()
  await expect(page.locator('.roadmap-lesson')).toHaveCount(0)
  await page.getByLabel('Çalışma dili').selectOption('en')
  await expect(page.getByText('İngilizce · Hedefin B2', { exact: true })).toBeVisible()
  expect(await storedLearning(page)).toEqual(english)
})
