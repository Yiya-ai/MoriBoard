import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.keyboard.press('7')
})

async function strokes(page: Page) {
  await page.getByRole('button', { name: '切换画布', exact: true }).first().tap()
  await page.getByRole('button', { name: '导出', exact: true }).first().tap()
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByText('可编辑画布', { exact: true }).click(),
  ])
  const { elements } = JSON.parse(await readFile(await file.path(), 'utf8'))
  return elements.filter((e: { type: string }) => e.type === 'freehand')
}

for (const brush of ['classic', 'excalidraw']) {
  test(`${brush} 连续快写，漏抬笔、跨出画布、复用笔 ID 后每一笔仍独立保存`, async ({ page }) => {
    await page.locator('.board-host-svg').evaluate((svg, brush) => {
      localStorage.setItem('mori-brush-engine', brush)
      function fire(type: string, pointerId: number, clientX: number, target: Element = svg) {
        const up = type === 'pointerup'
        target.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, pointerType: 'pen', pointerId, isPrimary: true,
          clientX, clientY: 350, buttons: up ? 0 : 1, button: type === 'pointermove' ? -1 : 0,
          pressure: up ? 0 : .6,
        }))
      }
      for (let i = 0; i < 32; i++) {
        const id = 71 + Math.floor(i / 2)
        const x = 230 + 16 * i
        fire('pointerdown', id, x)
        if (i % 4 === 2) fire('pointerup', id - 1, x - 10)
        if (i % 4 === 3) {
          fire('pointerup', id, x)
        } else {
          const target = i % 4 === 2 ? document.body : svg
          fire('pointermove', id, x + 5, target)
          if (i % 4 === 2) fire('pointerup', id, x + 7, target)
        }
      }
    }, brush)
    const ink = page.locator('.element-host [data-pen-stroke]')
    await expect(ink).toHaveCount(32)
    await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
    await page.reload({ waitUntil: 'networkidle' })
    await expect(ink).toHaveCount(32)
    const lines = await strokes(page)
    expect(lines).toHaveLength(32)
    for (const [i, line] of lines.entries()) {
      const offsets = line.points.map(([x]: number[]) => x - line.points[0][0])
      expect(Math.max(...offsets)).toBeLessThan(10)
      expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0)
      expect(line.pressures).toHaveLength(line.points.length)
      if (i % 4 !== 3) expect(Math.max(...offsets)).toBeGreaterThan(1)
      if (i % 4 === 2) expect(line.points.length).toBeGreaterThanOrEqual(3)
    }
  })
}

test('经典笔触保留同一时间戳内的转折和收笔采样', async ({ page }) => {
  await page.locator('.board-host-svg').evaluate(svg => {
    localStorage.setItem('mori-brush-engine', 'classic')
    const event = (type: string, clientX: number, clientY: number, pressure: number) => {
      const e = new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerType: 'pen', pointerId: 91, isPrimary: true,
        clientX, clientY, pressure, buttons: type === 'pointerup' ? 0 : 1, button: type === 'pointermove' ? -1 : 0,
      })
      Object.defineProperty(e, 'timeStamp', { value: 200 })
      return e
    }
    svg.dispatchEvent(event('pointerdown', 400, 350, .2))
    const move = event('pointermove', 420, 370, .6)
    Object.defineProperty(move, 'getCoalescedEvents', { value: () => [
      event('pointermove', 420, 350, .4), event('pointermove', 420, 370, .6),
    ] })
    svg.dispatchEvent(move)
    const up = event('pointerup', 440, 380, 0)
    Object.defineProperty(up, 'getCoalescedEvents', { value: () => [event('pointermove', 430, 380, .8)] })
    svg.dispatchEvent(up)
  })
  const [line] = await strokes(page)
  expect(line.pressures).toEqual([.2, .4, .6, .8, 0])
  expect(line.points).toHaveLength(5)
})

test('浏览器原生笔事件连续短划时捕获到画布，手掌接触不打断笔画', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', '原生笔事件通过 Chromium 调试协议注入')
  const host = page.locator('.board-host-svg')
  await host.evaluate(svg => {
    let count = 0
    svg.addEventListener('gotpointercapture', e => {
      if ((e as PointerEvent).pointerType === 'pen' && e.target === svg) svg.setAttribute('data-pen-captures', String(++count))
    })
  })
  const cdp = await page.context().newCDPSession(page)
  for (let i = 0; i < 12; i++) {
    const x = 400 + i * 9
    const pen = { pointerType: 'pen', button: 'left', x, y: 350, clickCount: i % 2 + 1 } as const
    await cdp.send('Input.dispatchMouseEvent', { ...pen, type: 'mousePressed', buttons: 1, force: .6 })
    if (i === 3) {
      await host.evaluate(svg => {
        for (const type of ['pointerdown', 'pointerup']) {
          svg.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 787,
            clientX: 560, clientY: 400, width: 55, height: 55, buttons: type === 'pointerdown' ? 1 : 0,
          }))
        }
      })
    }
    await cdp.send('Input.dispatchMouseEvent', { ...pen, type: 'mouseMoved', x: x + 4, buttons: 1, force: .8 })
    await cdp.send('Input.dispatchMouseEvent', { ...pen, type: 'mouseReleased', x: x + 5, buttons: 0 })
  }
  await expect(host).toHaveAttribute('data-pen-captures', '12')
  await expect(page.locator('.element-host [data-pen-stroke]')).toHaveCount(12)
})

test('手写细笔保留短钩和真实终点，尊重用户防抖设置', async ({ page }) => {
  await page.locator('.board-host-svg').evaluate(svg => {
    for (const [i, mode] of ['excalidraw','classic','excalidraw'].entries()) {
      localStorage.setItem('mori-brush-engine', mode)
      if (i === 2) localStorage.setItem('mori-dynamics-excalidraw', JSON.stringify({ streamline: .78 }))
      const samples = [[0,0],[5,-1],[11,-2],[15,-2],[10,1],[5,4]]
      samples.forEach(([x,y], j) => {
        const up = j === samples.length - 1
        const event = new PointerEvent(up ? 'pointerup' : j ? 'pointermove' : 'pointerdown', {
          bubbles: true, cancelable: true, pointerId: 150+i, pointerType: 'pen', isPrimary: true,
          clientX: 400 + x, clientY: 340 + y + i*25, pressure: up ? 0 : .55,
          buttons: up ? 0 : 1, button: up || !j ? 0 : -1,
        })
        Object.defineProperty(event,'timeStamp',{value: j*4})
        svg.dispatchEvent(event)
      })
    }
  })
  const lines = await strokes(page)
  expect(lines).toHaveLength(3)
  expect(lines[0].moriDynamics.streamline).toBe(.2)
  expect(lines[0].strokeWidth).toBe(1)
  expect(lines[1].strokeWidth).toBe(2)
  expect(lines[2].moriDynamics.streamline).toBe(.78)
  const scale = (lines[0].points[3][0] - lines[0].points[0][0]) / 15
  for (const line of lines) {
    const end = line.points.at(-1)
    expect((end[0] - line.points[0][0]) / scale).toBeCloseTo(5)
    expect((end[1] - line.points[0][1]) / scale).toBeCloseTo(4)
    expect(line.pressures.at(-1)).toBe(0)
    expect(line.pressures).toHaveLength(line.points.length)
    expect(Math.max(...line.points.map(([x]: number[]) => (x-line.points[0][0])/scale))).toBeGreaterThan(13)
  }
})
