import { expect, test } from '@playwright/test'
import { phaseTasks } from '../../src/domain/pedagogy'
import { finishLesson, finishPedagogy, finishPlacement, lessonTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { sampleAnswers, teachWords } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { restoreLegacy } from './legacy-profile'
import { storedLearning } from './teaching'

test('the daily action is in the first viewport and browsing does not record learning @smoke', async ({ page }, testInfo) => {
  const viewports = testInfo.project.name === 'mobile'
    ? [{ width: 360, height: 800 }, { width: 390, height: 844 }]
    : [{ width: 1440, height: 900 }]
  await page.setViewportSize(viewports[0])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-11-29T10:00:00.000Z'))
  await page.goto('/')
  await restoreLegacy(page, catalog.en, { estimate: 'B1', target: 'B2', minutes: 15 })
  const action = page.getByRole('button', { name: 'Çalışmayı aç', exact: true })
  await expect(action).toBeVisible()
  const learning = await storedLearning(page)
  const nav = page.getByRole('navigation', { name: 'Ana menü' })
  for (const viewport of viewports) {
    await page.setViewportSize(viewport)
    await nav.getByRole('button', { name: 'Bugün', exact: true }).click()
    await expect(action).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.curriculum-row')).toHaveCount(0)
    await expect(page.locator('.plan-cover button')).toHaveCount(1)
    const dailyGoal = page.getByRole('progressbar', { name: 'Günlük hedef' })
    await expect(dailyGoal).toHaveAttribute('max', '15')
    await expect(dailyGoal).toHaveAttribute('value', '0')
    await expect(page.getByRole('region', { name: 'Günlük çalışma özeti' }).getByText('Kayıt yok', { exact: true })).toBeVisible()
    const menuBox = (await nav.boundingBox())!
    if (viewport.width < 900) {
      expect(Math.round(menuBox.y + menuBox.height)).toBe(viewport.height)
      expect(menuBox.y).toBeGreaterThan((await action.boundingBox())!.y + (await action.boundingBox())!.height)
    } else {
      expect(menuBox.x + menuBox.width).toBeLessThan((await page.locator('main').boundingBox())!.x)
    }
    const today = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth,
      scroll: window.scrollY, actionTop: Math.round(document.querySelector('.plan-cover button')!.getBoundingClientRect().top),
    }))
    expect(today.width).toBe(viewport.width)
    expect(today.scroll).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`today-${viewport.width}.png`), animations: 'disabled' })

    await nav.getByRole('button', { name: 'Öğrenme Yolum', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Öğrenme Yolum' })).toBeVisible()
    await expect(page.locator('.roadmap-lesson')).toHaveCount(0)
    await expect(page.locator('.roadmap-group[data-current=true]')).toContainText('Güncel konu grubu')
    const roadmap = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth,
    }))
    expect(roadmap.width).toBe(viewport.width)
    await page.screenshot({ path: testInfo.outputPath(`roadmap-${viewport.width}.png`), animations: 'disabled' })
    console.log(JSON.stringify({ viewport, today, roadmap }))

    await nav.getByRole('button', { name: 'Gelişimim', exact: true }).click()
    await expect(page.locator('.progress-overview .skill-card')).toHaveCount(6)
    await expect(page.getByRole('heading', { name: 'Başlangıç tahmini' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Hedef seviyesi' })).toBeVisible()
    await expect(page.locator('.progress-overview').getByText('Değerlendirme bekliyor').first()).toBeVisible()
    await expect(page.getByText('Başlangıç değerlendirmesi ayrıntıları', { exact: true }).locator('..')).not.toHaveAttribute('open', '')
    await expect(page.getByRole('button', { name: 'Kelime çalış', exact: true })).toBeVisible()
    const progressViewport = await page.evaluate(() => ({ width: document.documentElement.scrollWidth,
      levelCards: [...document.querySelectorAll('.progress-level-card')].map((card) => Math.round(card.getBoundingClientRect().width)),
      skills: [...document.querySelectorAll('.progress-overview .skill-card')].map((card) => Math.round(card.getBoundingClientRect().width)),
    }))
    expect(progressViewport.width).toBe(viewport.width)
    console.log(JSON.stringify({ viewport, progressViewport }))
    await page.screenshot({ path: testInfo.outputPath(`progress-${viewport.width}.png`), animations: 'disabled', fullPage: true })
    await page.getByRole('button', { name: 'Kelime çalış', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Kelime', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kelime', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('group', { name: 'Ek çalışma süresi' })).toHaveCount(0)
    expect(await storedLearning(page)).toEqual(learning)
  }
})

test('completed instruction and pending retention stay distinct, and pool reviews have names', async ({ page }) => {
  const course = catalog.es
  const [lesson] = course.unit.lessons
  const at = '2026-11-29T10:00:00.000Z'
  const due = '2026-11-30T10:00:00.000Z'
  const cardId = 'es.pool-everyday.1.card'
  const starter = initialState({ id: 'b2c46450-f151-4bdf-b798-4f5d4011072e', language: 'es',
    estimate: 'A1', target: 'A2', minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  let learning = finishPlacement(starter, course, null, at)
  learning = finishLesson(learning, course, lesson, sampleAnswers(lessonTasks(learning, lesson)), at)
  learning = teachWords(learning, course, lesson, at)
  learning = finishLesson(learning, course, lesson, sampleAnswers(lessonTasks(learning, lesson)), at)
  learning = finishPedagogy(learning, course, lesson, 'transfer', sampleAnswers(phaseTasks(learning, lesson, 'transfer', at)), at)
  const reviews = [{ cardId, step: 0, introducedAt: at, dueAt: due }]

  await page.clock.setFixedTime(new Date('2026-11-30T09:59:59.999Z'))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'ux-progress.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup({ ...learning, reviews })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Öğrenme Yolum', exact: true }).click()
  const group = page.getByRole('button', { name: 'Günlük iletişim', exact: true })
  await expect(group.locator('progress')).toHaveAttribute('value', '1')
  await group.click()
  const row = page.locator('.roadmap-lesson').filter({ hasText: lesson.title }).first()
  await expect(row.getByText('Ders hedefi tamamlandı', { exact: true })).toBeVisible()
  await expect(row.getByText('Gecikmeli kontrol bekleniyor', { exact: true })).toBeVisible()
  await page.clock.setFixedTime(new Date(due))
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await page.getByRole('button', { name: 'Öğrenme Yolum', exact: true }).click()
  await page.getByRole('button', { name: 'Günlük iletişim', exact: true }).click()
  await expect(row.getByText('Gecikmeli kontrolün zamanı geldi', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
  await expect(page.locator('.progress-metrics').getByText(String(learning.activity.length), { exact: true })).toBeVisible()
  await page.getByText('Tekrar bekleyen 1 ifade', { exact: true }).click()
  await expect(page.getByText('botella reutilizable', { exact: true })).toBeVisible()
  expect((await storedLearning(page)).reviews).toEqual(reviews)
})
