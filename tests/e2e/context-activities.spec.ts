import { expect, test } from '@playwright/test'
import { finishLesson, finishPlacement, lessonTasks, masteryFor } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { completePrerequisites, sampleAnswers, teachWords } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

test('contextual source task resumes from Today and grades both fields', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const course = catalog.en
  const lesson = course.unit.lessons.find(({ id }) => id === 'en.media')!
  const placed = finishPlacement(initialState({ id: 'c35794c8-918c-41a4-9511-11f29ca600c1', language: 'en',
    estimate: 'B1', target: 'B2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  course, sampleAnswers(course.placement), at)
  const state = completePrerequisites(placed, course, lesson, at)
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'context.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('B2')
  await page.getByLabel('Konu ara').fill(lesson.title)
  await page.getByRole('button', { name: /^Dersi çalış/ }).click()
  await page.getByRole('radio', { name: '5 dk', exact: true }).check()
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  await page.getByRole('button', { name: 'Örnekleri atla ve dene' }).click()
  await expect(page.getByRole('heading', { name: 'Kısa kontrol', exact: true })).toBeVisible()

  const [first, second] = lessonTasks(state, lesson)
  const repair = page.locator(`fieldset[id="${first.exercise.id}"]`)
  const synthesis = page.locator(`fieldset[id="${second.exercise.id}"]`)
  await repair.getByText('İpucu', { exact: true }).click()
  await repair.getByRole('textbox').fill('The headline claims that the library is closing.')
  await expect(synthesis.getByRole('heading', { name: 'Etkinlik programı' })).toBeVisible()
  await expect(synthesis.getByRole('heading', { name: 'Sayım notu' })).toBeVisible()
  await synthesis.getByRole('textbox', { name: 'Kesinleşen mekân' }).fill('the library')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByRole('alert')).toContainText('her soruyu tamamla')
  await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await expect(synthesis.getByRole('textbox', { name: 'Kesinleşen mekân' })).toHaveValue('the library')
  await synthesis.getByRole('textbox', { name: 'Belirsiz ölçüm' }).fill('overall attendance')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByRole('heading', { name: 'Ders sonucu' })).toBeVisible()
  await expect(page.getByText('Destekli uygulama')).toBeVisible()
  await expect(page.getByText(/Kütüphane sayılmadığı için/)).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.attempts.slice(-2).map(({ evidence }) => evidence.outcome)).toEqual(['correct', 'correct'])
  expect(saved.attempts.slice(-2).map(({ study }) => study?.supports)).toEqual([
    [`activityHint:${first.exercise.id}`], [],
  ])
  expect(saved.studyDrafts).toEqual([])
})

test('RU A2 appointment correction remains assisted after a wrong contextual transfer', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const course = catalog.ru
  const lesson = course.unit.lessons.find(({ id }) => id === 'ru.appointment-change')!
  const placed = finishPlacement(initialState({ id: '7bd30270-a9d8-48c7-909f-efb4965b4ff9', language: 'ru',
    estimate: 'A2', target: 'A2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  course, sampleAnswers(course.placement), at)
  let state = completePrerequisites(placed, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = teachWords(state, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'appointment-context.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('A2')
  await page.getByLabel('Konu ara').fill(lesson.title)
  const openTransfer = async () => {
    await page.getByRole('button', { name: /^Yeni bir örnek dene/ }).click()
    await page.getByRole('button', { name: 'Başla', exact: true }).click()
  }
  await openTransfer()
  await page.getByRole('textbox', { name: 'Randevu günü' }).fill('в четверг')
  await page.getByRole('textbox', { name: 'Randevu saati' }).fill('на 11 часов')
  await page.locator('fieldset[id="ru.appointment-change.form.2.transfer.1"]').getByRole('textbox').fill('Пожалуйста, отмените запись на вторник.')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByText(/На четверг ve на одиннадцать/)).toBeVisible()
  await page.getByRole('button', { name: 'Çalışma Merkezi’ne dön', exact: true }).click()
  await openTransfer()
  const retry = page.locator('fieldset[id="ru.appointment-change.form.1.transfer.2"]')
  const retryExercise = lesson.pedagogy!.checks[0].transfer[1]
  await retry.getByText('İpucu', { exact: true }).click()
  await expect(retry.getByText(lesson.pedagogy!.checks[0].correction, { exact: true })).toBeVisible()
  await retry.getByRole('textbox').fill(String(sampleAnswers([{ exercise: retryExercise }])[retryExercise.id]))
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await expect(page.getByText('Destekli uygulama')).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.attempts.at(-1)?.study?.supports).toEqual([`activityHint:${retryExercise.id}`])
  expect(masteryFor(saved, lesson).status).toBe('developing')
})

test('ES A1 compares profession and location in a new transfer and preserves independent evidence after reload', async ({ page }) => {
  const at = '2026-12-01T10:00:00.000Z'
  const course = catalog.es
  const lesson = course.unit.lessons.find(({ id }) => id === 'es.ser-estar')!
  const placed = finishPlacement(initialState({ id: 'c35794c8-918c-41a4-9511-11f29ca600c1', language: 'es',
    estimate: 'A1', target: 'A2', minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] }),
  course, sampleAnswers(course.placement), at)
  let state = completePrerequisites(placed, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  state = teachWords(state, course, lesson, at)
  state = finishLesson(state, course, lesson, sampleAnswers(lessonTasks(state, lesson)), at)
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'es-context.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(state)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
  await page.getByRole('button', { name: 'Konu bul' }).click()
  await page.getByRole('combobox', { name: 'Seviye', exact: true }).selectOption('A1')
  await page.getByLabel('Konu ara').fill(lesson.title)
  await page.getByRole('button', { name: /^Yeni bir örnek dene/ }).click()
  await page.getByRole('button', { name: 'Başla', exact: true }).click()
  const related = page.locator('fieldset[id="es.ser-estar.form.1.transfer.1"]')
  await related.getByRole('textbox').fill('es')
  const synthesis = page.locator('fieldset[id="es.ser-estar.form.2.transfer.1"]')
  await expect(synthesis.getByText('Lucía es médica.', { exact: true })).toBeVisible()
  await expect(synthesis.getByText('Hoy: biblioteca, 10:00–12:00.', { exact: true })).toBeVisible()
  await synthesis.getByRole('textbox', { name: 'Mesleği' }).fill('Es médica')
  await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et' }).click()
  await expect(synthesis.getByRole('textbox', { name: 'Mesleği' })).toHaveValue('Es médica')
  await synthesis.getByRole('textbox', { name: 'Şu anki yeri' }).fill('está en la biblioteca')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  const saved = await storedLearning(page)
  const attempt = saved.attempts.at(-1)!
  expect(attempt).toMatchObject({ exerciseId: 'es.ser-estar.form.2.transfer.1', evidence: { outcome: 'correct' } })
  expect(attempt.study?.supports ?? []).toEqual([])
  expect(masteryFor(saved, lesson).status).toBe('ready')
})
