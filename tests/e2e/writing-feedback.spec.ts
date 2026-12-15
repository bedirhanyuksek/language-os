import { expect, test, type Page } from '@playwright/test'
import { writingPilotFor } from '../../src/content/assessment/writing-pilot'
import { beginPlacementTrack, finishMiniPlacement } from '../../src/domain/adaptive-placement'
import { initialState } from '../../src/domain/state'
import { studyContentRevision } from '../../src/domain/study-session'
import { buildWritingFeedbackRequest, saveWritingFeedback, type WritingFeedback } from '../../src/domain/writing-feedback'
import { finishWritingPilot } from '../../src/domain/writing-pilot'
import { exportBackup } from '../../src/persistence/repository'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const text = 'Thanks for asking. I cannot come Saturday. Can we meet on Sunday instead?'
const revision = 'Katılamama nedenini bir cümleyle ekle.'
const makeReport = (reference: string, criteria: { criterion: string }[]): WritingFeedback => ({
  version: 1, reference, rubric: criteria.map(({ criterion }) => ({ criterion, observation: 'Ek ayrıntı gerekli.' })),
  corrections: [{ quote: 'come Saturday', correction: 'come on Saturday', explanation: 'Bu yazı dilinde günün önüne on eklenebilir.' }],
  revision,
})

async function write(page: Page) {
  await page.goto('/')
  await page.getByRole('radio', { name: /İngilizce/ }).check()
  await page.getByLabel('Tahmini seviyen').selectOption('B1')
  await page.getByLabel('Hedef seviyen').selectOption('B1')
  await button(page, 'Başlangıç taramasına geç').click()
  await button(page, 'Öğretime geç').click()
  await page.getByRole('button', { name: /^Yazma / }).click()
  await button(page, 'Yazma değerlendirmesini başlat').click()
  await page.getByRole('textbox', { name: 'Yanıtın' }).fill(text)
  await page.getByRole('radio', { name: 'Yardım almadım', exact: true }).check()
  await button(page, 'Metni gönder').click()
  await expect(page.getByRole('heading', { name: 'İnceleme bekliyor' })).toBeVisible()
}

async function showPrompt(page: Page) {
  await page.getByText('ChatGPT’de aç ve raporu içe aktar', { exact: true }).click()
  await page.getByText('Gönderilecek istemi göster', { exact: true }).click()
  return JSON.parse(await page.getByLabel('Gönderilecek istem', { exact: true }).inputValue())
}

