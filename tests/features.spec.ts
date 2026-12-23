import { test, expect } from '@playwright/test'
test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByLabel('切换画布')).toBeVisible()
})
test('导图布局切换后重新排版，添加子主题', async ({ page: p }) => {
  await p.getByLabel('切换画布').click()
  await p.getByText('新建画布').click()
  await p.getByRole('button', { name: '思维导图', exact: true }).click()
  await p.waitForTimeout(350)
  const root = p.getByText('中心主题', { exact: true }).first()
  await root.click({ force: true })
  await p.getByLabel('导图布局').click({ timeout: 5000 })
  await p.getByText('向下布局', { exact: true }).click()
  await p.waitForTimeout(250)
  const center = await root.boundingBox()
  const child = await p.getByText('分支主题 2', { exact: true }).first().boundingBox()
  expect(child!.y).toBeGreaterThan(center!.y + 10)
  await p.mouse.click(125, 190)
  await root.click({ force: true })
  await p.getByLabel('添加子主题').click({ timeout: 5000 })
  await p.waitForTimeout(240)
  await p.keyboard.insertText('新增项目')
  await p.mouse.click(125, 190)
  await expect(p.locator('.element-host')).toContainText('新增项目')
})
test('笔记双向链接可以来回跳转', async ({ page: p }) => {
  await p.getByLabel('知识库').click()
  await p.getByText('京都交通备忘').click()
  await p.getByLabel('笔记正文').fill('## 路线\n见 [[拍摄地点清单]]')
  await p.getByRole('button', { name: '预览', exact: true }).click()
  await p.locator('.note-preview button').click()
  await expect(p.getByPlaceholder('笔记标题')).toHaveValue('拍摄地点清单')
  await p.locator('.note-backlinks button').click()
  await expect(p.getByPlaceholder('笔记标题')).toHaveValue('京都交通备忘')
})
for (const [button, source, needle] of [
  ['marmaid-to-drawnix-button', 'flowchart LR\n A[Research] --> B[Release]', 'Release'],
  ['markdown-to-drawnix-button', '# Schedule\n- Monday\n- Tuesday', 'Tuesday'],
]) {
  test('文本转图并插入 ' + needle, async ({ page: p }) => {
    await p.getByLabel('更多工具').click()
    await p.getByTestId(button).click({ timeout: 5000 })
    await p.locator('.ttd-dialog textarea').fill(source, { timeout: 6000 })
    await expect(p.locator('.ttd-dialog .element-host')).toContainText(needle, { timeout: 12000 })
    await p.locator('.ttd-dialog textarea').press('Control+Enter')
    await expect(p.locator('.ttd-dialog')).toHaveCount(0)
    await expect(p.locator('.element-host')).toContainText(needle)
  })
}
