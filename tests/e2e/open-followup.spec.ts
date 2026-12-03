import { expect, test } from '@playwright/test'
import { openReviewRubric } from '../../src/domain/open-review'
import { finishLesson, finishPlacement, lessonTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'
import { completePrerequisites, sampleAnswers, teachWords } from '../teaching-fixture'

test.use({ serviceWorkers: 'block' })

test('Center open writing reviews in place with consent and saves a separate self revision', async ({ page, context, baseURL }) => {
  const at = '2026-12-02T09:00:00.000Z'
  const original = 'I thought the rehearsal will be formal. It turned out to be relaxed.'
  let submissions = 0
  await context.route('http://127.0.0.1:4173/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/local-tutor/status') return route.fulfill({ json: { status: 'connected', models: [], csrf: 'fixture', blocked: false } })
    if (url.pathname === '/local-tutor/suggest') {
      submissions++
      const { request, confirmPlanOnly } = route.request().postDataJSON()
      expect(confirmPlanOnly).toBe(true)
      expect(request).toMatchObject({ task: 'open_review', exerciseId: 'en.story.writing', sentence: original })
      return route.fulfill({ json: { result: { version: 1, reference: request.reference,
        rubric: openReviewRubric.map(({ criterion }) => ({ criterion, observation: 'Beklenti ve sonuç açıkça ayrılmış.' })),
        corrections: [{ quote: 'the rehearsal will be formal', correction: 'the rehearsal would be formal',
          explanation: 'Geçmişteki beklenti için would kullan.' }], revision: 'İlk cümlede beklentinin zamanını düzelt.' } } })
    }
    const response = await route.fetch({ url: new URL(url.pathname + url.search, baseURL!).href })
    return route.fulfill({ response })
  })
  const course = catalog.en
  const lesson = course.unit.lessons.find(({ id }) => id === 'en.story')!
  const placed = finishPlacement(initialState({ id: '68abb815-0856-4dc5-95be-862517eba186', language: 'en',
    estimate: 'B1', target: 'B2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  course, sampleAnswers(course.placement), at)
  const unlocked = completePrerequisites(placed, course, lesson, at)
  const prepared = teachWords(finishLesson(unlocked, course, lesson, sampleAnswers(lessonTasks(unlocked, lesson)), at), course, lesson, at)
  await page.clock.setFixedTime(new Date(at))
  await page.goto('http://127.0.0.1:4173/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'practice.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(prepared)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('B1')
  await page.getByLabel('Konu ara').fill(lesson.title)
  await page.getByRole('button', { name: /^Alıştırma yap/ }).click()
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  await page.getByRole('textbox', { name: 'Yanıtın', exact: true }).fill(original)
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByRole('heading', { name: 'İnceleme bekliyor' })).toBeVisible()
  await page.getByRole('button', { name: 'İnceleme iste' }).click()
  const send = page.getByRole('button', { name: 'Metnimi gönder ve geri bildirimi kaydet' })
  await expect(send).toBeDisabled()
  expect(submissions).toBe(0)
  await page.getByRole('checkbox', { name: 'Limit sonrası ücretli kredi kullanımını kapattım.' }).check()
  await send.click()
  await expect(page.getByText('İlk cümlede beklentinin zamanını düzelt.', { exact: true })).toBeVisible()
  expect(submissions).toBe(1)
  await page.getByRole('button', { name: 'Yanıtımı yeniden yaz' }).click()
  await expect(page.getByLabel('Yeni yanıtın')).toHaveValue('')
  await page.getByLabel('Yeni yanıtın').fill('I thought the rehearsal would be formal. It turned out to be relaxed.')
  await page.getByRole('button', { name: 'Yeni yanıtı kaydet' }).click()
  await expect(page.getByRole('heading', { name: 'Düzeltildi · İnceleme bekliyor' })).toBeVisible()
  const state = await storedLearning(page)
  expect(state.attempts.at(-1)).toMatchObject({ answer: original, evidence: { outcome: 'review_required' },
    openReview: { feedback: { source: 'connected_chatgpt' }, followups: [{ phase: 'revision', assistance: 'assisted' }] } })
  await page.getByRole('button', { name: 'Çalışma Merkezi’ne dön' }).click()
  await expect(page.getByRole('heading', { name: 'Çalışma Merkezi', exact: true })).toBeVisible()
  expect(submissions).toBe(1)
})
