import {expect, test, type CDPSession, type Page} from '@playwright/test'

test.use({hasTouch:true, isMobile:true, viewport:{width:1024,height:768}})
type XY = [number,number]
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
const shapes=(p:Page)=>p.locator('.element-host [plait-geometry]')
const layer=(p:Page)=>p.locator('.gesture-layer')
const box:XY[]=[[350,260],[430,260],[510,260],[510,320],[510,380],[430,380],[350,380],[350,320],[350,260]]

async function blank(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await button(p,name).tap()
  await expect(p.locator('.blank')).toBeVisible()
  return p.context().newCDPSession(p)
}
async function touch(c:CDPSession,type:'touchStart'|'touchMove'|'touchEnd'|'touchCancel',points:XY[]) {
  await c.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1,radiusX:6,radiusY:5}))})
}
async function pen(c:CDPSession,type:'mousePressed'|'mouseMoved'|'mouseReleased',[x,y]:XY) {
  const up=type==='mouseReleased'
  await c.send('Input.dispatchMouseEvent',{type,x,y,button:'left',pointerType:'pen',clickCount:1,
    buttons:up?0:1,force:up?0:.65})
}
async function draw(c:CDPSession,points:XY[]) {
  for(const [i,p] of points.entries())await pen(c,i?'mouseMoved':'mousePressed',p)
  await pen(c,'mouseReleased',points[points.length-1])
}
async function drag(c:CDPSession,points:XY[]) {
  for(const [i,p] of points.entries())await touch(c,i?'touchMove':'touchStart',[p])
  await touch(c,'touchEnd',[])
}
async function pan(c:CDPSession,dx:number,dy:number) {
  await touch(c,'touchStart',[[320,400],[510,400]])
  await touch(c,'touchMove',[[320+dx,400+dy],[510+dx,400+dy]])
  await touch(c,'touchEnd',[])
}
async function pinch(c:CDPSession) {
  await touch(c,'touchStart',[[410,340],[600,340]])
  await touch(c,'touchMove',[[340,340],[670,340]])
  await touch(c,'touchEnd',[])
}
async function open(p:Page,tool:'shape'|'lasso'|'bucket'|'frame') {
  if(tool==='frame'||tool==='bucket') {
    await p.locator('.draw-toolbar .tablet-extra').first().tap()
    await button(p,tool==='bucket'?'油漆桶填充':'容器画框').tap()
  }else{
    await p.getByTestId(tool==='lasso'?'toolbar-selection':'toolbar-freedraw').first().tap()
    await p.locator('.tool-popover-content button').last().tap()
  }
  if(tool==='frame')await expect(p.locator('.frame-create')).toBeVisible()
  else await expect(layer(p)).toHaveAttribute('data-tool',tool)
}

test('手绘转形状首次识别笔，触点先后接触均不中断笔，仅双指移动视口',async({page:p})=>{
  const c=await blank(p)
  await open(p,'shape')
  await touch(c,'touchStart',[[660,470]])
  await draw(c,box)
  await touch(c,'touchMove',[[715,490]])
  await touch(c,'touchEnd',[])
  await expect(shapes(p)).toHaveCount(1)
  await expect(button(p,'仅用笔绘制')).toHaveAttribute('aria-pressed','true')
  const first=(await shapes(p).boundingBox())!
  expect(Math.abs(first.x-350)).toBeLessThan(7)
  await drag(c,[[610,440],[645,464],[690,500]])
  await expect(shapes(p)).toHaveCount(1)
  expect(await shapes(p).boundingBox()).toEqual(first)
  await pan(c,80,60)
  await expect.poll(async()=>Math.abs((await shapes(p).boundingBox())!.x-first.x-80)).toBeLessThan(3)
  const next=box.map(([x,y]):XY=>[x+260,y+80])
  await pen(c,'mousePressed',next[0])
  await touch(c,'touchStart',[[450,540]])
  for(const pt of next.slice(1))await pen(c,'mouseMoved',pt)
  await pen(c,'mouseReleased',next[0])
  await touch(c,'touchMove',[[540,530]])
  await touch(c,'touchEnd',[])
  await expect(shapes(p)).toHaveCount(2)
  expect(Math.abs((await shapes(p).last().boundingBox())!.x-610)).toBeLessThan(7)
})

