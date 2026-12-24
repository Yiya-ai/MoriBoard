import {expect,test,type Page} from '@playwright/test'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()

async function blank(p:Page){
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await button(p,name).click()
}

test('桌面紧凑宽度笔和橡皮不互相替换，擦除时可从任一色点恢复书写',async({page:p})=>{
  await p.setViewportSize({width:1120,height:800})
  await blank(p)
  const pen=p.getByTestId('toolbar-freedraw'),erase=p.getByTestId('toolbar-eraser')
  await pen.click()
  await button(p,'仅笔迹').click()
  await expect(erase).toHaveAttribute('aria-pressed','true')
  await expect(pen).toHaveAttribute('aria-label','画笔 — P')
  const presets=p.locator('.freehand-style-preset')
  await expect(presets).toHaveCount(3)
  await presets.first().click()
  await expect(pen).toHaveAttribute('aria-pressed','true')
  await expect(erase).toHaveAttribute('aria-pressed','false')
  await expect(button(p,'对象')).toBeVisible()
})

test.describe('触控书写工具常驻',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
  test('平板笔、橡皮、快捷设置同时可用，切回原笔能直接落笔',async({page:p})=>{
    await blank(p)
    const pen=p.getByTestId('toolbar-freedraw'),erase=p.getByTestId('toolbar-eraser')
    const strip=p.getByRole('toolbar',{name:'书写快捷栏'})
    await pen.tap()
    await button(p,'快捷笔型 钢笔').tap()
    await button(p,'快捷颜色 #1971c2').tap()
    await button(p,'快捷粗细 5 px').tap()
    await button(p,'对象').tap()
    await expect(erase).toHaveAttribute('aria-pressed','true')
    await expect(strip).toBeVisible()
    await button(p,'快捷笔型 钢笔').tap()
    await expect(pen).toHaveAttribute('aria-pressed','true')
    await expect(button(p,'关闭画笔设置')).toHaveCount(0)
    await expect(button(p,'快捷颜色 #1971c2')).toHaveAttribute('aria-pressed','true')
    await expect(button(p,'快捷粗细 5 px')).toHaveAttribute('aria-pressed','true')
    await p.mouse.move(440,310)
    await p.mouse.down()
    await p.mouse.move(540,360,{steps:8})
    await p.mouse.up()
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(1)
    await erase.tap()
    await button(p,'仅笔迹').tap()
    await p.mouse.move(440,310)
    await p.mouse.down()
    await p.mouse.move(540,360,{steps:8})
    await p.mouse.up()
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(0)
    await button(p,'快捷颜色 #e03131').tap()
    await expect(pen).toHaveAttribute('aria-pressed','true')
    await button(p,'描边调色板').tap()
    const palette=p.getByRole('dialog',{name:'描边调色板'})
    await expect(palette).toBeVisible()
    await expect(strip).toBeVisible()
    await expect.poll(async()=> (await palette.boundingBox())!.y).toBeGreaterThan((await strip.boundingBox())!.y + (await strip.boundingBox())!.height)
    await button(p,'快捷颜色 #1971c2').tap()
    await expect(palette).toBeHidden()
    await button(p,'画笔设置').tap()
    const panel=p.locator('.tablet-brush .selected-shape-actions')
    await expect(panel).toBeVisible()
    for(const [width,height] of [[1024,768],[768,1024],[700,520]]){
      await p.setViewportSize({width,height})
      await expect(strip).toBeInViewport({ratio:1})
      await expect(p.getByRole('group',{name:'橡皮擦范围'})).toBeInViewport({ratio:1})
      const bar=(await strip.boundingBox())!
      const config=(await panel.boundingBox())!
      expect(config.y).toBeGreaterThan(bar.y+bar.height)
      expect(config.y+config.height).toBeLessThan(height)
    }
    await button(p,'仅笔迹').tap()
    await expect(panel).toBeHidden()
    await expect(strip).toBeVisible()
    await expect(erase).toHaveAttribute('aria-pressed','true')
  })

  test('完整工具栏小屏始终显示独立的笔和橡皮',async({page:p})=>{
    await blank(p)
    for(const width of [768,390,320]){
      await p.setViewportSize({width,height:840})
      await expect(p.locator('.draw-toolbar')).toBeInViewport({ratio:.999})
      for(const name of ['toolbar-freedraw','toolbar-eraser'])await expect(p.getByTestId(name)).toBeInViewport({ratio:.999})
    }
  })
})
