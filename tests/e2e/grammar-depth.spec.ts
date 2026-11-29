import { expect, test } from '@playwright/test'
import { finishPlacement, lessonTasks } from '../../src/domain/progress'
import { initialState } from '../../src/domain/state'
import { studyContentRevision, type StudyDraft } from '../../src/domain/study-session'
import { completePrerequisites, sampleAnswers } from '../teaching-fixture'
import { catalog } from './catalog-fixture'
import { storedLearning } from './teaching'

const previousDay = '2026-11-29T10:00:00.000Z'
const now = '2026-11-30T10:00:00.000Z'

test('a pre-expansion Russian lesson draft resumes with the new notes and keeps its answers', async ({ page }) => {
  const course = catalog.ru
  const lesson = course.unit.lessons.find(({ id }) => id === 'ru.product-fit')!
  const learner = initialState({ id: 'a8d66e50-f948-45b4-bca4-4e3efc743cc5', language: 'ru', estimate: 'A1', target: 'A1',
    minutes: 10, goals: ['general'], days: [0, 1, 2, 3, 4, 5, 6] })
  const placed = finishPlacement(learner, course, sampleAnswers(course.placement), previousDay)
  const prepared = completePrerequisites(placed, course, lesson, previousDay)
  const tasks = lessonTasks(prepared, lesson)
  const exercise = tasks[0].exercise
  if (exercise.kind !== 'fill') throw new Error('Expected a guided production task')
  const draft: StudyDraft = {
    id: '7c56ec46-d01c-4a44-8bea-472430af5a42', task: { kind: 'lesson', lessonId: lesson.id }, reason: 'new_learning',
    itemIds: tasks.map(({ exercise }) => exercise.id), contentVersion: course.version,
    contentRevision: studyContentRevision([tasks, lesson.teaching, lesson.pedagogy?.rubric]),
    minutes: 5, budget: 10, openedAt: previousDay, updatedAt: previousDay, revision: 1, step: 2, plays: 0,
    answers: { [exercise.id]: exercise.accepted[0] }, supports: { instruction: true }, elapsedSeconds: 12,
  }

  await page.clock.setFixedTime(new Date(now))
  await page.goto('/')
  await page.getByText('Önceden kaydedilmiş bir yedeğin var mı?').click()
  await page.getByLabel('Yedek dosyası').setInputFiles({ name: 'grammar-v5.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 5, state: { ...prepared, studyDrafts: [draft] } })) })
  await page.getByRole('button', { name: 'Yedeği geri yükle' }).click()
  await page.getByRole('button', { name: 'Kaldığın yerden devam et', exact: true }).click()
  const guided = page.locator(`fieldset[id="${exercise.id}"]`).getByRole('textbox')
  await expect(guided).toHaveValue(exercise.accepted[0])
  await page.getByRole('button', { name: 'Örneklere dön' }).click()
  await expect(page.getByRole('heading', { name: 'Yapı ve kullanım' })).toBeVisible()
  await expect(page.getByText('Вот новый рюкзак, новая куртка и новое пальто.')).toBeVisible()
  await page.getByRole('button', { name: 'Sonraki örnek' }).click()
  await expect(page.getByText(/«Покажите» ile istenen eşya/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sık hata' })).toBeVisible()
  await page.getByRole('button', { name: 'Rehberli pratiğe geç' }).click()
  await expect(guided).toHaveValue(exercise.accepted[0])

  const saved = await storedLearning(page)
  expect(saved.reviews).toEqual(prepared.reviews)
  expect(saved.attempts).toEqual(JSON.parse(JSON.stringify(prepared.attempts)))
})
