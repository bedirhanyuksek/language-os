import { expect, test } from '@playwright/test'
import { assessmentBank } from '../../src/content/assessment/bank'
import { beginPlacementTrack } from '../../src/domain/adaptive-placement'
import { exportBackup } from '../../src/persistence/repository'
import { initialState, type LearningState } from '../../src/domain/state'
import { catalog } from './catalog-fixture'
import { wordsPrepared } from '../../src/domain/instruction'
import type { Lesson } from '../../src/content/schema'
import { sampleAnswers } from '../teaching-fixture'

const item = (id: string) => assessmentBank.find((entry) => entry.id === id)!

async function stored(page: import('@playwright/test').Page): Promise<LearningState> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('language-os')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('workspace', 'readonly')
      const read = transaction.objectStore('workspace').get('active')
      transaction.oncomplete = () => { db.close(); resolve(read.result.state) }
      transaction.onerror = () => { db.close(); reject(transaction.error) }
    }
  }))
}

async function answerText(page: import('@playwright/test').Page, id: string, answer: string) {
  await page.locator(`fieldset[id="${id}"]`).getByRole('textbox').fill(answer)
  await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples.some(({ itemId }) => itemId === id)).toBe(true)
}

async function teachSpanishWords(page: import('@playwright/test').Page, lesson: Lesson) {
  const exercises = lesson.pedagogy!.vocabulary.flatMap(({ recognize, recall, use }) => [recognize, recall, use])
  for (let group = 0; group < 6 && !wordsPrepared(await stored(page), lesson); group++) {
    await page.getByRole('button', { name: 'Çalışmayı aç', exact: true }).click()
    const finish = page.getByRole('heading', { name: 'Çalışma sonucu', exact: true })
    const next = page.getByRole('button', { name: /^(Kelimeyi çalış|Devam et|Çalışmayı bitir)$/ })
    const field = page.locator('form.exercise-form fieldset')
    for (let step = 0; step < 16; step++) {
      await expect(finish.or(next).or(field).first()).toBeVisible()
      if (await finish.isVisible()) break
      if (await next.isVisible()) {
        await next.click()
        continue
      }
      const id = await field.getAttribute('id')
      const current = exercises.find((exercise) => exercise.id === id)!
      const answer = String(sampleAnswers([{ exercise: current }])[current.id])
      if (current.kind === 'single') await field.getByRole('radio', { name: answer, exact: true }).check()
      else await field.getByRole('textbox').fill(answer)
      await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
      await expect(page.locator(`fieldset[id="${id}"]`)).toHaveCount(0)
    }
    await expect(finish).toBeVisible()
    await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
  }
  expect(wordsPrepared(await stored(page), lesson)).toBe(true)
}

