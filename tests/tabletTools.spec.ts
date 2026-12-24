import { expect, test, type Page } from '@playwright/test'

const bar = (p: Page) => p.locator('.draw-toolbar')
const popup = (p: Page) => p.locator('.tool-popover-content')
const trigger = (p: Page, group: 'selection' | 'freedraw') => bar(p).getByTestId('toolbar-' + group).first()

async function pen(p: Page, points: number[][]) {
  const cdp = await p.context().newCDPSession(p)
  for (const [i, [x, y]] of points.entries()) {
    const up = i === points.length - 1
    await cdp.send('Input.dispatchMouseEvent', {
      type: up ? 'mouseReleased' : i ? 'mouseMoved' : 'mousePressed',
      pointerType: 'pen', x, y, button: 'left', buttons: up ? 0 : 1, force: up ? 0 : .6, clickCount: 1,
    })
  }
  await cdp.detach()
}

test.describe('平板二级工具栏', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } })
  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' })
    for (const name of ['切换画布', '新建画布', '空白画布']) {
      await page.getByRole('button', { name, exact: true }).first().tap()
    }
    await expect(page.locator('.blank')).toBeVisible()
  })

  test('选择与套索同步，画笔直接书写且不吞首笔', async ({ page: p }) => {
    const select = trigger(p, 'selection')
    const draw = trigger(p, 'freedraw')
    const choices = popup(p).locator('button')
    await select.tap()
    await expect(choices).toHaveCount(2)
    const icon = await select.locator('svg').first().innerHTML()
    await choices.last().tap()
    await expect(choices.last()).toHaveAttribute('aria-pressed', 'true')
    await expect(select).toHaveAttribute('aria-pressed', 'true')
    await expect(bar(p).locator('.tablet-extra')).not.toHaveAttribute('aria-pressed', 'true')
    await expect(p.locator('.gesture-layer[data-tool=lasso]')).toBeVisible()
    expect(await select.locator('svg').first().innerHTML()).not.toBe(icon)
    await select.tap()
    await expect(popup(p)).toHaveCount(0)
    await select.tap()
    await choices.first().tap()
    await expect(p.locator('.gesture-layer')).toHaveCount(0)
    await draw.tap()
    await expect(choices).toHaveCount(0)
    await expect(p.getByRole('toolbar',{name:'书写快捷栏'})).toBeVisible()
    await expect(draw).toHaveAttribute('aria-pressed', 'true')
    await pen(p, [[340, 340], [385, 302], [405, 325], [480, 370]])
    await expect(popup(p)).toHaveCount(0)
    await expect(p.locator('.element-host [data-pen-stroke]')).toHaveCount(1)
    await select.tap()
    await expect(popup(p)).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(popup(p)).toHaveCount(0)
    await select.tap()
    await p.touchscreen.tap(810, 560)
    await expect(popup(p)).toHaveCount(0)
  })

  test('工具栏有焦点时，快捷键切换实际工具并更新主按钮', async ({ page: p }) => {
    await trigger(p,'selection').tap()
    await p.keyboard.press('Shift+x')
    await expect(p.locator('.gesture-layer[data-tool=shape]')).toBeVisible()
    await expect(popup(p)).toHaveCount(0)
    await expect(trigger(p,'freedraw')).toHaveAttribute('aria-pressed','false')
    await expect(bar(p).locator('.tablet-extra')).toHaveAttribute('aria-pressed','true')
    await p.keyboard.press('p')
    await expect(p.locator('.gesture-layer')).toHaveCount(0)
    await expect(p.locator('.tablet-brush')).toBeVisible()
    await p.keyboard.press('v')
    await expect(trigger(p,'selection')).toHaveAttribute('aria-pressed','true')
  })

  test('笔绘矩形可编辑，套索圈选两项后可一起删除', async ({ page: p }) => {
    const shapes = p.locator('.element-host [plait-geometry]')
    await bar(p).locator('.tablet-extra').tap()
    await p.getByRole('button',{name:'手绘转形状',exact:true}).first().tap()
    await expect(p.locator('.gesture-layer[data-tool=shape]')).toBeVisible()
    await expect(bar(p).locator('.tablet-extra')).toHaveAttribute('aria-pressed','true')
    await expect(trigger(p,'freedraw')).toHaveAttribute('aria-label','画笔 — P')
    for (const [i, x] of [310, 550].entries()) {
      await pen(p, [[x, 280], [x+75, 280], [x+150, 280], [x+150, 340], [x+150, 400],
        [x+75, 400], [x, 400], [x, 340], [x, 280]])
      await expect(shapes).toHaveCount(i+1)
      await expect(popup(p)).toHaveCount(0)
    }
    await trigger(p, 'selection').tap()
    await popup(p).locator('button').last().tap()
    await expect(p.locator('.gesture-layer[data-tool=lasso]')).toBeVisible()
    await pen(p, [[245, 225], [490, 200], [770, 230], [810, 430], [540, 490], [230, 480], [245, 225]])
    await p.getByRole('toolbar', { name: '快捷属性' }).getByRole('button', { name: '删除所选' }).tap()
    await expect(shapes).toHaveCount(0)
  })

  test('竖屏精简模式能记住工具，手指首次圈选正常，旋转后跟随主按钮', async ({ page: p }) => {
    await bar(p).locator('.tablet-extra').tap()
    await p.getByRole('button',{name:'精简工具栏'}).tap()
    await expect(bar(p)).toHaveClass(/simple-toolbar/)
    const select = trigger(p,'selection')
    const draw = trigger(p,'freedraw')
    const options = popup(p).locator('button')
    await select.tap()
    await options.last().tap()
    await bar(p).locator('.tablet-extra').tap()
    await p.getByRole('button',{name:'手绘转形状',exact:true}).first().tap()
    await expect(p.locator('.gesture-layer[data-tool=shape]')).toBeVisible()
    await draw.tap()
    await expect(p.locator('.gesture-layer')).toHaveCount(0)
    await expect(options).toHaveCount(0)
    await select.tap()
    await expect(select).toHaveAttribute('aria-label','套索选择')
    await expect(options.last()).toHaveAttribute('aria-pressed','true')
    for (const [width,height] of [[768,1024],[700,900],[1024,768]]) {
      await p.setViewportSize({width,height})
      await expect.poll(async () => {
        const [a,b] = await Promise.all([select.boundingBox(),popup(p).boundingBox()])
        return a && b && Math.abs((a.x+a.width/2)-(b.x+b.width/2)) <= 1 &&
          Math.abs(b.y-a.y-a.height-16) <= 1 && b.width === 92
      }).toBe(true)
    }
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:280,y:230}]})
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:420,y:310}]})
    await expect(popup(p)).toHaveCount(0)
    await expect(p.locator('.gesture-layer polyline')).toHaveAttribute('points',/280,230/)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await cdp.detach()
    await draw.tap()
    await expect(draw).toHaveAttribute('aria-label','画笔 — P')
    await expect(draw).toHaveAttribute('aria-pressed','true')
    await expect(options).toHaveCount(0)
    await expect(p.getByRole('button',{name:'画笔设置',exact:true})).toBeVisible()
    await p.getByRole('button',{name:'画笔设置',exact:true}).tap()
    await expect(popup(p)).toHaveCount(0)
    await expect(p.getByRole('button',{name:'Drawnix 经典'})).toBeVisible()
  })
})

test('桌面保留原有选择工具与画笔设置', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await bar(page).getByRole('button', { name: '选择 — V' }).click()
  await expect(popup(page)).toHaveCount(0)
  await bar(page).getByRole('button', { name: '画笔 — P' }).click()
  await expect(page.getByRole('button', { name: '画笔设置', exact: true }).first()).toBeVisible()
  await expect(popup(page)).toHaveCount(0)
})
