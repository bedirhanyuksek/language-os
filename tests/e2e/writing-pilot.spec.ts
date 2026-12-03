import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

for (const scenario of [
  { language: /İngilizce/, band: 'B1', title: 'Davet için yeni bir plan', declaration: 'Yardım almadım',
    result: 'Bağımsız yazma beyanı', text: 'Thanks for inviting me. I have to work on Saturday. Could we meet on Sunday at five instead?' },
  { language: /Rusça/, band: 'A1', title: 'Yeni gruba kısa bir tanışma mesajı', declaration: 'Yardım aldım',
    result: 'Yardım alındığı beyan edildi', text: 'Меня зовут Мира. Я живу в Измире. Я люблю читать.' },
]) {
  test(`${scenario.band} writing pilot resumes the draft and reports its declaration without a band`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('radio', { name: scenario.language }).check()
    await page.getByLabel('Tahmini seviyen').selectOption(scenario.band)
    await page.getByLabel('Hedef seviyen').selectOption('B1')
    await button(page, 'Başlangıç taramasına geç').click()
    await button(page, 'Öğretime geç').click()
    await page.getByRole('button', { name: /^Yazma / }).click()
    await button(page, 'Yazma değerlendirmesini başlat').click()
    const answer = page.getByRole('textbox', { name: 'Yanıtın' })
    await expect(page.getByText(scenario.title, { exact: false })).toBeVisible()
    await answer.fill(scenario.text)
    await expect(button(page, 'Metni gönder')).toBeDisabled()
    await page.getByRole('radio', { name: scenario.declaration, exact: true }).check()
    await expect(page.getByText('Taslak bu cihazda kaydedildi.')).toBeVisible()
    await button(page, 'Daha sonra devam et').click()
    await page.reload()
    await button(page, 'Gelişimim').click()
    await page.getByRole('button', { name: /^Yazma / }).click()
    await button(page, 'Yazmaya devam et').click()
    await expect(answer).toHaveValue(scenario.text)
    await expect(page.getByRole('radio', { name: scenario.declaration, exact: true })).toBeChecked()
    await expect(page.getByText('Örnek metni göster', { exact: true })).toHaveCount(0)
    await button(page, 'Metni gönder').click()
    await expect(page.getByRole('heading', { name: 'İnceleme bekliyor', exact: true })).toBeVisible()
    await expect(page.getByText(scenario.text, { exact: true })).toBeVisible()
    await expect(page.getByText(scenario.result, { exact: true })).toBeVisible()
    await page.getByText('Yazma değerlendirme ölçütleri', { exact: true }).click()
    await expect(page.getByText('Anlaşılabilirlik', { exact: true })).toBeVisible()
    await button(page, 'Gelişimime dön').click()
    await page.getByRole('button', { name: /^Yazma / }).click()
    await expect(page.getByRole('main')).toContainText('İnceleme bekliyor')
    await expect(page.getByRole('main')).toContainText(scenario.result)
    await expect(page.getByRole('main')).not.toContainText('Düşük güven')
    await expect(button(page, 'Gönderilen yazıyı aç')).toBeVisible()
  })
}