for(const tool of ['shape','lasso','bucket','frame'] as const){
  test(tool+' 单指起手后双指接管，缩放不中途落笔，取消后仍可继续使用',async({page:p})=>{
    const c=await blank(p)
    await open(p,tool)
    const zoom=p.locator('.zoom-menu-trigger')
    const start=await zoom.innerText()
    await touch(c,'touchStart',[[350,260]])
    await touch(c,'touchMove',[[410,340]])
    await pinch(c)
    await expect(zoom).not.toHaveText(start)
    await expect(shapes(p)).toHaveCount(0)
    await expect(p.locator('.frame-title')).toHaveCount(0)
    await touch(c,'touchStart',[[380,300]])
    await touch(c,'touchMove',[[510,430]])
    await touch(c,'touchCancel',[])
    await expect(shapes(p)).toHaveCount(0)
    if(tool==='frame'){
      await expect(p.locator('.frame-create')).toBeVisible()
      await draw(c,[[350,260],[460,300],[550,450]])
      await expect(p.locator('.frame-title')).toHaveCount(1)
    }else{
      await expect(layer(p)).toHaveAttribute('data-tool',tool)
      if(tool==='shape'){
        await draw(c,box)
        await expect(shapes(p)).toHaveCount(1)
      }
    }
  })
}

test('仅笔模式下油漆桶手指不误填，笔点击上色，手指仍能套索圈选',async({page:p})=>{
  const c=await blank(p)
  await p.keyboard.press('2')
  await draw(c,[[350,260],[410,300],[510,380]])
  await expect(shapes(p)).toHaveCount(1)
  await open(p,'bucket')
  await p.touchscreen.tap(420,325)
  const painted=p.locator('.element-host [fill="#ffec99"]')
  await expect(painted).toHaveCount(0)
  await drag(c,[[420,325],[465,355],[500,380]])
  expect(Math.abs((await shapes(p).boundingBox())!.x-350)).toBeLessThan(6)
  await expect(painted).toHaveCount(0)
  await pan(c,80,55)
  await expect.poll(async()=>Math.abs((await shapes(p).boundingBox())!.x-430)).toBeLessThan(6)
  await draw(c,[[500,375]])
  await expect(painted.first()).toBeVisible()
  await button(p,'完成').tap()
  await open(p,'lasso')
  await drag(c,[[370,240],[660,250],[680,500],[375,510],[370,240]])
  await expect(layer(p)).toHaveAttribute('data-tool','lasso')
  await expect(p.getByTestId('toolbar-selection').first()).toHaveAttribute('aria-label','套索选择')
  await expect(p.locator('.plait-board-container.focused')).toBeVisible()
  await p.getByRole('toolbar',{name:'快捷属性'}).getByRole('button',{name:'删除所选'}).tap()
  await expect(shapes(p)).toHaveCount(0)
})

test('套索持续圈选，直接拖动所选对象，点空白取消选择，再圈选后切换普通选择',async({page:p})=>{
  const c=await blank(p)
  await p.keyboard.press('2')
  await draw(c,[[350,260],[410,300],[510,380]])
  await open(p,'lasso')
  const selection=p.getByTestId('toolbar-selection').first()
  const remove=p.getByRole('toolbar',{name:'快捷属性'}).getByRole('button',{name:'删除所选'})
  await draw(c,[[270,200],[600,200],[600,440],[270,440],[270,200]])
  await expect(remove).toBeVisible()
  await expect(selection).toHaveAttribute('aria-label','套索选择')
  const origin=(await shapes(p).boundingBox())!
  await drag(c,[[410,320],[435,340],[460,360],[485,380],[510,400]])
  await expect.poll(async()=>Math.abs((await shapes(p).boundingBox())!.x-origin.x-100)).toBeLessThan(5)
  await expect(selection).toHaveAttribute('aria-label','套索选择')
  await p.touchscreen.tap(735,560)
  await expect(remove).toHaveCount(0)
  await p.touchscreen.tap(450,400)
  await expect(remove).toBeVisible()
  await p.touchscreen.tap(735,560)
  await expect(remove).toHaveCount(0)
  await drag(c,[[360,275],[680,275],[680,530],[360,530],[360,275]])
  await expect(remove).toBeVisible()
  const handles=p.locator('[data-mori-handle=resize]')
  await expect(handles).toHaveCount(4)
  const [x,y]=await handles.evaluateAll(nodes=>nodes.map(node=>{
    const b=node.getBoundingClientRect()
    return [b.x+b.width/2,b.y+b.height/2]
  }).sort((a,b)=>b[0]+b[1]-a[0]-a[1])[0])
  await draw(c,[[x,y],[x+20,y+14],[x+45,y+30]])
  await expect.poll(async()=>(await shapes(p).boundingBox())!.width).toBeGreaterThan(origin.width+15)
  await expect(selection).toHaveAttribute('aria-label','套索选择')
  await selection.tap()
  await p.locator('.tool-popover-content button').first().tap()
  await expect(layer(p)).toHaveCount(0)
  await expect(selection).toHaveAttribute('aria-label','选择 — V')
})

