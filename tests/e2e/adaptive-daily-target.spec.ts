import { expect, test } from '@playwright/test'
import { catalog as poolCatalog } from '../../src/content/catalog'
import { vocabularyPool } from '../../src/content/vocabulary'
import { finishPlacement, poolVocabularyTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

test('daily target stays complete across a preserved extra draft and two completed extra activities', async ({ page }) => {
  const now = '2026-11-30T10:00:00.000Z'
  const previous = '2026-11-29T10:00:00.000Z'
  const course = catalog.es
  const lesson = course.unit.lessons.find(({ id }) => id === 'es.saludos')!
  const { cardId, recall } = lesson.pedagogy!.vocabulary[0]
  if (recall.kind !== 'fill' && recall.kind !== 'short') throw new Error('Expected a typed review')
  const state = finishPlacement(initialState({
    id: '20e64cd2-1d07-451a-adf3-0f828259c214', language: 'es', estimate: 'A1', target: 'A2',
    minutes: 5, goals: ['general'], days: [1, 2, 3, 4, 5],
  }), course, null, previous)
  const fixture = { ...state,
    activity: [{ id: 'initial-work', at: now, minutes: 4, elapsedSeconds: 31, kind: 'lesson', itemId: lesson.id }],
    reviews: [{ cardId, introducedAt: previous, dueAt: now, step: 0 }],
  }

  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'legacy-target.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 2, state: fixture })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  const summary = page.getByRole('region', { name: 'Günlük çalışma özeti' })
  await expect(summary.getByRole('progressbar')).toHaveAttribute('value', '4')
  await expect(summary.locator('dl > div').filter({ hasText: 'Ölçülen etkin süre' })).toContainText('31 sn')
  await expect(summary.locator('dl > div').filter({ hasText: 'Vadesi gelen tekrar' })).toContainText('1')
  await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
  await page.getByRole('textbox', { name: 'Hatırladığın ifade' }).fill(recall.accepted[0])
  await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
  await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
  await expect(page.getByRole('heading', { name: 'Günlük hedef tamamlandı' })).toBeVisible()
  await expect(summary.getByRole('progressbar')).toHaveAttribute('value', '5')
  await page.getByText('Neden bu çalışma?', { exact: true }).click()
  await page.getByRole('button', { name: 'Ek kelime çalışması' }).click()

  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'botella reutilizable' })).toBeVisible()
  await page.getByRole('button', { name: 'Kelimeyi çalış' }).click()
  await page.getByRole('radio', { name: 'yeniden kullanılabilir şişe' }).check()
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await page.getByPlaceholder('Yanıtını yaz…').fill('botella reutilizable')
  await expect.poll(async () => (await storedLearning(page)).studyDrafts?.[0]?.answers['es.pool-everyday.1.card.recall'])
    .toBe('botella reutilizable')

  await page.reload()
  await expect(page.getByText('Günlük hedef tamamlandı', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Yarım kalan ek çalışma' })).toBeVisible()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click()
  await expect(page.getByPlaceholder('Yanıtını yaz…')).toHaveValue('botella reutilizable')
  const draft = (await storedLearning(page)).studyDrafts?.find(({ task }) => task.kind === 'vocabulary')
  if (draft?.task.kind !== 'vocabulary') throw new Error('Expected a vocabulary draft')
  const { cardIds } = draft.task
  const remainingCards = cardIds.slice(1)
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  await page.getByRole('textbox', { name: 'Yanıtın' }).fill('Voy a llevar una botella reutilizable a la excursión.')
  await page.getByRole('button', { name: 'Yanıtı kaydet' }).click()
  for (const cardId of remainingCards) {
    const entry = vocabularyPool(poolCatalog.es).get(cardId)!
    await expect(page.getByRole('heading', { name: entry.card.term, exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Kelimeyi çalış' }).click()
    for (const { exercise } of poolVocabularyTasks(poolCatalog.es, [cardId])) {
      const group = page.locator(`fieldset[id="${exercise.id}"]`)
      if (exercise.kind === 'single') await group.getByRole('radio', { name: exercise.accepted, exact: true }).check()
      else if (exercise.kind === 'fill') await group.getByRole('textbox').fill(exercise.accepted[0])
      else if (exercise.kind === 'open') await group.getByRole('textbox').fill(exercise.sample)
      else throw new Error('Unexpected pool exercise')
      await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
    }
  }
  await expect(page.getByText('İnceleme bekliyor', { exact: true })).toHaveCount(cardIds.length)
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()

  await page.getByRole('button', { name: 'Öğrenmeye devam et' }).click()
  await expect(page.getByText('Ek çalışma', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await page.locator('fieldset[id="es.saludos.form.1.guided.1"]').getByRole('textbox').fill('Buenos')
  await page.locator('fieldset[id="es.saludos.form.2.guided.1"]').getByRole('textbox').fill('llamo')
  await page.getByRole('button', { name: 'Yanıtları değerlendir' }).click()
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Günlük hedef tamamlandı' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Öğrenmeye devam et' })).toBeVisible()
  const saved = await storedLearning(page)
  const extra = saved.activity.filter(({ extraDay }) => extraDay)
  expect(extra.map(({ kind }) => kind)).toEqual(['vocabulary', 'lesson'])
  expect(saved.activity.filter(({ extraDay }) => !extraDay).reduce((sum, { minutes }) => sum + minutes, 0)).toBe(5)
  expect(saved.reviews.filter(({ cardId }) => cardId === 'es.pool-everyday.1.card')).toEqual([
    { cardId: 'es.pool-everyday.1.card', step: 0, introducedAt: now, dueAt: '2026-12-01T10:00:00.000Z' },
  ])
  expect(saved.reviews.filter(({ cardId }) => cardIds.includes(cardId))).toHaveLength(cardIds.length)
  expect(saved.attempts.filter(({ lessonId }) => lessonId === lesson.id)).toHaveLength(2)
})