test('Spanish beginner starts with sounds before questions and preserves a separate workspace', async ({ page, context }) => {
  await page.clock.setFixedTime(new Date('2026-11-20T10:00:00Z'))
  await page.goto('/')
  await page.getByRole('radio', { name: /İspanyolca/ }).check()
  await expect(page.getByText('Ññ', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Tahmini seviyen')).toHaveValue('A1')
  await expect(page.getByLabel('Hedef seviyen')).toHaveValue('A2')
  await page.getByRole('button', { name: 'Başlangıç taramasına geç' }).click()
  await expect(page.locator('fieldset[id="es.assess.start.g1"]')).toBeVisible()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples).toEqual([])
  await page.getByRole('button', { name: 'Öğretime geç', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
  expect((await stored(page)).placementTrack?.samples).toEqual([])
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Selamlaş ve kendini tanıt/ })).toBeVisible()
  await page.getByRole('button', { name: 'Derse başla' }).click()
  await expect(page.getByText('Bu dersin hedefi')).toBeVisible()
  await page.getByRole('button', { name: 'Örnekleri atla ve dene' }).click()
  await expect(page.getByRole('heading', { name: 'Kısa kontrol' })).toBeVisible()
  await page.getByRole('button', { name: 'Örneklerle yardım al' }).click()
  await expect(page.getByRole('heading', { name: 'Harf ile sesi eşleştir' })).toBeVisible()
  await expect(page.locator('blockquote[lang="es"]')).toHaveText('Hola, me llamo Ana.')
  await expect(page.locator('fieldset[id^="es.saludos"]')).toHaveCount(0)
  const audio = page.getByLabel('Cümleyi dinle')
  await expect(audio).toHaveAttribute('src', /es\.saludos\.model\.1\.[a-f0-9]{12}\.kokoro-.*\.mp3$/)
  await context.setOffline(true)
  await audio.evaluate(async (element: HTMLAudioElement) => {
    element.playbackRate = 4
    const ended = new Promise<void>((resolve) => element.addEventListener('ended', () => resolve(), { once: true }))
    await element.play()
    await ended
  })
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  for (const [id, response] of [
    ['es.saludos.form.1.guided.1', 'Buenos'], ['es.saludos.form.2.guided.1', 'llamo'],
  ]) await page.locator(`fieldset[id="${id}"]`).getByRole('textbox').fill(response)
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await page.getByRole('button', { name: 'Günlük plana dön' }).click()
  await page.reload()
  await expect(page.getByLabel('Çalışma dili')).toHaveValue('es')
  await expect(page.getByRole('heading', { name: 'Kelimeleri öğren' })).toBeVisible()
  await page.getByLabel('Çalışma dili').selectOption('ru')
  await expect(page.getByRole('heading', { name: 'Rusça çalışma planını kur' })).toBeVisible()
  await page.getByLabel('Tahmini seviyen').selectOption('A1')
  await page.getByLabel('Hedef seviyen').selectOption('A1')
  await page.getByRole('button', { name: 'Başlangıç taramasına geç' }).click()
  await expect(page.locator('fieldset[id="ru.assess.a1.r1"]')).toBeVisible()
  await page.getByLabel('Çalışma dili').selectOption('es')
  await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kelimeleri öğren' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('Spanish adaptive placement collects three skills and opens an A2 recommendation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: /İspanyolca/ }).check()
  await page.getByLabel('Tahmini seviyen').selectOption('A2')
  await page.getByLabel('Hedef seviyen').selectOption('A2')
  await page.getByRole('button', { name: 'Başlangıç taramasına geç' }).click()
  await expect(page.locator('form.exercise-form fieldset')).toBeVisible()
  for (let index = 0; index < 18; index++) {
    if ((await stored(page)).placementAt) break
    const field = page.locator('form.exercise-form fieldset')
    await expect(field).toBeVisible()
    const id = (await field.getAttribute('id'))!
    const exercise = item(id).exercise!
    const answer = String(sampleAnswers([{ exercise }])[id])
    if (exercise.kind === 'single') {
      await field.getByRole('radio', { name: answer, exact: true }).check()
      await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
      await expect.poll(async () => (await stored(page)).placementTrack?.samples.some(({ itemId }) => itemId === id)).toBe(true)
    } else await answerText(page, id, answer)
    await expect(field.and(page.locator(`fieldset[id="${id}"]`))).toHaveCount(0)
  }
  const track = (await stored(page)).placementTrack!
  expect(track.policy).toBe('adaptive-v3')
  expect(new Set(track.samples.map(({ itemId }) => item(itemId).skill))).toEqual(new Set(['grammar', 'reading', 'vocabulary']))
  expect(track.samples.some(({ itemId, mode, result }) => item(itemId).skill === 'grammar' && item(itemId).exercise?.kind === 'short' &&
    mode === 'text' && result === 'correct')).toBe(true)
  expect(track.samples.some(({ itemId, result }) => item(itemId).skill === 'vocabulary' &&
    item(itemId).exercise?.kind === 'short' && result === 'correct')).toBe(true)
  await expect(page.getByText(/Çalışma başlangıcı · A2/)).toBeVisible()
  await page.getByRole('button', { name: /Gelişimime dön|Gelişimim/, exact: true }).first().click()
  await expect(page.getByText('Henüz doğrulanmadı', { exact: true })).toHaveCount(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('Spanish placement keeps a declared guess when resuming and does not use it as independent evidence', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: /İspanyolca/ }).check()
  await page.getByRole('button', { name: 'Başlangıç taramasına geç' }).click()
  const field = page.locator('form.exercise-form fieldset')
  await expect(field).toBeVisible()
  const id = (await field.getAttribute('id'))!
  const exercise = item(id).exercise
  if (exercise?.kind !== 'single') throw new Error('Expected a choice for the first ES A1 item')
  await page.getByRole('checkbox', { name: 'Tahmin ettim' }).check()
  await field.getByRole('radio', { name: exercise.accepted, exact: true }).check()
  await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'Tahmin ettim' })).toBeChecked()
  await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples[0]).toMatchObject({
    itemId: id, guessed: true, result: 'correct',
  })
  await page.getByRole('button', { name: 'Öğretime geç', exact: true }).click()
  await expect(page.getByText('Henüz doğrulanmadı', { exact: true })).toHaveCount(6)
})