test('validates an imported report and preserves the original writing on reload', async ({ page }) => {
  await write(page)
  await button(page, 'Günlük çalışmaya devam et').click()
  await expect.poll(async () => (await storedLearning(page)).studyDrafts?.some(({ task }) => task.kind === 'lesson')).toBe(true)
  expect((await storedLearning(page)).writingPilot).toMatchObject({ evidence: { outcome: 'review_required' } })
  await button(page, 'Gelişimim').click()
  await page.getByRole('button', { name: /^Yazma / }).click()
  await button(page, 'Gönderilen yazıyı aç').click()
  const prompt = await showPrompt(page)
  expect(prompt.sentence).toBe(text)
  expect(prompt.taskDifficulty).toBe('B1')
  await expect(page.getByRole('link', { name: 'ChatGPT’yi aç' })).toHaveAttribute('href', 'https://chatgpt.com/')
  const report = page.getByLabel('JSON geri bildirim raporu')
  await report.fill(JSON.stringify(makeReport('deadbeef', prompt.rubric)))
  await button(page, 'Raporu doğrula ve kaydet').click()
  await expect(page.getByRole('alert')).toContainText('eşleşmiyor')
  await report.fill(JSON.stringify(makeReport(prompt.output.reference, prompt.rubric)))
  await button(page, 'Raporu doğrula ve kaydet').click()
  await expect(page.getByText(revision, { exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Gelişimim').click()
  await page.getByRole('button', { name: /^Yazma / }).click()
  await button(page, 'Gönderilen yazıyı aç').click()
  await expect(page.getByRole('heading', { name: 'İncelendi · Geri bildirim hazır' })).toBeVisible()
  await expect(page.getByText(text, { exact: true })).toBeVisible()
  await expect(page.getByText('Öğrencinin içe aktardığı rapor', { exact: true })).toBeVisible()
})

test('after explicit confirmation, a mocked connected tutor response saves automatically', async ({ page }) => {
  let submissions = 0
  await page.route('**/local-tutor/status', (route) => route.fulfill({ json: {
    status: 'connected', models: [], csrf: 'fixture', blocked: false,
  } }))
  await page.route('**/local-tutor/suggest', (route) => {
    submissions++
    const { request, confirmPlanOnly } = route.request().postDataJSON()
    expect(confirmPlanOnly).toBe(true)
    expect(request).toMatchObject({ task: 'writing_feedback', language: 'en', sentence: text })
    return route.fulfill({ json: { result: makeReport(request.reference, [
      { criterion: 'İletişim amacı' }, { criterion: 'Anlaşılabilirlik' }, { criterion: 'Dil bilgisi' },
      { criterion: 'Kelime seçimi' }, { criterion: 'Mesaj bütünlüğü' },
    ]) } })
  })
  await write(page)
  const send = button(page, 'Metnimi gönder ve geri bildirimi kaydet')
  await expect(send).toBeDisabled()
  expect(submissions).toBe(0)
  await page.getByRole('checkbox', { name: 'Limit sonrası ücretli kredi kullanımını kapattım.' }).check()
  await send.click()
  await expect(page.getByText('ChatGPT planı üzerinden alındı', { exact: true })).toBeVisible()
  await expect(page.getByText(revision, { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'İncelendi · Geri bildirim hazır' })).toBeVisible()
  expect(submissions).toBe(1)
})

test('saved ChatGPT feedback and a postponed revision do not take over the daily session', async ({ page }) => {
  const at = '2026-11-30T10:00:00.000Z'
  const profile = initialState({ id: '68abb815-0856-4dc5-95be-862517eba186', language: 'en', estimate: 'B1', target: 'B1',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const state = finishMiniPlacement(beginPlacementTrack(profile, at), at)
  const pilot = writingPilotFor('en')!
  const submitted = finishWritingPilot(state, {
    id: 'e32ce587-30bc-4fdf-9358-b666ef65d031', task: { kind: 'writing-pilot', pilotId: pilot.id },
    contentVersion: 2, contentRevision: studyContentRevision(pilot), itemIds: [pilot.exercise.id], reason: 'new_assessment',
    budget: 15, minutes: 0, openedAt: at, updatedAt: at, revision: 0, step: 0, plays: 0, elapsedSeconds: 0,
    answers: { [pilot.exercise.id]: text }, supports: { writingIndependent: true },
  }, at)
  const original = submitted.writingPilot!
  const request = buildWritingFeedbackRequest('en', original)
  const withFeedback = saveWritingFeedback(submitted, original, makeReport(request.reference, pilot.rubric), 'connected_chatgpt')
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'writing-v5.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(withFeedback)) })
  await button(page, 'Yedeği geri yükle').click()
  await button(page, 'Gelişimim').click()
  await page.getByRole('button', { name: /^Yazma / }).click()
  await button(page, 'Gönderilen yazıyı aç').click()
  await expect(page.getByText('ChatGPT planı üzerinden alındı', { exact: true })).toBeVisible()
  await button(page, 'Günlük çalışmaya devam et').click()
  await expect(page.getByRole('heading', { name: 'İnceleme bekliyor' })).toHaveCount(0)
  await expect.poll(async () => (await storedLearning(page)).studyDrafts?.some(({ task }) => task.kind === 'lesson')).toBe(true)
  const daily = (await storedLearning(page)).studyDrafts!.find(({ task }) => task.kind === 'lesson')!
  const lessonTitle = catalog.en.unit.lessons.find(({ id }) => daily.task.kind === 'lesson' && daily.task.lessonId === id)!.title
  await button(page, 'Gelişimim').click()
  await page.getByRole('button', { name: /^Yazma / }).click()
  await button(page, 'Gönderilen yazıyı aç').click()
  await button(page, 'Yazımı geliştir').click()
  await page.getByRole('textbox', { name: 'Yanıtın' }).fill('I cannot come Saturday because I have a shift. Could we meet on Sunday?')
  await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
  await button(page, 'Daha sonra devam et').click()
  await expect(button(page, 'Revizyona devam et')).toBeVisible()
  await button(page, 'Günlük çalışmaya devam et').click()
  await expect(page.getByRole('heading', { name: lessonTitle, exact: true })).toBeVisible()
  await page.reload()
  await button(page, 'Kaldığın yerden devam et').click()
  await expect(page.getByRole('heading', { name: lessonTitle, exact: true })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.studyDrafts).toContainEqual(expect.objectContaining({ id: daily.id }))
  expect(saved.studyDrafts?.some(({ task }) => task.kind === 'writing-followup')).toBe(true)
  expect(saved.writingPilot).toMatchObject({ answer: text, evidence: { outcome: 'review_required' }, feedback: { source: 'connected_chatgpt' } })
  expect(saved.attempts).toEqual(withFeedback.attempts)
  expect(saved.activity).toEqual(withFeedback.activity)
})
