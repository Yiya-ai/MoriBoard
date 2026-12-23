import { expect, test, type CDPSession, type Page } from '@playwright/test'

test.use({ hasTouch:true, isMobile:true, viewport:{width:1024,height:768} })

async function empty(page:Page) {
  await page.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布']) {
    await page.getByRole('button',{name,exact:true}).first().tap()
  }
  await expect(page.locator('.blank')).toBeVisible()
  await page.keyboard.press('7')
  return page.context().newCDPSession(page)
}

async function pen(c:CDPSession,phase:'mousePressed'|'mouseMoved'|'mouseReleased',x:number,y:number) {
  const up=phase==='mouseReleased'
  await c.send('Input.dispatchMouseEvent',{type:phase,x,y,pointerType:'pen',button:'left',
    buttons:up?0:1,force:up?0:0.6,clickCount:1})
}

async function touch(c:CDPSession,phase:'touchStart'|'touchMove'|'touchEnd',points:number[][]) {
  await c.send('Input.dispatchTouchEvent',{type:phase,
    touchPoints:points.map(([x,y],i)=>({x,y,id:i+1,radiusX:5,radiusY:6,force:0.5}))})
}

async function drag(c:CDPSession,kind:'pen'|'touch'|'two',x:number,y:number,dx:number,dy:number) {
  for(let step=0;step<=8;step++) {
    const a=Math.round(x+dx*step/8), b=Math.round(y+dy*step/8)
    if(kind==='pen') await pen(c,step?'mouseMoved':'mousePressed',a,b)
    else await touch(c,step?'touchMove':'touchStart',kind==='two'?[[a,b],[a+170,b]]:[[a,b]])
  }
  if (kind==='pen') await pen(c,'mouseReleased',Math.round(x+dx),Math.round(y+dy))
  else await touch(c,'touchEnd',[])
}

test('笔写后单指滑过墨迹不动，双指拖动画布，接着落笔不偏移，手动关闭可恢复指绘',async({page})=>{
  const c=await empty(page)
  const ink=page.locator('.element-host [plait-freehand]')
  const mode=page.getByRole('button',{name:'仅用笔绘制',exact:true})
  await drag(c,'pen',380,300,120,40)
  const first=(await ink.boundingBox())!
  await drag(c,'touch',440,320,108,80)
  await expect(ink).toHaveCount(1)
  expect(await ink.boundingBox()).toEqual(first)
  await drag(c,'two',440,320,108,80)
  await drag(c,'pen',380,300,120,40)
  await expect(mode).toHaveAttribute('aria-pressed','true')
  await expect(ink).toHaveCount(2)
  const a=(await ink.first().boundingBox())!, b=(await ink.last().boundingBox())!
  expect(Math.abs(a.x-b.x-108)).toBeLessThan(3)
  expect(Math.abs(a.y-b.y-80)).toBeLessThan(3)
  expect(Math.abs(b.x-380)).toBeLessThan(7)
  const zoom=page.locator('.zoom-menu-trigger')
  const original=await zoom.innerText()
  await touch(c,'touchStart',[[410,320],[610,320]])
  await touch(c,'touchMove',[[370,320],[650,320]])
  await touch(c,'touchEnd',[])
  await expect(zoom).not.toHaveText(original)
  await expect(ink).toHaveCount(2)
  await mode.tap()
  await drag(c,'pen',320,460,100,30)
  await drag(c,'touch',410,530,100,30)
  await expect(mode).toHaveAttribute('aria-pressed','false')
  await expect(ink).toHaveCount(4)
})

test('触屏报告零个触点仍可自动识别笔和双指平移',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'maxTouchPoints',{value:0}))
  const c=await empty(page)
  const ink=page.locator('.element-host [plait-freehand]')
  await drag(c,'pen',315,268,155,78)
  await expect(page.getByRole('button',{name:'仅用笔绘制',exact:true})).toHaveAttribute('aria-pressed','true')
  const before=(await ink.boundingBox())!
  await drag(c,'touch',400,400,138,96)
  expect(await ink.boundingBox()).toEqual(before)
  await drag(c,'two',400,400,138,96)
  await expect(ink).toHaveCount(1)
  await expect.poll(async()=>Math.abs((await ink.boundingBox())!.x-before.x-138)).toBeLessThan(3)
})

