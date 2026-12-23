import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function boot(p: Page) {
  await p.goto('/', { waitUntil: 'networkidle' })
  await expect(p.locator('.identity')).toBeVisible()
}
test('手动版本、恢复副本、删除和回收', async ({ page: p }) => {
  await boot(p)
  await p.getByLabel('版本历史').click()
  await p.getByPlaceholder('版本说明（可选）').fill('第一版路线')
  await p.getByText('保存版本', { exact: true }).click()
  await expect(p.locator('.revision')).toContainText('第一版路线')
  await p.getByRole('button', { name: '恢复副本' }).first().click()
  await expect(p.locator('.identity')).toContainText('京都旅行计划 · 恢复')
  await p.getByLabel('切换画布').click()
  p.once('dialog', (d) => d.accept())
  await p.getByText('删除当前画布').click()
  await expect(p.locator('.identity strong')).toHaveText('京都旅行计划')
  await p.reload({ waitUntil: 'networkidle' })
  await p.getByLabel('版本历史').click()
  await p.getByRole('button', { name: '回收站' }).click()
  await expect(p.locator('.revision')).toContainText('京都旅行计划 · 恢复')
  await p.getByRole('button', { name: '恢复副本' }).first().click()
  await expect(p.locator('.identity')).toContainText('恢复 · 恢复')
})
test('Markdown 文件、表格状态、筛选和持久化', async ({ page: p }) => {
  await boot(p)
  await p
    .locator('input[type=file]')
    .last()
    .setInputFiles({
      name: '车站.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('## 站点\n- 东京站'),
    })
  await expect(p.locator('.message')).toContainText('Markdown')
  await p.getByLabel('知识库').click()
  await p.getByLabel('表格视图').click()
  await p.getByLabel('状态 车站').selectOption('已完成')
  await p.getByLabel('按状态筛选').selectOption('已完成')
  await expect(p.locator('.notetable button')).toHaveCount(1)
  await p.waitForTimeout(400)
  await p.reload({ waitUntil: 'networkidle' })
  await p.getByLabel('知识库').click()
  await p.getByLabel('按状态筛选').selectOption('已完成')
  await expect(p.locator('.preview')).toContainText('东京站')
})
test('Excalidraw 场景可导出为图形并重新读取', async ({ page: p }) => {
  await boot(p)
  await p.getByRole('button', { name: '导出', exact: true }).click()
  const [download] = await Promise.all([
    p.waitForEvent('download', { timeout: 10000 }),
    p.getByText('Excalidraw 场景').click(),
  ])
  const buffer = await readFile(await download.path())
  const data = JSON.parse(buffer.toString())
  expect(data.type).toEqual('excalidraw')
  expect(data.elements.some((e: any) => e.text === '京都四日漫游')).toBeTruthy()
  expect(Object.keys(data.files).length).toBeGreaterThan(0)
  await p
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: '场景.excalidraw', mimeType: 'application/json', buffer })
  await expect(p.locator('.identity')).toContainText('场景')
  await expect(p.locator('.element-host')).toContainText('东山漫步')
})
test('专注模式可退出，常用尺寸工具不交叠', async ({ page: p }) => {
  await boot(p)
  for (const w of [320, 390, 768, 960, 980, 1024, 1150, 1280, 1440]) {
    await p.setViewportSize({ width: w, height: 830 })
    const overlaps = await p.evaluate(() => {
      const els = [
        '.identity',
        '.draw-toolbar',
        '.right',
        '.foot',
        '.app-toolbar',
        '.zoom-toolbar',
        '.side-tools',
      ]
      return els.flatMap((key, i) => {
        const a = document.querySelector(key)!.getBoundingClientRect()
        return els
          .slice(i + 1)
          .filter((next) => {
            const b = document.querySelector(next)!.getBoundingClientRect()
            return a.x < b.right && a.y < b.bottom && a.right > b.x && a.bottom > b.y
          })
          .map((other) => [key, other])
      })
    })
    expect(overlaps, 'width ' + w).toEqual([])
  }
  await p.getByLabel('专注模式').click()
  await expect(p.locator('.draw-toolbar')).toBeHidden()
  await p.keyboard.press('Escape')
  await expect(p.locator('.draw-toolbar')).toBeVisible()
})