test('仅笔模式画框可双指平移，不创建误触画框，抬笔后可用笔框住对象',async({page:p})=>{
  const c=await blank(p)
  await p.keyboard.press('2')
  await draw(c,[[350,260],[410,300],[510,380]])
  await open(p,'frame')
  await button(p,'仅用笔绘制').tap()
  await expect(p.locator('.frame-create')).toBeVisible()
  await button(p,'仅用笔绘制').tap()
  await drag(c,[[320,310],[390,370],[435,390]])
  await expect(p.locator('.frame-title')).toHaveCount(0)
  expect(Math.abs((await shapes(p).boundingBox())!.x-350)).toBeLessThan(6)
  await pan(c,115,80)
  await expect(p.locator('.frame-title')).toHaveCount(0)
  await expect.poll(async()=>Math.abs((await shapes(p).boundingBox())!.x-465)).toBeLessThan(6)
  await draw(c,[[410,285],[560,420],[705,515]])
  await expect(p.locator('.frame-title')).toHaveCount(1)
  await expect(p.locator('.element-host [data-frame-clip]')).toHaveCount(1)
})

test('橡皮擦仅笔模式双指平移，不误擦笔迹，笔擦除可撤销',async({page:p})=>{
  const c=await blank(p)
  const ink=p.locator('.element-host [plait-freehand]')
  await p.keyboard.press('7')
  await draw(c,[[340,340],[430,340],[510,340]])
  await expect(ink).toHaveCount(1)
  const before=(await ink.boundingBox())!
  await p.keyboard.press('e')
  await drag(c,[[380,340],[435,364],[480,385]])
  await expect(ink).toHaveCount(1)
  expect(await ink.boundingBox()).toEqual(before)
  await pan(c,100,45)
  await expect(ink).toHaveCount(1)
  await expect.poll(async()=>Math.abs((await ink.boundingBox())!.x-before.x-100)).toBeLessThan(4)
  await draw(c,[[480,385],[510,385],[535,385]])
  await expect(ink).toHaveCount(0)
  await button(p,'撤销').tap()
  await expect(ink).toHaveCount(1)
})

test('关闭仅笔绘制时手指可画图，已画出的手势被两指接管后不产生图形',async({page:p})=>{
  const c=await blank(p)
  await open(p,'shape')
  const mode=button(p,'仅用笔绘制')
  await mode.tap()
  await expect(layer(p)).toHaveAttribute('data-tool','shape')
  await mode.tap()
  await expect(layer(p)).toHaveAttribute('data-tool','shape')
  await drag(c,box)
  await expect(shapes(p)).toHaveCount(1)
  const origin=(await shapes(p).boundingBox())!
  await touch(c,'touchStart',[[300,500]])
  await touch(c,'touchMove',[[410,500]])
  await touch(c,'touchStart',[[410,500],[610,500]])
  await touch(c,'touchMove',[[470,540],[670,540]])
  await touch(c,'touchEnd',[])
  await expect(shapes(p)).toHaveCount(1)
  await expect.poll(async()=>Math.abs((await shapes(p).boundingBox())!.x-origin.x-60)).toBeLessThan(4)
  await expect(layer(p).locator('polyline')).not.toHaveAttribute('points',/.+/)
  await expect(button(p,'仅用笔绘制')).toHaveAttribute('aria-pressed','false')
})

test('手绘转形状保留浏览器合并的快速笔迹拐点',async({page:p})=>{
  const c=await blank(p)
  await open(p,'shape')
  await layer(p).evaluate((el,points)=>{
    el.addEventListener('pointermove',e=>{
      Object.defineProperty(e,'getCoalescedEvents',{value:()=>points.map(([clientX,clientY])=>
        new PointerEvent('pointermove',{pointerType:'pen',clientX,clientY}))})
    },{capture:true,once:true})
  }, box)
  await draw(c,[[350,260],[351,260]])
  await expect(shapes(p)).toHaveCount(1)
  const bounds=(await shapes(p).boundingBox())!
  expect(bounds.width).toBeGreaterThan(150)
  expect(bounds.height).toBeGreaterThan(110)
})
