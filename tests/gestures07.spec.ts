import { expect, test, type CDPSession, type Page } from '@playwright/test'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } })

async function empty(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' })
  for (const name of ['切换画布', '新建画布', '空白画布']) {
    await page.getByRole('button', { name, exact: true }).first().tap()
  }
  return page.context().newCDPSession(page)
}

async function contacts(client: CDPSession, type: 'touchStart'|'touchMove'|'touchEnd'|'touchCancel', xs: number[]) {
  await client.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: xs.map((x,i)=>({x,y:245,id:i+1,force:0.5})),
  })
}

test('轻点双指撤销、三指重做，捏合和取消不会误触历史',async({page})=>{
  const client=await empty(page)
  const strokes=page.locator('.element-host > [plait-data-id]')
  await page.keyboard.press('7')
  await contacts(client,'touchStart',[415])
  await contacts(client,'touchMove',[495])
  await contacts(client,'touchEnd',[])
  await expect(strokes).toHaveCount(1)
  await contacts(client,'touchStart',[415,550])
  await contacts(client,'touchMove',[395,590])
  await contacts(client,'touchEnd',[])
  await expect(strokes).toHaveCount(1)
  await contacts(client,'touchStart',[415,550])
  await contacts(client,'touchCancel',[])
  await expect(strokes).toHaveCount(1)
  await contacts(client,'touchStart',[415,550])
  await contacts(client,'touchEnd',[])
  await expect(strokes).toHaveCount(0)
  await contacts(client,'touchStart',[415,550,680])
  await contacts(client,'touchEnd',[])
  await expect(strokes).toHaveCount(1)
})

test('画矩形和手绘过程中追加第二指会切换为导航，笔画预览不落盘',async({page})=>{
  const client=await empty(page)
  const scene=page.locator('.element-host > [plait-data-id]')
  for (const key of ['2','7']){
    await page.keyboard.press(key)
    await contacts(client,'touchStart',[410])
    await contacts(client,'touchMove',[500])
    await contacts(client,'touchStart',[500,630])
    await contacts(client,'touchMove',[490,680])
    await contacts(client,'touchEnd',[])
    await expect(scene).toHaveCount(0)
  }
  await contacts(client,'touchStart',[410])
  await contacts(client,'touchMove',[500])
  await contacts(client,'touchEnd',[])
  await expect(scene).toHaveCount(1)
})

test('选择工具单指双击空白处创建一个可编辑文本，远处两次轻点不创建',async({page})=>{
  await empty(page)
  const scene=page.locator('.element-host > [plait-data-id]')
  await page.touchscreen.tap(380,230)
  await page.touchscreen.tap(645,230)
  await expect(scene).toHaveCount(0)
  await page.touchscreen.tap(643,232)
  await expect(scene).toHaveCount(1)
  await expect(page.locator('[data-slate-editor][contenteditable=true]:focus')).toHaveCount(1)
})

test('笔尖接管未完成的手指笔迹，掌根跟随移动和抬起不触发额外笔画',async({page})=>{
  const client=await empty(page)
  await page.keyboard.press('7')
  const scene=page.locator('.element-host > [plait-data-id]')
  await contacts(client,'touchStart',[345])
  await contacts(client,'touchMove',[425])
  for (let step=0;step<=4;step++) {
    await client.send('Input.dispatchMouseEvent', {
      type:step===0?'mousePressed':step===4?'mouseReleased':'mouseMoved',
      x:490+step*35,y:385+step*12,button:'left',buttons:step===4?0:1,clickCount:1,
      pointerType:'pen',force:step===4?0:0.2+0.16*step,
    })
    await contacts(client,'touchMove',[440+step*15])
  }
  await contacts(client,'touchEnd',[])
  await expect(scene).toHaveCount(1)
  await expect(page.locator('[data-pen-stroke]')).toHaveCount(1)
  expect((await scene.first().boundingBox())!.y).toBeGreaterThan(350)
})
