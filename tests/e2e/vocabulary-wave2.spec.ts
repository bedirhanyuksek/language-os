import { expect, test } from '@playwright/test'
import { catalog } from '../../src/content/catalog'
import { vocabularyPool } from '../../src/content/vocabulary'
import { independentCorrect, usedAnswerSupport } from '../../src/domain/assessment'
import { finishPlacement, finishPoolVocabulary, finishTypedReview, poolVocabularyTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { sampleAnswers } from '../teaching-fixture'
import { storedLearning } from './teaching'

const now = '2026-11-30T10:00:00.000Z'
const due = '2026-12-01T10:00:00.000Z'
const zone = 'Europe/Istanbul'

for (const language of ['en', 'ru'] as const) {
  test(`${language} can mark a wave-two word unknown without independent success`, async ({ page }) => {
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

    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => [{ lang: 'en-US', localService: false }, { lang: 'ru-RU', localService: false }],
        speak: () => { throw new Error('Remote speech must not run') },
      } })
    })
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
      await page.getByRole('button', { name: /Serbest kelime pratiği.*devam et/ }).click()
    } else {
      await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
      await page.getByRole('button', { name: 'Kelime', exact: true }).click()
      await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
      await page.getByRole('radio', { name: '5 dk', exact: true }).check()
      await page.getByRole('button', { name: 'Başla', exact: true }).click()
    }

    const intro = page.getByRole('button', { name: 'Kelimeyi çalış', exact: true })
    if (await intro.count()) await intro.click()
    const draft = (await storedLearning(page)).studyDrafts?.find(({ task }) => task.kind === 'vocabulary')
    if (draft?.task.kind !== 'vocabulary') throw new Error('Expected a vocabulary draft')
    const { cardIds } = draft.task
    expect(cardIds).toHaveLength(1)
    const [id] = cardIds
    expect(id).toContain(`${language}.pool-wave2-b2.`)
    const entry = vocabularyPool(course).get(id)!
    const { recall } = entry.learning
    if (recall.kind !== 'fill' && recall.kind !== 'short') throw new Error('Expected typed recall')

    await expect(page.getByRole('group', { name: /Anlamı bağlamdan çıkar/ })).toContainText(entry.card.term)
    await page.locator('details.word-hint summary').click()
    await expect(page.locator('details.word-hint')).toContainText(entry.card.context)
    for (let index = 0; index < 3 && await page.getByRole('button', { name: 'Bilmiyorum', exact: true }).count(); index++) {
      await page.getByRole('button', { name: 'Bilmiyorum', exact: true }).click()
      await expect(page.locator('.word-card')).toContainText('Bu ifade öğrenme ihtiyacı olarak kaydedildi')
      await expect(page.locator('.word-card')).toContainText(entry.card.meaning)
      await page.getByRole('button', { name: 'Kelimeyi cihaz sesiyle dinle' }).click()
      await expect(page.getByText(/Bu cihazda uygun yerel ses açılamadı/)).toBeVisible()
      await page.getByRole('button', { name: /^(Devam et|Çalışmayı bitir)$/ }).click()
    }
    await expect(page.getByRole('button', { name: 'Günlük plana dön', exact: true })).toBeVisible()
    await expect(page.getByText('İnceleme bekliyor', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
    const saved = await storedLearning(page)
    const wordAttempts = saved.attempts.filter(({ conceptId }) => conceptId === id)
    const unknown = wordAttempts.find(({ response }) => response === 'unknown')!
    expect(unknown).toMatchObject({ evidence: { outcome: 'review_required' } })
    expect(independentCorrect(unknown)).toBe(false)
    expect(wordAttempts.some(usedAnswerSupport)).toBe(true)
    expect(saved.reviews).toContainEqual(state.reviews[0])
    expect(saved.reviews.find(({ cardId }) => cardId === id)).toMatchObject({ dueAt: due, introducedAt: now })
    expect(saved.attempts.slice(0, state.attempts.length)).toEqual(JSON.parse(JSON.stringify(state.attempts)))

    await page.getByRole('button', { name: 'Ayarlar', exact: true }).click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Yedeği indir' }).click()
    await page.getByLabel('Yedek dosyası').setInputFiles((await (await download).path())!)
    await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
    await expect(page.getByRole('status')).toContainText('Yedek geri yüklendi')
    expect((await storedLearning(page)).attempts).toEqual(saved.attempts)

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


test('skipping the whole Spanish vocabulary group keeps the card available', async ({ page }) => {
  const state = finishPlacement(initialState({ id: '2eb3a9bf-2bcb-4408-9835-e4f97bebfda6', language: 'es',
    estimate: 'A1', target: 'A1', minutes: 5, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6],
  }), catalog.es, null, now)
  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({
    name: 'beginner.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 5, state })),
  })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  const openWords = async () => {
    await page.getByRole('button', { name: 'Çalışma Merkezi', exact: true }).click()
    await page.getByRole('button', { name: 'Kelime', exact: true }).click()
    await page.getByRole('button', { name: /^Yeni kelimeler/ }).click()
    await page.getByRole('radio', { name: '5 dk', exact: true }).check()
    await page.getByRole('button', { name: 'Başla', exact: true }).click()
    const intro = page.getByRole('button', { name: 'Kelimeyi çalış', exact: true })
    if (await intro.count()) await intro.click()
    await expect(page.getByRole('button', { name: 'Şimdilik geç', exact: true })).toBeVisible()
  }
  await openWords()
  const initial = (await storedLearning(page)).studyDrafts![0]
  await page.getByRole('button', { name: 'Şimdilik geç', exact: true }).click()
  await expect(page.getByText('Atladığın kelimeler daha sonra yeniden çalışılabilir.')).toBeVisible()
  const saved = await storedLearning(page)
  expect(saved.attempts).toEqual([])
  expect(saved.reviews).toEqual([])
  await page.getByRole('button', { name: 'Günlük plana dön', exact: true }).click()
  await openWords()
  expect((await storedLearning(page)).studyDrafts![0].task).toEqual(initial.task)
})
