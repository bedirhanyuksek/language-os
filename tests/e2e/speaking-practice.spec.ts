import { expect, test, type Page } from '@playwright/test'
import { finishLesson, finishPlacement, lessonTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { sampleAnswers } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const at = '2026-12-01T10:00:00.000Z'
const course = catalog.en
const lesson = course.unit.lessons.find(({ id }) => id === 'en.experience')!

async function restore(page: Page, band: 'B1' | 'B2') {
  const placed = finishPlacement(initialState({ id: 'fa793762-45f8-46e8-8784-2fe101120cc2', language: 'en', estimate: band,
    target: 'C1', minutes: 30, goals: ['general'], prioritySkills: ['speaking'], days: [0, 1, 2, 3, 4, 5, 6] }),
  course, sampleAnswers(course.placement), at)
  const state = band === 'B1' ? finishLesson(placed, course, lesson, sampleAnswers(lessonTasks(placed, lesson)), at) : placed
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'speaking.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  return state
}

test('daily speaking can be logged first and the same session takes an explicitly confirmed manual report', async ({ page }) => {
  const state = await restore(page, 'B1')
  await page.getByRole('button', { name: 'Konuşmayı hazırla', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Kulüpte ilk sohbet' })).toBeVisible()
  await expect(page.getByText('Hazırlandı', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sesli oturuma başladım' }).click()
  await expect(page.getByText('Başlangıç bildirildi', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Konuştum, raporu sonra ekleyeceğim' }).click()
  await page.getByRole('button', { name: 'Konuşma raporunu daha sonra ekle' }).click()
  const { speakingSessions, speakingAssessments, activity } = await storedLearning(page)
  expect(speakingAssessments).toEqual([])
  expect(activity.filter(({ kind }) => kind === 'speaking')).toHaveLength(1)
  const session = speakingSessions[0]
  const report = {
    schemaVersion: 2, sessionId: session.id, lessonId: lesson.id, taskId: session.taskId, language: 'en',
    confidence: 'low', transcriptAvailability: 'partial', completionStatus: 'completed',
    observations: [{ id: 'speech1', kind: 'independent_correct', target: { kind: 'objective', id: lesson.objective.id },
      quote: 'I went hiking last April. Have you ever walked that route?' }],
  }
  const box = page.getByLabel('Konuşma raporu JSON')
  await box.fill(JSON.stringify({ ...report, taskId: 'wrong-task' }))
  await page.getByRole('button', { name: 'Raporu doğrula' }).click()
  await expect(page.getByRole('alert')).toContainText('eşleşmiyor')
  await box.fill(JSON.stringify(report))
  await page.getByRole('button', { name: 'Raporu doğrula' }).click()
  const save = page.getByRole('button', { name: 'Raporu onayla ve kaydet' })
  await expect(save).toBeDisabled()
  await page.getByRole('checkbox', { name: /Bu raporu sesli oturumumla karşılaştırdım/ }).check()
  await save.click()
  await expect(page.getByRole('heading', { name: 'Konuşma raporun' })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.speakingAssessments[0].report).toEqual(report)
  expect(saved.activity.filter(({ kind }) => kind === 'speaking')).toHaveLength(1)
  expect(saved.attempts).toEqual(state.attempts)
  await page.getByRole('button', { name: 'Günlük çalışmaya devam et' }).click()
  await expect(page.getByRole('heading', { name: 'Konuşma raporun' })).toHaveCount(0)
})

test('Study Center filters B2 professional scenarios and quiet mode produces no speaking evidence', async ({ page }) => {
  const initial = await restore(page, 'B2')
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await page.getByRole('button', { name: 'Konuşma', exact: true }).click()
  await page.getByLabel('Konuşma bağlamı').selectOption('professional')
  await page.getByLabel('Konuşma süresi').selectOption('5')
  await expect(page.getByRole('button', { name: /Eksik kayıtla erken sonuca itiraz et/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Vardiya itirazına yanıt ver/ })).toHaveCount(0)
  await page.getByLabel('Konuşma süresi').selectOption('10')
  await page.getByRole('button', { name: /Vardiya itirazına yanıt ver/ }).click()
  await expect(page.getByRole('heading', { name: 'Vardiya itirazına yanıt ver' })).toBeVisible()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sessiz çalışmayla devam et' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.dayChoices?.deferred).toEqual(['listening', 'speaking'])
  expect(saved.speakingAssessments).toEqual([])
  expect(saved.speakingSessions[0]).toMatchObject({ extraOrigin: 'center' })
  expect(saved.activity).toEqual(initial.activity)
})
