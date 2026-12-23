import { expect, test, type CDPSession, type Page } from '@playwright/test'

// Chromium emulates touch and pen hardware here. Safari still needs device testing.
test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 1024, height: 768 },
  userAgent:
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
})

function elements(page: Page) {
  return page.locator('.element-host > [plait-data-id]')
}

async function touch(client: CDPSession, positions: (step: number) => number[][]) {
  for (let step = 0; step <= 12; step++) {
    await client.send('Input.dispatchTouchEvent', {
      type: step ? 'touchMove' : 'touchStart',
      touchPoints: positions(step).map(([x, y], id) => ({ id: id + 1, x, y, force: 0.55 })),
    })
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function brush(page: Page) {
  await page.locator('.draw-toolbar').getByRole('button', { name: /画笔/ }).first().tap()
}

const stroke = (step: number) => [[155 + 12 * step, 225 + 5 * step]]

test.beforeEach(async ({ page }) => {
  // Plain local-network HTTP lacks randomUUID in several browsers.
  await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined }))
  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(elements(page).first()).toBeVisible()
})
test('平板旋转重新适配，导图避开上下工具栏', async ({ page }) => {
  for (const [width, height] of [
    [1024, 768],
    [768, 1024],
    [1194, 834],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(410)
    const scene = (await page.locator('.element-host').boundingBox())!
    const toolbar = (await page.locator('.draw-toolbar').boundingBox())!
    expect(scene.y).toBeGreaterThan(toolbar.y + toolbar.height)
    expect(scene.y + scene.height).toBeLessThan(height - 59)
    expect(scene.x + scene.width).toBeLessThan(width - 63)
  }
})

test('平板单指绘图，双指平移和捏合缩放不增加笔迹', async ({ page }) => {
  const client = await page.context().newCDPSession(page)
  const scene = elements(page)
  const before = await scene.count()
  const x = async () => (await scene.first().boundingBox())!.x
  const start = await x()
  const zoom = page.locator('.zoom-menu-trigger')
  const initialZoom = await zoom.innerText()
  await touch(client, (step) => [
    [400 + step * 8, 440],
    [575 + step * 8, 440],
  ])
  await expect.poll(async () => (await x()) - start).toBeGreaterThan(30)
  await touch(client, (step) => [
    [390 - 7 * step, 450],
    [590 + 7 * step, 450],
  ])
  await expect(zoom).not.toHaveText(initialZoom)
  await expect(scene).toHaveCount(before)
  await brush(page)
  await touch(client, stroke)
  await expect(scene).toHaveCount(before + 1)
})

test('平板仅用笔绘制时单指不动，双指移动视口，笔尖绘图，偏好刷新后保留', async ({ page }) => {
  const client = await page.context().newCDPSession(page)
  const toggle = page.getByRole('button', { name: '仅用笔绘制', exact: true })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.tap()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await brush(page)
  const scene = elements(page)
  const before = await scene.count()
  const start = (await scene.first().boundingBox())!.x
  await touch(client, stroke)
  expect((await scene.first().boundingBox())!.x).toBeCloseTo(start,1)
  await expect(scene).toHaveCount(before)
  await touch(client, step => [[300 + 8 * step, 420], [500 + 8 * step, 420]])
  await expect.poll(async () => Math.abs((await scene.first().boundingBox())!.x - start - 96)).toBeLessThan(3)
  await expect(scene).toHaveCount(before)
  for (let step = 0; step <= 13; step++) {
    const [[x, y]] = stroke(step)
    await client.send('Input.dispatchMouseEvent', {
      type: step === 0 ? 'mousePressed' : step === 13 ? 'mouseReleased' : 'mouseMoved',
      x,
      y,
      pointerType: 'pen',
      button: 'left',
      buttons: step === 13 ? 0 : 1,
      force: step === 13 ? 0 : 0.1 + step * 0.07,
      clickCount: 1,
    })
  }
  await expect(scene).toHaveCount(before + 1)
  await expect(page.locator('[data-pen-stroke]')).toHaveCount(1)
  await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('[data-pen-stroke]')).toHaveCount(1)
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.tap()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})
