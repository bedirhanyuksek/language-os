import { expect, test, type Page } from '@playwright/test'
import { beginPlacementTrack, finishMiniPlacement } from '../../src/domain/adaptive-placement'
import { listeningSources } from '../../src/content/assessment/listening-practice'
import { dailyProgram } from '../../src/domain/daily-program'
import { finishLesson, finishPlacement, lessonTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { sampleAnswers } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const at = '2026-12-01T10:00:00.000Z'
async function openDailyListening(page: Page, language: 'en' | 'ru' = 'ru') {
  const course = catalog[language]
  const placed = finishPlacement(initialState({ id: 'c35794c8-918c-41a4-9511-11f29ca600c1', language, estimate: language === 'en' ? 'B1' : 'A1',
    target: language === 'en' ? 'B2' : 'A2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }), course, sampleAnswers(course.placement), at)
  const lesson = course.unit.lessons.find(({ id }) => id === (language === 'en' ? 'en.experience' : 'ru.cyrillic'))!
  const studied = finishLesson(placed, course, lesson, sampleAnswers(lessonTasks(placed, lesson)), at)
  const { current } = dailyProgram(studied, course, at, 'Europe/Istanbul')
  if (current.kind !== 'listening-practice') throw new Error('Günlük dinleme yerleştirilmedi.')
  const source = listeningSources(course).find(({ id }) => id === current.sourceId)!
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'listening.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(studied)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Dinlemeyi aç', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Dinleme çalışması', exact: true })).toBeVisible()
  return { source, studied }
}

test('daily audio gates questions, resumes partial work and shows targeted replay after a wrong answer', async ({ page }) => {
  const { source, studied } = await openDailyListening(page)
  const [first, second] = source.items
  await expect(page.getByText(first.exercise.prompt, { exact: true })).toHaveCount(0)
  await expect(page.getByText(source.transcript, { exact: true })).toHaveCount(0)
  await page.getByLabel('Dinleme kaydı').evaluate(async (element: HTMLAudioElement) => {
    element.playbackRate = 4
    await element.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
  await page.getByRole('radio', { name: first.accepted[0], exact: true }).check()
  await page.getByRole('button', { name: 'Sonraki soruya geç' }).click()
  await expect(page.getByText(second.exercise.prompt, { exact: true })).toBeVisible()
  await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await expect(page.getByText(second.exercise.prompt, { exact: true })).toBeVisible()
  if (second.choices) await page.getByRole('radio', { name: second.choices[0], exact: true }).check()
  else await page.getByRole('textbox').fill('9')
  await page.getByRole('button', { name: 'Dinlemeyi değerlendir' }).click()
  await expect(page.getByRole('heading', { name: 'Dinleme sonucu', exact: true })).toBeVisible()
  await expect(page.getByText(second.feedback, { exact: true })).toBeVisible()
  await expect(page.getByLabel('Onarım için kaydı yeniden dinle')).toBeVisible()
  await expect(page.getByText(source.transcript, { exact: true })).toBeHidden()
  const saved = await storedLearning(page)
  expect(saved.listeningPractice).toHaveLength(1)
  expect(saved.listeningPractice?.[0]).toMatchObject({ plays: 1, transcript: false,
    answers: [{ outcome: 'correct' }, { outcome: 'incorrect' }] })
  expect(saved.attempts).toEqual(studied.attempts)
  await page.getByRole('button', { name: 'Günlük çalışmaya devam et' }).click()
  await expect(page.getByRole('heading', { name: 'Dinleme sonucu', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Gelişimim', exact: true }).click()
  await page.getByRole('button', { name: 'Değerlendirme geçmişim' }).click()
  await page.getByLabel('Kayıt türü').selectOption('listening')
  await expect(page.getByRole('main')).toContainText('1/2 doğru · Yardımsız deneme · 1 tamamlanan dinleme')
})

test.describe('unavailable audio', () => {
  test.use({ serviceWorkers: 'block' })
  test('failure and quiet deferral leave listening unscored and resume next day', async ({ page }) => {
    await page.route('**/*.mp3', (request) => request.abort())
    const { source } = await openDailyListening(page)
    const audio = page.getByLabel('Dinleme kaydı')
    const play = () => audio.evaluate((element: HTMLAudioElement) => element.play().catch(() => undefined))
    await expect(audio).toHaveAttribute('src', /\.silero-.*\.mp3$/)
    await play()
    await expect(page.getByText('Yedek ses hazır. Dinlemek için oynat düğmesine bas.')).toBeVisible()
    await play()
    await expect(page.getByText('Ses kaydı açılamadı.', { exact: true })).toBeVisible()
    await expect(audio).toHaveCount(0)
    await expect(page.getByText(source.items[0].exercise.prompt, { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Dinlemeyi bugünlük ertele' }).click()
    await expect(page.getByRole('heading', { name: 'Bugünkü plan', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kaldığın yerden devam et' })).toHaveCount(0)
    expect((await storedLearning(page)).listeningPractice).toBeUndefined()
    await page.clock.setFixedTime(new Date('2026-12-02T10:00:00.000Z'))
    await page.reload()
    await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
    await expect(page.getByRole('heading', { name: 'Dinleme çalışması', exact: true })).toBeVisible()
  })
})


test('VOA dialogue plays offline and its credit appears with result feedback', async ({ page, context }) => {
  const { source } = await openDailyListening(page, 'en')
  expect(source.recording?.credit).toBe('VOA Learning English · The Big Snow')
  await expect(page.getByText(/İnsan sesi · Canlandırılmış diyalog/)).toBeVisible()
  await expect(page.getByRole('link', { name: /The Big Snow/ })).toHaveCount(0)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await page.getByLabel('Dinleme kaydı').evaluate(async (element: HTMLAudioElement) => {
    element.playbackRate = 4
    await element.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
  await page.getByRole('radio', { name: source.items[0].accepted[0], exact: true }).check()
  await page.getByRole('button', { name: 'Sonraki soruya geç' }).click()
  await page.getByRole('textbox').fill('last month')
  await page.getByRole('button', { name: 'Dinlemeyi değerlendir' }).click()
  await page.getByText('Transkripti göster', { exact: true }).click()
  await expect(page.getByRole('link', { name: /The Big Snow/ })).toBeVisible()
  const replay = page.getByLabel('Onarım için kaydı yeniden dinle')
  await replay.evaluate((element: HTMLAudioElement) => element.load())
  await expect.poll(() => replay.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(8)
})


test('Russian A1 opens the next daily recommendation after day-one supported listening', async ({ page }) => {
  const firstDay = '2026-12-01T10:00:00.000Z'
  const state = finishMiniPlacement(beginPlacementTrack(initialState({
    id: 'c35794c8-918c-41a4-9511-11f29ca600c1', language: 'ru', estimate: 'A1', target: 'A2', selfEstimateUnknown: true,
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), firstDay), firstDay)
  const source = listeningSources(catalog.ru).find(({ id }) => id === 'ru.intro.listen-practice.v1')!
  await page.clock.setFixedTime(new Date(firstDay))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'beginner.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  const alternate = page.getByText('Neden bu çalışma?', { exact: true })
  await alternate.click()
  await page.getByRole('button', { name: /Kayıttan anlama çalışması ile devam et/ }).click()
  await page.getByRole('button', { name: 'Metinle çalışmaya geç' }).click()
  for (const [index, item] of source.items.entries()) {
    if (item.choices) await page.getByRole('radio', { name: item.accepted[0], exact: true }).check()
    else await page.getByRole('textbox').fill(item.accepted[0])
    await page.getByRole('button', { name: index === 0 ? 'Sonraki soruya geç' : 'Dinlemeyi değerlendir' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Dinleme sonucu' })).toBeVisible()
  expect((await storedLearning(page)).listeningPractice?.at(-1)).toMatchObject({ taskId: source.id, transcript: true })

  await page.clock.setFixedTime(new Date('2026-12-02T10:00:00.000Z'))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
  await page.getByText('Neden bu çalışma?', { exact: true }).click()
  await expect(page.getByRole('button', { name: /Kayıttan anlama çalışması ile devam et/ })).toHaveCount(0)
  await page.getByRole('button', { name: /^(Derse başla|Pratiğe başla|Çalışmayı aç)$/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toHaveCount(0)
  await expect(page.getByText(/Bu çalışma değişti/)).toHaveCount(0)
  expect((await storedLearning(page)).studyDrafts?.length).toBeGreaterThan(0)
})

test('seeking to the end offline cannot unlock a listening answer', async ({ page, context }) => {
  const { source } = await openDailyListening(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  const player = page.getByLabel('Dinleme kaydı')
  await player.evaluate(async (audio: HTMLAudioElement) => {
    await audio.play()
    audio.currentTime = audio.duration - 0.3
  })
  await expect(page.getByText('Soruları açmak için kaydı başından sonuna kadar dinle.')).toBeVisible()
  await expect(page.getByText(source.items[0].exercise.prompt, { exact: true })).toHaveCount(0)
  await expect(page.getByText(source.transcript, { exact: true })).toHaveCount(0)
  await player.evaluate(async (audio: HTMLAudioElement) => {
    audio.currentTime = 0
    audio.playbackRate = 4
    await audio.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
})

test('a missing preferred clip can be replayed from the offline backup before answering', async ({ page, context }) => {
  const { source } = await openDailyListening(page)
  const player = page.getByLabel('Dinleme kaydı')
  await expect(player).toHaveAttribute('src', /\.silero-.*\.mp3$/)
  const deleted = await player.evaluate(async (audio: HTMLAudioElement) => {
    await navigator.serviceWorker.ready
    const name = (await caches.keys()).find((key) => key.startsWith('language-os-'))!
    return (await caches.open(name)).delete(audio.src)
  })
  expect(deleted).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await player.evaluate((audio: HTMLAudioElement) => audio.play().catch(() => undefined))
  await expect(page.getByText(/Yedek ses hazır/)).toBeVisible()
  await expect(page.getByText(source.items[0].exercise.prompt, { exact: true })).toHaveCount(0)
  await player.evaluate(async (audio: HTMLAudioElement) => {
    audio.playbackRate = 4
    await audio.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
})

test('new multilingual lesson clips decode from the installed cache without a network', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  const results = await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.startsWith('language-os-'))!
    const requests = await (await caches.open(name)).keys()
    const decoder = new OfflineAudioContext(1, 1, 24000)
    return Promise.all(['en.phone-message.input', 'ru.daily-mood.input', 'es.horario-diario.input'].map(async (id) => {
      const request = requests.find(({ url }) => url.includes('/' + id + '.'))!
      const response = await fetch(request.url)
      const decoded = await decoder.decodeAudioData(await response.arrayBuffer())
      return { id, duration: decoded.duration, channels: decoded.numberOfChannels }
    }))
  })
  for (const clip of results) {
    expect(clip.duration, clip.id).toBeGreaterThan(1)
    expect(clip.channels, clip.id).toBe(1)
  }
})

test('silent playback cannot unlock listening, a fresh audible replay can', async ({ page }) => {
  const { source } = await openDailyListening(page)
  const player = page.getByLabel('Dinleme kaydı')
  for (const mode of ['muted', 'zero', 'partial']) {
    await player.evaluate(async (audio: HTMLAudioElement, mode) => {
      audio.playbackRate = 4
      audio.muted = mode === 'muted'
      audio.volume = mode === 'zero' ? 0 : 1
      if (mode === 'partial') {
        audio.addEventListener('playing', () => {
          audio.muted = true
          setTimeout(() => { audio.muted = false }, 100)
        }, { once: true })
      }
      await audio.play()
      await new Promise<void>((resolve) => audio.addEventListener('ended', () => resolve(), { once: true }))
    }, mode)
    await expect(page.getByText(/Ses kapalıydı/)).toBeVisible()
    await expect(page.getByText(source.items[0].exercise.prompt, { exact: true })).toHaveCount(0)
    await expect(page.getByText(source.transcript, { exact: true })).toHaveCount(0)
    expect((await storedLearning(page)).listeningPractice ?? []).toHaveLength(0)
  }
  await player.evaluate(async (audio: HTMLAudioElement) => {
    audio.playbackRate = 4
    await audio.play()
  })
  await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible()
})

test('an interrupted first audio cache installation warns before the learner goes offline', async ({ page, context }) => {
  let interrupted = false
  await context.route('**/*.mp3', async (route) => {
    if (!interrupted && route.request().serviceWorker()) {
      interrupted = true
      return route.abort()
    }
    return route.continue()
  })
  await page.goto('/')
  await expect.poll(() => interrupted, { timeout: 15000 }).toBe(true)
  await expect(page.getByRole('alert')).toContainText('Çevrimdışı kurulum tamamlanamadı')
  await expect(page.getByRole('button', { name: 'Başlangıç taramasına geç' })).toBeEnabled()
})
