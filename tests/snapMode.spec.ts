import { test, expect } from '@playwright/test'

test('对象吸附控制实际拖动参考线，快捷键和菜单共用持久偏好', async ({ page: p }) => {
  const button = (name: string) => p.getByRole('button', { name, exact: true }).first()
  await p.goto('/', { waitUntil: 'networkidle' })
  for (const label of ['切换画布', '新建画布', '空白画布']) await button(label).click()
  await expect(p.locator('.blank')).toBeVisible()
  for (const [x, y] of [[360, 220], [680, 400]]) {
    await button('长方形 — R').click()
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + 140, y + 90, { steps: 12 })
    await p.mouse.up()
  }
  const moving = p.locator('.element-top-host .active-with-moving')
  async function nearTopEdge(enabled: boolean) {
    await p.mouse.click(570, 570)
    await p.mouse.move(680, 430)
    await p.mouse.down()
    // Finish one scene unit below the first rectangle's top edge.
    await p.mouse.move(705, 251, { steps: 12 })
    await expect(moving).toBeAttached()
    if (enabled) await expect(moving.locator('path').first()).toBeAttached()
    else await expect(moving.locator('path')).toHaveCount(0)
    await p.mouse.up()
  }
  await nearTopEdge(true)
  await p.keyboard.press('Control+z')
  await p.keyboard.press('Alt+s')
  await expect(p.locator('.message')).toHaveText('已关闭对象吸附')
  await nearTopEdge(false)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({ waitUntil: 'networkidle' })
  await button('切换画布').click()
  await p.getByRole('button', { name: /^开启对象吸附/ }).click()
  await expect(p.locator('.message')).toHaveText('已开启对象吸附')
})