test('书写期间接触的手掌保持隔离，抬笔后仍不带动画布',async({page})=>{
  const c=await empty(page)
  const ink=page.locator('.element-host [plait-freehand]')
  await pen(c,'mousePressed',320,320)
  await touch(c,'touchStart',[[490,500]])
  await pen(c,'mouseMoved',410,360)
  await touch(c,'touchMove',[[570,550]])
  await pen(c,'mouseReleased',460,370)
  await touch(c,'touchMove',[[680,570]])
  await touch(c,'touchEnd',[])
  await expect(ink).toHaveCount(1)
  const box=(await ink.boundingBox())!
  expect(Math.abs(box.x-320)).toBeLessThan(8)
  expect(Math.abs(box.y-320)).toBeLessThan(8)
  await drag(c,'touch',310,480,100,0)
  expect(await ink.boundingBox()).toEqual(box)
  await drag(c,'two',310,480,100,0)
  await expect.poll(async()=>Math.abs((await ink.boundingBox())!.x-box.x-100)).toBeLessThan(3)
})

async function shapes(page:Page) {
  await page.goto('/',{waitUntil:'networkidle'})
  const elements=[0,1].map(i=>({id:'tile'+i,type:'geometry',shape:'rectangle',
    points:[[i*200,0],[i*200+110,80]],fill:'#a5d8ff',strokeColor:'#1971c2',strokeWidth:1}))
  await page.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'触控选择.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements})),
  })
  const rects=page.locator('.element-host [plait-geometry]')
  await expect(rects).toHaveCount(2)
  await expect(rects.first()).toBeInViewport({ratio:0.99})
  await page.keyboard.press('v')
  return {rects,c:await page.context().newCDPSession(page)}
}

test('触控笔激活后，选择箭头仍可单指点选和移动单个对象',async({page})=>{
  const {rects,c}=await shapes(page)
  const a=(await rects.first().boundingBox())!, b=(await rects.last().boundingBox())!
  await pen(c,'mousePressed',a.x-30,a.y-30)
  await pen(c,'mouseReleased',a.x-30,a.y-30)
  await expect(page.getByRole('button',{name:'仅用笔绘制',exact:true})).toHaveAttribute('aria-pressed','true')
  const x=a.x+a.width/2, y=a.y+a.height/2
  await page.touchscreen.tap(x,y)
  await drag(c,'touch',x,y,0,80)
  await expect.poll(async()=>Math.abs((await rects.first().boundingBox())!.y-a.y-80)).toBeLessThan(5)
  expect(Math.abs((await rects.last().boundingBox())!.y-b.y)).toBeLessThan(2)
  await page.keyboard.press('Delete')
  await expect(rects).toHaveCount(1)
})

for(const input of ['pen','touch','mouse'] as const) {
  test('选择箭头快速框选两项并一并拖动 '+input,async({page})=>{
    const {rects,c}=await shapes(page)
    const a=(await rects.first().boundingBox())!, b=(await rects.last().boundingBox())!
    async function move(x:number,y:number,dx:number,dy:number) {
      if (input!=='mouse') return drag(c,input,x,y,dx,dy)
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:8})
      await page.mouse.up()
    }
    await move(a.x-30,a.y-30,b.x+b.width-a.x+60,b.y+b.height-a.y+60)
    await move(a.x+a.width/2,a.y+a.height/2,0,100)
    for(const [i,box] of [a,b].entries()) {
      await expect.poll(async()=>Math.abs((await rects.nth(i).boundingBox())!.y-box.y-100)).toBeLessThan(5)
    }
    await page.keyboard.press('Delete')
    await expect(rects).toHaveCount(0)
  })
}
