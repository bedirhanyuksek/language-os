import { expect, test, type Page } from '@playwright/test'
import { assessmentBank } from '../../src/content/assessment/bank'
import { beginPlacementTrack } from '../../src/domain/adaptive-placement'
import type { CEFRLevel } from '../../src/domain/model'
import { initialState, type LearningState } from '../../src/domain/state'
import { exportBackup } from '../../src/persistence/repository'
import { catalog } from './catalog-fixture'

test.setTimeout(75_000)

const item = (id: string) => assessmentBank.find((entry) => entry.id === id)!
const field = (page: Page, id: string) => page.locator(`fieldset[id="${id}"]`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const fixedDay = (page: Page, day: number) => page.clock.setFixedTime(new Date(`2026-11-${12 + day}T10:00:00Z`))

async function onboard(page: Page, language: 'en' | 'ru', estimate: string, target: string, minutes: number) {
  await fixedDay(page, 1)
  await page.goto('/')
  await page.getByRole('radio', { name: language === 'ru' ? /Rusça/ : /İngilizce/ }).check()
  await page.getByLabel('Tahmini seviyen').selectOption(estimate)
  await page.getByLabel('Hedef seviyen').selectOption(target)
  await page.getByLabel('Günlük süre (dk)').fill(String(minutes))
  await button(page, 'Başlangıç taramasına geç').click()
  await expect(page.getByRole('heading', { name: 'Başlangıç taraması' })).toBeVisible()
  return performance.now()
}

async function restoreV1Track(page: Page, estimate: CEFRLevel, target: CEFRLevel, minutes: number, language: 'en' | 'ru' = 'en') {
  await fixedDay(page, 1)
  await page.goto('/')
  const started = beginPlacementTrack(initialState({
    id: 'b70efd0e-390a-4083-bef0-62928d8a280c', language, estimate, target, minutes,
    goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), '2026-11-13T10:00:00.000Z')
  const oldTrack: LearningState = { ...started, placementTrack: { ...started.placementTrack!, bankVersion: 1, policy: 'adaptive-v1' } }
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({
    name: 'assessment-v1-bank.json', mimeType: 'application/json', buffer: Buffer.from(exportBackup(oldTrack)),
  })
  await button(page, 'Yedeği geri yükle').click()
  await expect(page.getByRole('heading', { name: 'Başlangıç taraması' })).toBeVisible()
  return performance.now()
}

async function choose(page: Page, id: string, correct = true) {
  const exercise = item(id).exercise
  if (exercise?.kind !== 'single') throw new Error('Expected a single-choice item')
  await field(page, id).getByRole('radio', {
    name: correct ? exercise.accepted : exercise.options.find((option) => option !== exercise.accepted),
    exact: true,
  }).check()
  await button(page, 'Yanıtı kaydet').click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples.some(({ itemId }) => itemId === id)).toBe(true)
}

async function answerText(page: Page, id: string, answer: string) {
  await field(page, id).getByRole('textbox').fill(answer)
  await button(page, 'Yanıtı kaydet').click()
  await expect.poll(async () => (await stored(page)).placementTrack?.samples.some(({ itemId }) => itemId === id)).toBe(true)
}

async function waitForNextSample(page: Page, previous: string | null) {
  await expect.poll(async () => (await page.locator('main .page-heading .eyebrow').allTextContents())[0]).not.toBe(previous ?? undefined)
}

async function unknownAndWait(page: Page) {
  const previous = await page.locator('main .page-heading .eyebrow').textContent()
  await button(page, 'Bilmiyorum').click()
  await waitForNextSample(page, previous)
}

async function playAudio(page: Page) {
  const audio = page.getByLabel('Değerlendirme sesini dinle')
  await expect(audio).toBeVisible()
  const duration = await audio.evaluate(async (node) => {
    const media = node as HTMLMediaElement
    const ended = new Promise<void>((resolve) => media.addEventListener('ended', () => resolve(), { once: true }))
    await media.play()
    await ended
    return media.duration
  })
  expect(duration).toBeGreaterThan(2)
}

async function stored(page: Page): Promise<LearningState> {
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

async function checkSkill(page: Page, name: string, ...texts: (string | RegExp)[]) {
  const overview = page.getByRole('heading', { name: 'Gelişimim', exact: true })
  if (!(await overview.isVisible())) await button(page, 'Gelişimim').click()
  await expect(overview).toBeVisible()
  await page.getByRole('button', { name: new RegExp('^' + name + ' ') }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  for (const text of texts) await expect(page.getByRole('main')).toContainText(text)
  await button(page, 'Gelişimime dön').click()
}

async function firstLesson(page: Page, language: 'en' | 'ru', lessonId: string, since: number) {
  const lesson = catalog[language].unit.lessons.find(({ id }) => id === lessonId)!
  expect((await stored(page)).attempts).toEqual([])
  await button(page, 'Bugün').click()
  await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
  await button(page, 'Derse başla').click()
  const examples = button(page, 'Örneklerle başla')
  const model = page.getByText(lesson.teaching!.models[0].phrase, { exact: true }).first()
  await expect(examples.or(model).first()).toBeVisible()
  if (await examples.isVisible()) await examples.click()
  await expect(model).toBeVisible()
  console.log(`Assessment to ${lessonId} first model (${test.info().project.name}): ${((performance.now() - since) / 1000).toFixed(1)}s`)
}

async function followup(page: Page) {
  if (!(await page.getByRole('heading', { name: 'Bugünkü plan', exact: true }).isVisible())) await button(page, 'Bugün').click()
  const collapsed = page.locator('details:not([open]) > summary').filter({ hasText: /^Ek değerlendirme$/ })
  await expect(collapsed.or(button(page, 'Ek değerlendirmeyi aç')).filter({ visible: true }).first()).toBeVisible()
  if (await collapsed.isVisible()) await collapsed.click()
  await button(page, 'Ek değerlendirmeyi aç').click()
  await expect(page.getByRole('heading', { name: 'Ek değerlendirme', exact: true })).toBeVisible()
}

async function finishMini(page: Page) {
  for (let index = 0; index < 12 && !(await page.getByRole('heading', { name: 'Gelişimim', exact: true }).count()); index++) {
    const result = page.getByRole('heading', { name: 'Tarama tamamlandı', exact: true })
    if (await result.isVisible()) {
      await button(page, 'Gelişimime dön').click()
      break
    }
    const previous = await page.locator('main .page-heading .eyebrow').textContent()
    const unknown = button(page, 'Bilmiyorum')
    if (await unknown.count()) {
      await expect(unknown).toBeEnabled()
      await unknown.click()
    } else {
      const skip = button(page, 'Şimdilik geç')
      await expect(skip).toBeEnabled()
      await skip.click()
    }
    await waitForNextSample(page, previous)
  }
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
}

test('Russian A1 with no Cyrillic evidence resumes an unfinished sample and receives Cyrillic teaching', async ({ page }) => {
  const since = await onboard(page, 'ru', 'A1', 'A1', 15)
  const draft = field(page, 'ru.assess.a1.r1').getByRole('radio', { name: 'КАССА', exact: true })
  await draft.check()
  await expect(page.getByText('Taslak bu cihazda kaydedildi.', { exact: true })).toBeVisible()
  await button(page, 'Daha sonra devam et').click()
  await button(page, 'Devam et').click()
  await expect(draft).toBeChecked()
  await page.reload()
  await expect(draft).toBeChecked()
  expect((await stored(page)).placementTrack?.samples).toEqual([])
  await unknownAndWait(page)
  await button(page, 'Şimdilik geç').click()
  await expect(field(page, 'ru.assess.a1.vr1')).toBeVisible()
  await finishMini(page)
  await checkSkill(page, 'Okuma', 'Bilmiyorum')
  await checkSkill(page, 'Dil bilgisi', 'Ertelendi')
  await checkSkill(page, 'Dinleme', 'Henüz doğrulanmadı')
  await checkSkill(page, 'Konuşma', 'Henüz doğrulanmadı')
  await firstLesson(page, 'ru', 'ru.cyrillic', since)
})

test.describe('media loaded without the installed cache', () => {
  test.use({ serviceWorkers: 'block' })

  test('Russian A1 corrupted local recording stays unavailable and transcript remains a separate evidence path', async ({ page, context }) => {
    await context.route('**/ru.assess.a1.l1*.mp3', (route) => route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      body: Buffer.from('corrupted local recording'),
    }))
    await restoreV1Track(page, 'A1', 'A1', 15, 'ru')
    await button(page, 'Bilmiyorum').click()
    await expect(field(page, 'ru.assess.a1.g1')).toBeVisible()
    await button(page, 'Şimdilik geç').click()
    await expect(page.getByLabel('Değerlendirme sesini dinle')).toBeVisible()

    await page.getByLabel('Değerlendirme sesini dinle').evaluate(async (node) => {
      const media = node as HTMLMediaElement
      media.muted = true
      await media.play().catch(() => undefined)
    })
    await expect(page.getByText('Yedek ses hazır. Dinlemek için oynat düğmesine bas.')).toBeVisible()
    await page.getByLabel('Değerlendirme sesini dinle').evaluate((node) => (node as HTMLAudioElement).play().catch(() => undefined))
    await expect(page.getByText('Ses kaydı açılamadı.', { exact: true })).toBeVisible()
    expect((await stored(page)).placementTrack!.samples.some(({ itemId }) => itemId === 'ru.assess.a1.l1')).toBe(false)

    await button(page, 'Metinle çalış').click()
    await expect(page.getByText(item('ru.assess.a1.l1').transcript!, { exact: true })).toBeVisible()
    await choose(page, 'ru.assess.a1.l1')
    await expect.poll(async () => (await stored(page)).placementTrack!.samples
      .find(({ itemId }) => itemId === 'ru.assess.a1.l1')).toMatchObject({
      status: 'answered', mode: 'transcript', result: 'correct',
    })
  })
})

test('English B1 bank v1 evidence reaches successful listening, a harder recording, and separate transcript evidence @full-only', async ({ page, context }) => {
  const since = await restoreV1Track(page, 'B1', 'C1', 30)
  await choose(page, 'en.assess.b1.g1')
  await answerText(page, 'en.assess.b1.v1', 'gave')
  await playAudio(page)
  await choose(page, 'en.assess.b1.l1')
  await choose(page, 'en.assess.b1.r1')
  await choose(page, 'en.assess.b1.vr1')
  await answerText(page, 'en.assess.b1.gp1', 'worked')
  await choose(page, 'en.assess.adv.g1')
  await choose(page, 'en.assess.b1.r3')
  await expect(page.getByRole('heading', { name: 'Gelişimim', exact: true })).toBeVisible()
  await checkSkill(page, 'Dinleme', /· Doğru/, 'Ses kaydıyla')
  await firstLesson(page, 'en', 'en.experience', since)

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await fixedDay(page, 2)
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await followup(page)
  await choose(page, 'en.assess.adv.v1')
  await followup(page)
  await expect(page.getByLabel('Değerlendirme sesini dinle')).toHaveAttribute('src', /en\.assess\.b1\.l2\.[a-f0-9]{12}\.kokoro-.*\.mp3$/)
  await playAudio(page)
  await choose(page, 'en.assess.b1.l2')
  await fixedDay(page, 3)
  await page.reload()
  await followup(page)
  await button(page, 'Metinle çalış').click()
  await expect(field(page, 'en.assess.b1.l3')).toBeVisible()
  await expect(page.getByText('Taslak bu cihazda kaydedildi.', { exact: true })).toBeVisible()
  await page.reload()
  await followup(page)
  await expect(page.getByText(item('en.assess.b1.l3').transcript!, { exact: true })).toBeVisible()
  await choose(page, 'en.assess.b1.l3')
  await checkSkill(page, 'Dinleme', 'Metin yardımıyla')
  await fixedDay(page, 3)
  await page.reload()
  await followup(page)
  await answerText(page, 'en.assess.b1.g2', 'have worked')
  await checkSkill(page, 'Dil bilgisi', /Tarihi belirtilmeyen deneyimi kurma · Doğru/)
  const samples = (await stored(page)).placementTrack!.samples
  expect(samples.find(({ itemId }) => itemId === 'en.assess.b1.g2')).toMatchObject({ timing: 'after_teaching', mode: 'text', result: 'correct' })
  expect(samples.find(({ itemId }) => itemId === 'en.assess.b1.l3')).toMatchObject({ mode: 'transcript', timing: 'before_teaching' })
  expect(new Set(samples.map(({ itemId }) => itemId)).size).toBe(samples.length)
})

test('English C1 bank v1 reaches a source lesson, then leaves original writing pending and speaking unmeasured', async ({ page }) => {
  const since = await restoreV1Track(page, 'C1', 'C2', 60)
  await choose(page, 'en.assess.adv.r1')
  await choose(page, 'en.assess.adv.g1')
  await choose(page, 'en.assess.adv.v1')
  await expect(page.getByLabel('Değerlendirme sesini dinle')).toBeVisible()
  await button(page, 'Şimdilik geç').click()
  await checkSkill(page, 'Okuma', /· Doğru/)
  await firstLesson(page, 'en', 'en.evidence', since)

  await fixedDay(page, 2)
  await page.reload()
  await followup(page)
  await choose(page, 'en.assess.adv.r2', false)
  await followup(page)
  await expect(field(page, 'en.assess.b1.r1')).toBeVisible()
  await choose(page, 'en.assess.b1.r1', false)
  await checkSkill(page, 'Okuma', 'Duyuruda eylem ve ayrıntı')
  await fixedDay(page, 3)
  await page.reload()
  await followup(page)
  await choose(page, 'en.assess.adv.r4')
  await followup(page)
  await choose(page, 'en.assess.adv.g2')

  await fixedDay(page, 4)
  await page.reload()
  await followup(page)
  await answerText(page, 'en.assess.adv.v2', 'grain')
  await checkSkill(page, 'Kelime', 'Kalıbı bağımsız hatırlama')
  await followup(page)
  await field(page, 'en.assess.adv.write').getByRole('textbox').fill(
    'I would test the reminder on a second site before expanding it. One library reported fewer late returns, but that change alone cannot tell us whether the reminder caused the decrease.',
  )
  await button(page, 'Yanıtı kaydet').click()
  await checkSkill(page, 'Yazma', 'İnceleme bekliyor')
  await checkSkill(page, 'Konuşma', 'Henüz doğrulanmadı')
  const state = await stored(page)
  expect(state.attempts).toEqual([])
  expect(state.placementTrack?.samples.some(({ itemId }) => itemId === 'en.assess.adv.r3')).toBe(false)
})
