import { expect, test } from '@playwright/test'
import { catalog as poolCatalog } from '../../src/content/catalog'
import { vocabularyPool } from '../../src/content/vocabulary'
import { finishPlacement, poolVocabularyTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../../src/domain/study-session'
import { exportBackup } from '../../src/persistence/repository'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

test('measured target survives a legacy vocabulary draft and two extra activities', async ({ page }) => {
  const now = '2026-11-30T10:00:00.000Z'
  const previous = '2026-11-29T10:00:00.000Z'
  const course = catalog.es
  const lesson = course.unit.lessons.find(({ id }) => id === 'es.saludos')!
  const state = finishPlacement(initialState({
    id: '20e64cd2-1d07-451a-adf3-0f828259c214', language: 'es', estimate: 'A1', target: 'A2',
    minutes: 5, goals: ['general'], days: [1, 2, 3, 4, 5],
  }), course, null, previous)
  const cardId = 'es.pool-everyday.1.card'
  const { card, learning } = vocabularyPool(poolCatalog.es).get(cardId)!
  const tasks = poolVocabularyTasks(poolCatalog.es, [cardId])
  const draft: StudyDraft = {
    task: { kind: 'vocabulary', cardIds: [cardId] }, contentRevision: studyContentRevision([tasks, [card]]),
    contentVersion: 2, reason: 'new_learning', itemIds: tasks.map(({ exercise }) => exercise.id),
    minutes: 3, budget: 5, extraDay: '2026-11-30', elapsedSeconds: 17,
    id: '26fe187e-4e46-4124-afe5-a29bfce4cb58', openedAt: now, updatedAt: now, revision: 2, step: 2, plays: 0,
    answers: { [learning.recognize.id]: card.meaning, [learning.recall.id]: card.term }, supports: { wordInstruction: true },
  }
  const fixture = { ...state, activity: [{ id: 'initial-work', at: now, minutes: 5, elapsedSeconds: 301,
    kind: 'lesson' as const, itemId: lesson.id }], studyDrafts: [draft] }

  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'legacy-target.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(fixture)),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  const summary = page.getByRole('region', { name: 'Günlük çalışma özeti' })
  await expect(summary.getByRole('progressbar')).toHaveAttribute('value', '300')
  await expect(summary).toContainText('5 dk 1 sn')
  await expect(page.getByRole('heading', { name: 'Yarım kalan ek çalışma' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click()
  await expect(page.getByPlaceholder('Yanıtını yaz…')).toHaveValue(card.term)
  await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
  await page.getByRole('textbox', { name: 'Yanıtın' }).fill('Voy a llevar una botella reutilizable a la excursión.')
  await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
  await expect(page.getByText('İnceleme bekliyor', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Süre hedefi tamamlandı' })).toBeVisible()
  await page.getByRole('button', { name: 'Ek çalışmaya devam et', exact: true }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Örneklerle başla', exact: true }).click()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await page.locator('fieldset[id="es.saludos.form.1.guided.1"]').getByRole('textbox').fill('Buenos')
  await page.locator('fieldset[id="es.saludos.form.2.guided.1"]').getByRole('textbox').fill('llamo')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Süre hedefi tamamlandı' })).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.activity.filter(({ extraDay }) => extraDay).map(({ kind }) => kind)).toEqual(['vocabulary', 'lesson'])
  expect(saved.activity.filter(({ extraDay }) => !extraDay)).toEqual(fixture.activity)
  expect(saved.reviews.filter((item) => item.cardId === cardId)).toEqual([
    { cardId, step: 0, introducedAt: now, dueAt: '2026-12-01T10:00:00.000Z' },
  ])
  expect(saved.attempts.find(({ exerciseId }) => exerciseId === learning.use.id)?.evidence.outcome).toBe('review_required')
})

test('daily alternatives count towards an unfinished measured target', async ({ page }) => {
  const now = '2026-11-30T10:00:00.000Z'
  const state = finishPlacement(initialState({
    id: '20e64cd2-1d07-451a-adf3-0f828259c215', language: 'es', estimate: 'A1', target: 'A2',
    minutes: 5, goals: ['general'], days: [1, 2, 3, 4, 5],
  }), catalog.es, null, '2026-11-29T10:00:00.000Z')
  const fixture = { ...state, activity: [{ id: 'initial-work', at: now, minutes: 5, elapsedSeconds: 37,
    kind: 'lesson' as const, itemId: 'es.saludos' }] }
  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'partial.json', mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(fixture)) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await expect(page.getByRole('progressbar', { name: 'Ölçülen etkin süre hedefi' })).toHaveAttribute('value', '37')
  await page.getByRole('button', { name: /^Serbest kelime pratiği/ }).click()
  await expect(page.locator('.study-origin')).toHaveText('Bugünkü çalışma')
  const draft = (await storedLearning(page)).studyDrafts?.at(-1)
  expect(draft?.task.kind).toBe('vocabulary')
  expect(draft?.extraDay).toBeUndefined()
})
