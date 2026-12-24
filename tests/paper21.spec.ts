import { test, expect } from '@playwright/test'

test('点阵与线格可切换，快捷键保留上次底纹，刷新后仍然可用', async ({page}) => {
  await page.goto('/', {waitUntil: 'networkidle'})
  const button = (name: string) => page.getByRole('button', {name, exact:true})
  const canvas = page.locator('.plait-board-container .board-host-svg').first()
  const choose = async (name: string) => {
    await button('画布样式').click()
    await page.getByRole('group', {name:'画布底纹'}).getByRole('button', {name, exact:true}).click()
  }
  await choose('点阵')
  await expect(canvas).toHaveCSS('background-image', /radial-gradient/)
  await choose('方格')
  await expect(canvas).toHaveCSS('background-image', /linear-gradient.*linear-gradient/)
  await choose('横线')
  await expect(canvas).toHaveCSS('background-image', /^linear-gradient/)
  await expect(canvas).not.toHaveCSS('background-image', /linear-gradient.*linear-gradient/)
  await choose('空白')
  await expect(canvas).toHaveCSS('background-image', 'none')
  await page.keyboard.press("Control+'")
  await expect(page.locator('.workspace')).toHaveClass(/\bruled\b/)
  await expect(page.locator('.identity .saved')).toHaveAttribute('aria-label', '已保存到本机')
  await page.reload({waitUntil:'networkidle'})
  await button('画布样式').click()
  await expect(button('横线')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', {name:/^隐藏网格/}).click()
  await expect(canvas).toHaveCSS('background-image', 'none')
})

test.describe('平板底部工具', () => {
  test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
  test('横竖屏可直接选点阵，不遮挡笔模式', async ({page}) => {
    await page.goto('/', {waitUntil:'networkidle'})
    const trigger = page.getByRole('button', {name:'画布样式', exact:true})
    for (const [width,height] of [[1024,768],[768,1024]]) {
      await page.setViewportSize({width,height})
      const paper = (await trigger.boundingBox())!
      const pen = (await page.locator('.side-tools .pen-switch').boundingBox())!
      expect(paper.y).toBeGreaterThan(height - 75)
      expect(paper.x + paper.width).toBeLessThan(pen.x)
      await trigger.tap()
      await page.getByRole('button', {name:'点阵', exact:true}).tap()
      await expect(page.locator('.workspace')).toHaveClass(/\bdotted\b/)
    }
  })
})