test('legacy Spanish adaptive mini placement still accepts saved production variants and reaches writing', async ({ page }) => {
  const at = '2026-11-20T10:00:00Z'
  const state = beginPlacementTrack(initialState({
    id: '368cb3df-2deb-4737-922f-944f4a6bbccb', language: 'es', estimate: 'A2', target: 'A2',
    minutes: 30, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), new Date(at).toISOString())
  const legacy = { ...state, placementTrack: { ...state.placementTrack!, bankVersion: 1 as const, policy: 'adaptive-v1' as const } }
  await page.clock.setFixedTime(new Date(at))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({
    name: 'legacy-es.json', mimeType: 'application/json', buffer: Buffer.from(exportBackup(legacy)),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  for (const suffix of ['g1', 'r1', 'r2', 'vr1', 'gp1', 'vp1']) {
    const id = `es.assess.a2.${suffix}`
    const exercise = item(id).exercise!
    if (exercise.kind === 'single') {
      const choice = suffix === 'r1' ? exercise.options.find((option) => option !== exercise.accepted)! : exercise.accepted
      await page.locator(`fieldset[id="${id}"]`).getByRole('radio', { name: choice, exact: true }).check()
      await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
      await expect(page.locator(`fieldset[id="${id}"]`)).toHaveCount(0)
    } else {
      if (exercise.kind !== 'short') throw new Error('Expected a Spanish typed answer')
      if (suffix === 'vp1') expect(exercise.accepted).toContain('acta')
      await answerText(page, id, suffix === 'vp1' ? 'acta' : exercise.accepted[0])
      await expect.poll(async () => (await stored(page)).placementTrack?.samples.find(({ itemId }) => itemId === id))
        .toMatchObject({ status: 'answered', timing: 'before_teaching', mode: 'text', result: 'correct' })
    }
  }
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Bugün', exact: true }).click()
  const lesson = catalog.es.unit.lessons[0]
  await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Derse başla', exact: true }).click()
  await page.getByRole('button', { name: 'Örneklerle başla', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Harf ile sesi eşleştir', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sonraki örnek', exact: true }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç', exact: true }).click()
  for (const [id, response] of [
    ['es.saludos.form.1.guided.1', 'Buenos'], ['es.saludos.form.2.guided.1', 'llamo'],
  ]) await page.locator(`fieldset[id="${id}"]`).getByRole('textbox').fill(response)
  await page.getByRole('button', { name: 'Yanıtları değerlendir', exact: true }).click()
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Kelimeleri öğren', exact: true })).toBeVisible()
  await teachSpanishWords(page, lesson)
  await page.getByRole('button', { name: 'Pratiğe başla', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Kendi mesajını yaz', exact: true })).toBeVisible()
  await expect(page.getByText('Bir kurs arkadaşına selam ver, adını söyle ve adını sor.', { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Yanıtın' })).toBeVisible()
})
