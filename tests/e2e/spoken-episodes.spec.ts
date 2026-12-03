import { expect, test } from '@playwright/test'
import { listeningSources } from '../../src/content/assessment/listening-practice'
import { episodeForSource } from '../../src/content/assessment/spoken-episodes'
import { dailyProgram } from '../../src/domain/daily-program'
import { exportBackup } from '../../src/persistence/repository'
import { placeThroughBand, prepareEpisodeLesson } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const at = '2026-12-02T09:00:00.000Z'
const prior = '2026-12-01T09:00:00.000Z'
const zone = 'Europe/Istanbul'

for (const [language, estimate, lessonId] of [
  ['en', 'B2', 'en.weekend-compromise'], ['en', 'B1', 'en.clarify'], ['ru', 'A1', 'ru.order'],
] as const) {
  test(`${lessonId} plays locally and keeps the listening decision through voice deferral`, async ({ page, context }) => {
    await context.route('https://chatgpt.com/**', (route) => route.abort())
    await context.route('**/local-tutor/suggest', (route) => route.abort())
    const course = catalog[language]
    const source = listeningSources(course).find((source) => source.lessonId === lessonId && source.decision)!
    const episode = episodeForSource(source.id)!
    const placed = placeThroughBand({ id: 'd26377ee-c0ea-4ec1-9103-e92fb82b334c', language, estimate,
      target: language === 'en' ? 'B2' : 'A2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }, prior, zone)
    const lesson = course.unit.lessons.find(({ id }) => id === lessonId)!
    const state = prepareEpisodeLesson(placed, course, lesson, prior, at)
    await page.clock.setFixedTime(new Date(at))
    await page.goto('/')
    await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
    await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'speaking.json', mimeType: 'application/json',
      buffer: Buffer.from(exportBackup(state)) })
    await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
    const plan = dailyProgram(state, course, at, zone)
    if (plan.current.kind === 'listening-practice' && plan.current.sourceId === source.id) {
      await page.getByRole('button', { name: 'Dinlemeyi aç', exact: true }).click()
    } else {
      await page.getByText('Neden bu çalışma?', { exact: true }).click()
      await page.getByRole('button', { name: 'Kayıttan anlama çalışması ile devam et', exact: true }).click()
    }
    const [first, second] = source.items
    await expect(page.getByText(source.scene, { exact: true })).toBeVisible()
    if (process.env.LANGUAGE_OS_EXPECT_LOCAL_TTS === '1') {
      if (estimate === 'B1') await expect(page.getByText(/İnsan sesi · Canlandırılmış diyalog/)).toBeVisible()
      else await expect(page.getByText(language === 'ru' ? 'Sentetik ses · Silero v5 CIS Base' : 'Sentetik ses · Kokoro 82M',
        { exact: true })).toBeVisible()
    }
    await expect(page.getByText(first.exercise.prompt, { exact: true })).toHaveCount(0)
    await expect(page.locator('blockquote')).toHaveCount(0)
    await page.getByLabel('Dinleme kaydı').evaluate(async (audio: HTMLAudioElement) => {
      audio.playbackRate = 4
      await audio.play()
    })
    await expect(page.getByText(/Tamamlanan dinleme: 1/)).toBeVisible({ timeout: 10_000 })
    if (language === 'ru') await page.getByRole('button', { name: 'Metinle çalışmaya geç' }).click()
    await page.getByRole('radio', { name: first.accepted[0], exact: true }).check()
    await page.getByRole('button', { name: 'Sonraki soruya geç' }).click()
    await expect(page.getByText(second.exercise.prompt, { exact: true })).toBeVisible()
    await page.getByRole('textbox').fill(estimate === 'B1' ? '2' : second.accepted[0])
    await page.getByRole('button', { name: 'Sonraki soruya geç' }).click()
    await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
    if (estimate === 'B2') {
      await page.reload()
      await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
    }
    const decision = source.decision!
    if (decision.kind !== 'single') throw new Error('Expected a controlled communication choice')
    await page.getByRole('radio', { name: decision.accepted, exact: true }).check()
    await page.getByRole('button', { name: 'Dinlemeyi değerlendir' }).click()
    await expect(page.getByRole('heading', { name: 'Dinleme sonucu' })).toBeVisible()
    await expect(page.getByText(decision.explanation, { exact: true })).toBeVisible()
    if (estimate === 'B1') await expect(page.getByLabel('Onarım için kaydı yeniden dinle')).toBeVisible()
    const result = (await storedLearning(page)).listeningPractice![0]
    expect(result.transcript).toBe(language === 'ru')
    expect(result.plays).toBe(1)
    await page.getByRole('button', { name: 'Bağlı konuşmayı hazırla', exact: true }).click()
    await page.getByText('Konuşma talimatını görüntüle', { exact: true }).click()
    await expect(page.getByLabel('Konuşma talimatı', { exact: true })).toHaveValue(new RegExp(episode.voiceId.replaceAll('.', '\\.')))
    const prepared = await storedLearning(page)
    expect(prepared.speakingSessions[0]).toMatchObject({ taskId: episode.voiceId, listeningResultId: result.id })
    expect(prepared.speakingAssessments).toEqual([])
    await page.getByRole('button', { name: 'Sessiz çalışmayla devam et' }).click()
    await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
    const deferred = await storedLearning(page)
    expect(deferred.listeningPractice).toEqual([result])
    expect(deferred.speakingAssessments).toEqual([])
    expect(deferred.dayChoices?.deferred).toContain('speaking')
  })
}
