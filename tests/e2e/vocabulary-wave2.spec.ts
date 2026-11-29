import { expect, test } from '@playwright/test'
import { catalog } from '../../src/content/catalog'
import { vocabularyPool } from '../../src/content/vocabulary'
import { finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { sampleAnswers } from '../teaching-fixture'
import { storedLearning } from './teaching'

const now = '2026-11-30T10:00:00.000Z'
const due = '2026-12-01T10:00:00.000Z'
const zone = 'Europe/Istanbul'

for (const language of ['en', 'ru'] as const) {
  test(`${language} learns and recalls a wave-two card while preserving prior vocabulary`, async ({ page }) => {
    const course = catalog[language]
    const oldId = `${language}.pool-everyday.1.card`
    const old = vocabularyPool(course).get(oldId)!
    const earlier = '2026-11-26T12:00:00.000Z'
    const profile = initialState({
      id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6', language, estimate: 'B2', target: 'B2',
      minutes: language === 'en' ? 8 : 15, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
    })
    const placed = finishPlacement(profile, course, sampleAnswers(course.placement), earlier)
    const introduced = finishPoolVocabulary(placed, course, [oldId], sampleAnswers(poolVocabularyTasks(course, [oldId])), earlier, zone)
    const firstRecall = finishTypedReview(introduced, course, oldId, old.card.term, '2026-11-27T12:00:00.000Z')
    const state = finishTypedReview(firstRecall, course, oldId, old.card.term, '2026-11-28T12:00:00.000Z')

    await page.clock.setFixedTime(new Date(now))
    await page.goto('/')
    await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
    await page.getByLabel('Yedek dosyası').setInputFiles({
      name: 'wave-one-v5.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ schemaVersion: 5, state })),
    })
    await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()

    if (language === 'en') {
      await page.getByText('Neden bu çalışma?', { exact: true }).click()
      await page.getByRole('button', { name: /Bağımsız kelime çalışması.*ile devam et/ }).click()
    } else {
      await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
      await page.getByRole('button', { name: 'Kelime', exact: true }).click()
      await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
      await page.getByRole('radio', { name: '5 dk', exact: true }).check()
      await page.getByRole('button', { name: 'Başla', exact: true }).click()
    }

    await expect(page.getByRole('button', { name: 'Kelimeyi çalış', exact: true })).toBeVisible()
    const draft = (await storedLearning(page)).studyDrafts?.find(({ task }) => task.kind === 'vocabulary')
    if (draft?.task.kind !== 'vocabulary') throw new Error('Expected a vocabulary draft')
    const { cardIds } = draft.task
    expect(cardIds).toHaveLength(1)
    const [id] = cardIds
    expect(id).toContain(`${language}.pool-wave2-b2.`)
    const entry = vocabularyPool(course).get(id)!
    const { recognize, recall, use } = entry.learning
    if (recognize.kind !== 'single' || recall.kind !== 'fill' || use.kind !== 'open') throw new Error('Unexpected task type')

    await expect(page.getByRole('heading', { name: entry.card.term, exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Kelimeyi çalış', exact: true }).click()
    await page.getByRole('radio', { name: recognize.accepted, exact: true }).check()
    await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
    await page.getByPlaceholder('Yanıtını yaz…').fill(recall.accepted.at(-1)!)
    await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
    await page.getByRole('textbox', { name: 'Yanıtın' }).fill(use.sample)
    await page.getByRole('button', { name: 'Yanıtı kaydet', exact: true }).click()
    await expect(page.getByText('İnceleme bekliyor', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
    const saved = await storedLearning(page)
    expect(saved.reviews).toContainEqual(state.reviews[0])
    expect(saved.reviews.find(({ cardId }) => cardId === id)).toMatchObject({ dueAt: due, introducedAt: now })
    expect(saved.attempts.slice(0, state.attempts.length)).toEqual(JSON.parse(JSON.stringify(state.attempts)))

    await page.clock.setFixedTime(new Date('2026-12-01T09:59:59.999Z'))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Bugünkü plan' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kelimeleri tekrar et' })).toHaveCount(0)
    await page.clock.setFixedTime(new Date(due))
    await page.reload()
    await page.getByRole('button', { name: 'Kelimeleri tekrar et' }).click()
    await page.getByRole('textbox', { name: 'Hatırladığın ifade' }).fill(recall.accepted[0])
    await page.getByRole('button', { name: 'Yanıtı karşılaştır' }).click()
    await page.getByRole('button', { name: 'Tekrarı kaydet' }).click()
    const reviewed = await storedLearning(page)
    expect(reviewed.reviewHistory.at(-1)).toMatchObject({ cardId: id, mode: 'typed', result: 'remembered', at: due })
    expect(reviewed.reviews).toContainEqual(state.reviews[0])
  })
}
