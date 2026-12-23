import { expect, test } from '@playwright/test'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } })

test('激光笔独立渐隐、合并采样和手掌抬起不打断笔迹', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.keyboard.press('k')
  const svg = page.locator('.mori-laser > svg')
  const path = svg.locator('path')
  await svg.evaluate(el => {
    const pointer = (type: string, x: number, id = 12) => new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerType: id === 12 ? 'pen' : 'touch',
      pointerId: id, clientX: x, clientY: 380, buttons: type === 'pointerup' ? 0 : 1,
    })
    for (const x of [180, 600]) {
      el.dispatchEvent(pointer('pointerdown', x))
      el.dispatchEvent(pointer('lostpointercapture', x, 84))
      const move = pointer('pointermove', x + 72)
      Object.defineProperty(move, 'getCoalescedEvents', { value: () => [pointer('pointermove', x + 31)] })
      el.dispatchEvent(move)
      el.dispatchEvent(pointer('pointerup', x + 80))
    }
  })
  await expect(path).toHaveAttribute('d', /^M[^M]+M/)
  await expect(path).not.toHaveAttribute('d', /^M/)
  await expect(svg.locator('circle')).toHaveAttribute('r', '0')
})

test('激光笔记住色彩和宽度，光点模式支持手指按住与抬起', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.keyboard.press('k')
  await page.getByRole('button', { name: '激光笔设置' }).tap()
  await page.getByRole('button', { name: '激光颜色 #1971c2' }).tap()
  const width = page.getByRole('slider', { name: '激光宽度' })
  await width.press('End')
  const value = await width.inputValue()
  await page.getByRole('button', { name: '光点', exact: true }).tap()
  const svg = page.locator('.mori-laser > svg')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:300,y:520}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:550,y:520}]})
  await expect(svg.locator('circle')).not.toHaveAttribute('r','0')
  await expect(svg.locator('path')).not.toHaveAttribute('d', /^M/)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await expect(svg.locator('circle')).toHaveAttribute('r','0')
  await page.getByRole('button',{name:'退出激光笔'}).tap()
  await expect(svg).toHaveCount(0)
  await page.keyboard.press('k')
  await page.getByRole('button',{name:'激光笔设置'}).tap()
  await expect(width).toHaveValue(value)
  await expect(page.getByLabel('自选激光颜色')).toHaveValue('#1971c2')
  await expect(page.getByRole('button', { name: '光点', exact: true })).toHaveAttribute('aria-pressed','true')
})
