import { test,expect } from '@playwright/test'

test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
test.beforeEach(async({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布']) {
    await page.getByRole('button',{name,exact:true}).first().tap()
  }
})

test('平板横竖屏单排工具栏保留导图、流程图和知识库入口',async({page:p})=>{
  const bar=p.locator('.draw-toolbar')
  for(const [width,height] of [[1024,768],[768,1024],[700,900]]) {
    await p.setViewportSize({width,height})
    const box=await bar.boundingBox()
    expect(box!.y).toBe(16)
    expect(box!.height).toBeLessThanOrEqual(46)
    expect(box!.x+box!.width).toBeLessThan((await p.locator('.mori-ui .right').boundingBox())!.x)
  }
  await bar.locator('.tablet-extra').tap()
  await p.getByText('图形与流程图',{exact:true}).tap()
  await expect(p.getByRole('button',{name:'平行四边形'})).toBeVisible()
  await p.touchscreen.tap(370,620)
  await bar.locator('.tablet-extra').tap()
  await p.getByText('思维导图',{exact:true}).tap()
  await p.touchscreen.tap(350,570)
  await expect(p.locator('[plait-mind]').first()).toBeVisible()
  await p.getByRole('button',{name:'知识库',exact:true}).tap()
  await expect(p.locator('.pane.library')).toBeVisible()
})

test('画笔设置切换经典、等宽及笔模式，手动选择优先',async({page:p})=>{
  const button=(name:string)=>p.getByRole('button',{name,exact:true})
  await p.keyboard.press('2')
  await p.touchscreen.tap(500,300)
  await p.keyboard.press('7')
  await button('画笔设置').tap()
  await button('Drawnix 经典').tap()
  await button('画笔预设 2').tap()
  await expect(p.getByRole('slider',{name:'描边宽度'})).toHaveValue('6')
  await button('画笔预设 1').tap()
  await expect(p.getByRole('slider',{name:'描边宽度'})).toHaveValue('2')
  const c=await p.context().newCDPSession(p)
  async function draw(y:number) {
    for(let i=0;i<=15;i++)await c.send('Input.dispatchMouseEvent',{
      type:i===0?'mousePressed':i===15?'mouseReleased':'mouseMoved',pointerType:'pen',
      x:410+i*15,y:y+Math.sin(i/3)*33,button:'left',buttons:i===15?0:1,force:i===15?0:0.2+i/24,clickCount:1
    })
  }
  await draw(240)
  await expect(button('仅用笔绘制')).toHaveAttribute('aria-pressed','true')
  await expect(p.locator('.element-host [data-mori-brush=classic]')).toHaveCount(1)
  await button('仅用笔绘制').tap()
  await button('画笔设置').tap()
  await button('Excalidraw').tap()
  await button('压感').tap()
  await expect(button('压感')).toHaveAttribute('aria-pressed','false')
  await draw(450)
  await expect(button('仅用笔绘制')).toHaveAttribute('aria-pressed','false')
  await expect(p.locator('.element-host [data-mori-pressure=constant]')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await p.keyboard.press('7')
  await expect(button('压感')).toHaveAttribute('aria-pressed','false')
  await expect(p.locator('.element-host [data-mori-brush=classic]')).toHaveCount(1)
})
