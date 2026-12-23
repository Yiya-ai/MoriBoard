import { expect, test } from '@playwright/test'

test('多选图形按边缘对齐、等间距分布并逐步撤销重做', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await page.goto('/', { waitUntil: 'networkidle' })
  await button('切换画布').click()
  await button('新建画布').click()
  await button('空白画布').click()
  for (const [x, y, w] of [[340, 180, 100], [505, 330, 120], [880, 470, 90]]) {
    await page.keyboard.press('2')
    // Measure actual model edges without hand-drawn stroke jitter.
    if(x===340) {
      await button('标准笔触').click()
      await button('原始边角').click()
    }
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + w, y + 70, { steps: 8 })
    await page.mouse.up()
  }
  const shapes = page.locator('[plait-geometry]')
  await expect(shapes).toHaveCount(3)
  const boxes = () => shapes.evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect()
    return [Math.round(rect.left), Math.round(rect.right), Math.round(rect.top)]
  }).sort((a, b) => a[0] - b[0]))
  await page.mouse.click(700, 580)
  await page.keyboard.press('Control+a')
  await expect(button('顶端对齐')).toBeVisible()
  const initial = await boxes()
  await button('顶端对齐').click()
  await expect.poll(async () => new Set((await boxes()).map(b => b[2])).size).toBe(1)
  const aligned = await boxes()
  await button('水平分布').click()
  await expect.poll(async () => {
    const [a, b, c] = await boxes()
    return Math.abs((b[0] - a[1]) - (c[0] - b[1]))
  }).toBeLessThanOrEqual(2)
  const distributed = await boxes()
  await page.keyboard.press('Control+z')
  await expect.poll(boxes).toEqual(aligned)
  await page.keyboard.press('Control+z')
  await expect.poll(boxes).toEqual(initial)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(boxes).toEqual(aligned)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(boxes).toEqual(distributed)
})
