import { test, expect, type Page } from '@playwright/test'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
const editor=(p:Page)=>p.getByRole('dialog',{name:'自定义工具栏'})
const order=(p:Page)=>p.locator('.draw-toolbar>.stack [data-testid^="toolbar-"]').evaluateAll(
  elements=>elements.map(el=>el.getAttribute('data-testid')))
async function open(p:Page){
  await button(p,'切换画布').click()
  await button(p,'自定义工具栏').click()
  await expect(editor(p)).toBeVisible()
}

test('更多菜单进入定制，键盘移位、取消、重新显示与恢复默认',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  const original=await order(p)
  await p.locator('.draw-toolbar .tablet-extra').click()
  await button(p,'自定义工具栏').click()
  await button(p,'排序画笔').press('ArrowRight')
  await button(p,'隐藏更多').click()
  await button(p,'完成').click()
  const pen=p.getByTestId('toolbar-freedraw'),eraser=p.getByTestId('toolbar-eraser')
  await expect(p.locator('.draw-toolbar .tablet-extra')).toHaveCount(0)
  expect((await eraser.boundingBox())!.x).toBeLessThan((await pen.boundingBox())!.x)
  await open(p)
  await button(p,'显示更多').click()
  await button(p,'取消').click()
  await expect(p.locator('.draw-toolbar .tablet-extra')).toHaveCount(0)
  await open(p)
  await button(p,'显示更多').click()
  await button(p,'完成').click()
  await expect(p.locator('.draw-toolbar .tablet-extra')).toBeVisible()
  await open(p)
  await button(p,'恢复默认').click()
  await button(p,'完成').click()
  expect(await order(p)).toEqual(original)
})

test.describe('平板工具栏定制',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
  test('触摸长按跨行排序，取消手势不移动，隐藏与顺序刷新保留',async({page:p})=>{
    await p.goto('/',{waitUntil:'networkidle'})
    await open(p)
    const cdp=await p.context().newCDPSession(p)
    async function center(name:string){
      const b=(await button(p,'排序'+name).boundingBox())!
      return {x:b.x+b.width/2,y:b.y+b.height/2}
    }
    const start=await center('画笔'),end=await center('连续绘制')
    for(const stop of ['touchCancel','touchEnd'] as const){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]})
      await expect(p.locator('.layout-ghost')).toBeVisible()
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[end]})
      await cdp.send('Input.dispatchTouchEvent',{type:stop,touchPoints:[]})
      await expect(p.locator('.layout-ghost')).toHaveCount(0)
      expect(await center('画笔')).toEqual(stop==='touchEnd'?end:start)
    }
    await button(p,'隐藏文字').tap()
    await button(p,'显示思维导图').tap()
    await button(p,'显示图片').tap()
    await button(p,'显示图形库').tap()
    await button(p,'完成').tap()
    await p.reload({waitUntil:'networkidle'})
    await p.setViewportSize({width:768,height:1024})
    await expect(p.locator('.draw-toolbar>.stack>:first-child')).toHaveAttribute('data-testid','toolbar-freedraw')
    await expect(p.locator('.draw-toolbar [aria-keyshortcuts="T"]')).toHaveCount(0)
    await expect(p.locator('.draw-toolbar input[type="radio"]')).toHaveCount(1)
    await p.getByTestId('toolbar-freedraw').tap()
    await expect(p.getByTestId('toolbar-freedraw')).toHaveAttribute('aria-pressed','true')
    const strip=p.locator('.draw-toolbar>.stack')
    const eraser=(await p.getByTestId('toolbar-eraser').boundingBox())!
    for(let i=0;i<=10;i++)await cdp.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',touchPoints:[{x:eraser.x+eraser.width/2-i*12,y:eraser.y+eraser.height/2}]
    })
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect.poll(()=>strip.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0)
    await expect(p.getByTestId('toolbar-freedraw')).toHaveAttribute('aria-pressed','true')
    await p.getByTestId('toolbar-eraser').tap()
    await expect(p.getByTestId('toolbar-eraser')).toHaveAttribute('aria-pressed','true')
    await open(p)
    await button(p,'排序橡皮').tap()
    await button(p,'前移').tap()
    await expect(p.locator('.layout-position span')).toContainText('橡皮 · 9 /')
    await button(p,'完成').tap()
    await expect(p.locator('.draw-toolbar>.stack>:first-child')).toHaveAttribute('data-testid','toolbar-freedraw')
  })
})
