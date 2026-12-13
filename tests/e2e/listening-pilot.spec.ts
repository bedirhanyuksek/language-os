import { expect, test, type Page } from '@playwright/test'
import { listeningPilotFor } from '../../src/content/assessment/listening-pilot'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openPilot(page: Page, language: 'en' | 'ru') {
  await page.goto('/')
  await page.getByRole('radio', { name: language === 'en' ? /İngilizce/ : /Rusça/ }).check()
  await page.getByLabel('Tahmini seviyen').selectOption('A1')
  await page.getByLabel('Hedef seviyen').selectOption('B2')
  await button(page, 'Başlangıç taramasına geç').click()
  await button(page, 'Öğretime geç').click()
  await page.getByRole('button', { name: /^Dinleme / }).click()
  await button(page, 'Dinleme değerlendirmesini başlat').click()
  await expect(page.getByRole('heading', { name: 'Dinleme değerlendirmesi' })).toBeVisible()
}

async function playRecording(page: Page) {
  await page.getByLabel('Pilot ses kaydını dinle').evaluate(async (node) => {
    const media = node as HTMLAudioElement
    media.playbackRate = 4
    const ended = new Promise<void>((resolve, reject) => {
      media.addEventListener('ended', () => resolve(), { once: true })
      media.addEventListener('error', () => reject(new Error('Audio could not be played')), { once: true })
    })
    await media.play()
    await ended
  })
}

for (const language of ['en', 'ru'] as const) {
  test(`${language} plays the local pilot offline, resumes the draft and shows one source on the profile`, async ({ page, context }) => {
    const pilot = listeningPilotFor(language)!
    await openPilot(page, language)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await context.setOffline(true)
    await page.reload()
    await button(page, 'Gelişimim').click()
    await page.getByRole('button', { name: /^Dinleme / }).click()
    await button(page, 'Dinlemeye devam et').click()
    if (language === 'ru') await expect(page.getByLabel('Pilot ses kaydını dinle')).toHaveAttribute('src', /\.silero-.*\.mp3$/)
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(page.getByText(pilot.transcript, { exact: true })).toHaveCount(0)
    await playRecording(page)
    await expect(page.getByText('Tamamlanan dinleme: 1')).toBeVisible()
    const first = page.getByRole('radio', { name: pilot.questions[0].exercise.accepted, exact: true })
    await first.check()
    await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
    await button(page, 'Şimdilik geç').click()
    await page.getByRole('button', { name: /^Dinleme / }).click()
    await button(page, 'Dinlemeye devam et').click()
    await expect(first).toBeChecked()
    await expect(page.getByText(pilot.transcript, { exact: true })).toHaveCount(0)
    const second = pilot.questions[1].exercise
    await page.getByRole('radio', { name: second.options.find((option) => option !== second.accepted), exact: true }).check()
    await button(page, 'Yanıtları değerlendir').click()
    await expect(page.getByText('1 kayıt · 1/2 doğru · 1 tamamlanan dinleme')).toBeVisible()
    await expect(page.getByText(pilot.transcript, { exact: true })).toBeHidden()
    await page.getByText('Transkripti ve açıklamaları göster', { exact: true }).click()
    await expect(page.getByText(pilot.transcript, { exact: true })).toBeVisible()
    await button(page, 'Gelişimime dön').click()
    await page.getByRole('button', { name: /^Dinleme / }).click()
    await expect(page.getByRole('main')).toContainText('Bağımsız dinleme')
    await expect(page.getByRole('main')).not.toContainText('Düşük güven')
  })
}

test.describe('pilot audio unavailable', () => {
  test.use({ serviceWorkers: 'block' })

  test('Silero failure falls back to the original offline asset without counting playback', async ({ page, context }) => {
    await context.route(/ru\.assess\.a1\.l2\.[a-f0-9]{12}\.silero-.*\.mp3$/, (route) => route.abort())
    await openPilot(page, 'ru')
    const player = page.getByLabel('Pilot ses kaydını dinle')
    await expect(player).toHaveAttribute('src', /\.silero-.*\.mp3$/)
    await player.evaluate((node) => (node as HTMLAudioElement).play().catch(() => undefined))
    await expect(page.getByText('Yedek ses hazır. Dinlemek için oynat düğmesine bas.')).toBeVisible()
    await expect(player).toHaveAttribute('src', /ru\.assess\.a1\.l2-.*\.mp3$/)
    await expect(page.getByRole('radio')).toHaveCount(0)
    await playRecording(page)
    await expect(page.getByText('Tamamlanan dinleme: 1')).toBeVisible()
  })

  test('unavailable audio stays unscored until the learner chooses transcript practice', async ({ page, context }) => {
    const pilot = listeningPilotFor('ru')!
    await context.route('**/ru.assess.a1.l2*.mp3', (route) => route.abort())
    await openPilot(page, 'ru')
    await page.getByLabel('Pilot ses kaydını dinle').evaluate((node) => (node as HTMLAudioElement).play().catch(() => undefined))
    await expect(page.getByText('Yedek ses hazır. Dinlemek için oynat düğmesine bas.')).toBeVisible()
    await page.getByLabel('Pilot ses kaydını dinle').evaluate((node) => (node as HTMLAudioElement).play().catch(() => undefined))
    await expect(page.getByText('Ses kaydı açılamadı.')).toBeVisible()
    await expect(page.getByLabel('Pilot ses kaydını dinle')).toHaveCount(0)
    await expect(page.getByRole('radio')).toHaveCount(0)
    await button(page, 'Şimdilik geç').click()
    await page.getByRole('button', { name: /^Dinleme / }).click()
    await expect(button(page, 'Dinleme sonucunu aç')).toHaveCount(0)
    await button(page, 'Dinlemeye devam et').click()
    await button(page, 'Transkriptle çalışmaya geç').click()
    for (const { exercise } of pilot.questions) {
      await page.getByRole('radio', { name: exercise.accepted, exact: true }).check()
    }
    await button(page, 'Yanıtları değerlendir').click()
    await expect(page.getByText('Transkript yardımıyla · Sentetik ses')).toBeVisible()
    await expect(page.getByText('1 kayıt · 2/2 doğru · 0 tamamlanan dinleme')).toBeVisible()
  })
})
