import { expect, test } from '@playwright/test'
import { phaseTasks } from '../../src/domain/pedagogy'
import { finishPlacement } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { phaseMinutes, studyContentRevision, type StudyDraft } from '../../src/domain/study-session'
import { exportBackup } from '../../src/persistence/repository'
import { completePrerequisites } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

test('a device-only listening draft cannot use a network voice or record silent success offline', async ({ page, context }) => {
  const at = '2026-12-05T09:00:00.000Z'
  const course = catalog.es
  const lesson = course.unit.lessons.find(({ id }) => id === 'es.repetir')!
  const learner = initialState({ id: 'a8d66e50-f948-45b4-bca4-4e3efc743cd8', language: 'es', estimate: 'A1', target: 'A2',
    minutes: 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const prepared = completePrerequisites(finishPlacement(learner, course, null, at), course, lesson, at)
  const tasks = phaseTasks(prepared, lesson, 'listening', at)
  const material = lesson.pedagogy!.listening
  const draft: StudyDraft = {
    id: '7c56ec46-d01c-4a44-8bea-472430af5a49', task: { kind: 'pedagogy', lessonId: lesson.id, phase: 'listening' },
    reason: 'new_assessment', itemIds: tasks.map(({ exercise }) => exercise.id), contentVersion: course.version,
    contentRevision: studyContentRevision([tasks, material, lesson.teaching, undefined]),
    minutes: phaseMinutes.listening, budget: 15, openedAt: at, updatedAt: at, revision: 1, step: 0, plays: 0,
    answers: {}, supports: {}, elapsedSeconds: 0,
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'es-ES', localService: false }, { lang: 'en-US', localService: true }],
    } })
  })
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'device.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup({ ...prepared, studyDrafts: [draft] })) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.locator('.plan-cover')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click({ timeout: 5000 })
  await page.getByRole('button', { name: 'Kaydı dinle' }).click()
  await expect(page.getByText(/Bu cihazda uygun yerel ses açılamadı/)).toBeVisible()
  await expect(page.getByText(material.transcript)).toHaveCount(0)
  await expect(page.locator('fieldset')).toHaveCount(0)
  await page.getByRole('button', { name: 'Puan almadan metni incele' }).click()
  await expect(page.getByText(material.transcript)).toBeVisible()
  await expect(page.getByText('Bu çalışmadan dinleme kanıtı kaydedilmez.')).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.studyDrafts?.[0].plays).toBe(0)
  expect(saved.attempts).toEqual(prepared.attempts)
})
