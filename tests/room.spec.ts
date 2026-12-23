import { test, expect } from '@playwright/test'
test('房间支持双端编辑、光标、断线后重新提交与下载', async ({ browser, page, baseURL }) => {
  await page.goto('/?source=local')
  await page.getByRole('button', { name: '协作', exact: true }).click()
  await page.getByText('创建协作房间', { exact: true }).click()
  const url = await page.getByLabel('房间链接').inputValue({ timeout: 7000 })
  expect(new URL(url).search).toBe('')
  await page.keyboard.press('Escape')
  await page.getByLabel('协作', { exact: true }).click()
  await expect(page.locator('.room-bookmark a')).toHaveAttribute('href', new URL(url).hash)
  const guest = await browser.newContext({ baseURL })
  try {
    const other = await guest.newPage()
    await Promise.all([page.goto(url), other.goto(url)])
    await expect(page.getByText('2 人在线')).toBeVisible({ timeout: 10000 })
    await other.mouse.move(215, 285)
    await expect(page.locator('.room-cursor')).toBeVisible()
    await page.getByLabel('插入便签').click()
    await expect(other.locator('.element-host')).toContainText('双击编辑便签', { timeout: 8000 })
    await guest.setOffline(true)
    await other.getByLabel('插入便签').click()
    await expect(other.getByText('连接中断，自动重试中')).toBeVisible({ timeout: 6000 })
    await guest.setOffline(false)
    await expect(page.locator('.element-host')).toContainText(/双击编辑便签[\s\S]*双击编辑便签/, {
      timeout: 10000,
    })
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByLabel('下载当前画布').click(),
    ])
    expect(file.suggestedFilename()).toMatch(/\.drawnix$/)
  } finally {
    await guest.close()
  }
})
