import { test, expect, type Page, type CDPSession } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).first()
const item=(p:Page,id:string)=>p.locator('.element-host [plait-data-id="'+id+'"]').first()
const ink=(id:string,x:number,locked=false)=>({
  id,type:'freehand',shape:'feltTipPen',strokeWidth:3,strokeColor:'#333333',locked,
  points:[[x,0],[x,60],[x,120]],
})
const box={id:'node',type:'geometry',shape:'rectangle',fill:'#a5d8ff',strokeWidth:1,points:[[240,0],[350,120]]}

async function open(p:Page,items:object[]){
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'演示.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:items})),
  })
  await expect(item(p,(items[0] as {id:string}).id)).toBeInViewport({ratio:.95})
}
async function point(page:Page,id:string){
  const b=(await item(page,id).boundingBox())!
  return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}
}
async function tip(c:CDPSession,phase:'mousePressed'|'mouseMoved'|'mouseReleased',x:number,y:number){
  const up=phase==='mouseReleased'
  await c.send('Input.dispatchMouseEvent',{type:phase,pointerType:'pen',button:'left',x,y,
    force:up?0:.6,buttons:up?0:1,clickCount:1})
}
async function touch(c:CDPSession,phase:'touchStart'|'touchMove'|'touchEnd',...points:number[][]){
  await c.send('Input.dispatchTouchEvent',{type:phase,touchPoints:points.map(([x,y],i)=>({id:i+1,x,y,force:.6}))})
}

test.describe('平板演示和擦除',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
  test('激光笔支持抬笔后双指拖动、双指缩放、书写中拒掌、退出恢复和手动指绘',async({page:p})=>{
    await open(p,[box])
    const c=await p.context().newCDPSession(p)
    await p.keyboard.press('7')
    await p.keyboard.press('k')
    const laser=p.locator('.mori-laser > svg')
    const path=laser.locator('path')
    const start=await point(p,'node')
    await tip(c,'mousePressed',340,420)
    await tip(c,'mouseMoved',490,450)
    await touch(c,'touchStart',[610,510])
    await touch(c,'touchMove',[732,555])
    await expect(path).toHaveAttribute('d',/^M/)
    await tip(c,'mouseReleased',535,465)
    await touch(c,'touchEnd')
    expect(await point(p,'node')).toEqual(start)
    const switcher=button(p,'仅用笔绘制')
    await expect(switcher).toHaveAttribute('aria-pressed','true')
    await touch(c,'touchStart',[410,345])
    await touch(c,'touchMove',[510,421])
    await touch(c,'touchEnd')
    expect(await point(p,'node')).toEqual(start)
    await touch(c,'touchStart',[410,345],[590,345])
    await touch(c,'touchMove',[510,421],[690,421])
    await touch(c,'touchEnd')
    await expect.poll(async()=>Math.abs((await point(p,'node')).x-start.x-100)).toBeLessThan(3)
    const zoom=p.locator('.zoom-menu-trigger')
    const initial=await zoom.innerText()
    await touch(c,'touchStart',[360,400],[610,400])
    await touch(c,'touchMove',[322,400],[702,400])
    await touch(c,'touchEnd')
    await expect(zoom).not.toHaveText(initial)
    await switcher.tap()
    await expect(laser).toBeVisible()
    await touch(c,'touchStart',[310,320])
    await touch(c,'touchMove',[410,361])
    await expect(path).toHaveAttribute('d',/^M/)
    await touch(c,'touchEnd')
    await button(p,'退出激光笔').tap()
    await expect(laser).toHaveCount(0)
    await expect(p.getByRole('toolbar',{name:'书写快捷栏'})).toBeVisible()
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(0)
  })

  test('仅笔橡皮快速划过多条线，锁定和图形不受影响，撤销一步还原',async({page:p})=>{
    await open(p,[ink('first',0),ink('second',70),ink('safe',140,true),box])
    const c=await p.context().newCDPSession(p)
    const {x,y}=await point(p,'first')
    const end=await point(p,'node')
    await p.keyboard.press('0')
    await button(p,'对象').tap()
    await expect(button(p,'对象')).toHaveAttribute('aria-pressed','true')
    await button(p,'仅笔迹').tap()
    await expect(button(p,'仅笔迹')).toHaveAttribute('aria-pressed','true')
    await tip(c,'mousePressed',x-56,y)
    await tip(c,'mouseReleased',end.x,end.y)
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(1)
    await expect(item(p,'safe')).toBeVisible()
    await expect(item(p,'node')).toBeVisible()
    await p.keyboard.press('Control+z')
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(3)
    await touch(c,'touchStart',[x,y])
    await touch(c,'touchMove',[x+115,y])
    await touch(c,'touchEnd')
    expect(await point(p,'first')).toEqual({x,y})
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(3)
    await touch(c,'touchStart',[x,y],[x+160,y])
    await touch(c,'touchMove',[x+115,y],[x+275,y])
    await touch(c,'touchEnd')
    await expect.poll(async()=>Math.abs((await point(p,'first')).x-x-115)).toBeLessThan(3)
    await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(3)
  })
})

test('对象橡皮只擦经过的图形，解除箭头绑定，锁定对象保留且可撤销',async({page:p})=>{
  const arrow={id:'connector',type:'arrow-line',shape:'straight',points:[[350,60],[500,60]],texts:[],
    source:{boundId:'node',connection:[1,.5],marker:'none'},target:{marker:'arrow'}}
  await open(p,[box,arrow,{...box,id:'locked',points:[[0,0],[100,120]],locked:true}])
  const {x,y}=await point(p,'node')
  const start=await point(p,'locked')
  await p.keyboard.press('0')
  await button(p,'对象').click()
  await p.mouse.move(start.x,start.y)
  await p.mouse.down()
  await p.mouse.move(x,y,{steps:2})
  await p.mouse.up()
  await expect(item(p,'node')).toHaveCount(0)
  await expect(item(p,'locked')).toBeVisible()
  await expect(item(p,'connector')).toBeVisible()
  await button(p,'导出').click()
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:/^可编辑画布/}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  expect(elements.find((e:{id:string})=>e.id==='connector').source.boundId).toBeUndefined()
  await p.keyboard.press('Escape')
  await p.mouse.click(832,610)
  await p.keyboard.press('Control+z')
  await expect(item(p,'node')).toBeVisible()
})

test('对象橡皮按组擦除，保留画框、未划过成员和被裁剪部分',async({page:p})=>{
  const frame={...box,id:'frame',points:[[0,0],[200,160]],moriFrame:{name:'容器',clip:true}}
  const child={...box,id:'inside',points:[[-60,20],[45,120]],moriFrameId:'frame'}
  await open(p,[frame,child,{...box,id:'peer',moriFrameId:'frame',points:[[90,20],[150,120]]},
    {...box,groupId:'g'},{...box,id:'sibling',groupId:'g',points:[[390,0],[470,100]]},{id:'g',type:'group'}])
  const a=await point(p,'node'),f=await point(p,'frame')
  await p.keyboard.press('0')
  await button(p,'对象').click()
  await p.mouse.click(f.x-132,f.y)
  await expect(item(p,'inside')).toBeVisible()
  await p.mouse.click(f.x-76,f.y)
  await expect(item(p,'inside')).toHaveCount(0)
  await p.mouse.click(a.x,a.y)
  await expect(item(p,'node')).toHaveCount(0)
  await expect(item(p,'sibling')).toHaveCount(0)
  await expect(item(p,'frame')).toBeVisible()
  await expect(item(p,'peer')).toBeVisible()
  await p.keyboard.press('Control+z')
  await expect(item(p,'node')).toBeVisible()
  await expect(item(p,'sibling')).toBeVisible()
  await expect(item(p,'inside')).toHaveCount(0)
})

test('快速橡皮保留每个折点，Alt 划回恢复，取消操作不删除',async({page:p})=>{
  await open(p,[ink('first',0),ink('second',125)])
  const a=await point(p,'first'),b=await point(p,'second')
  await p.keyboard.press('0')
  await p.mouse.move(a.x-40,a.y)
  await p.mouse.down()
  await p.mouse.move(b.x+60,b.y)
  await p.keyboard.down('Alt')
  await p.mouse.move(b.x-18,b.y)
  await p.mouse.up()
  await p.keyboard.up('Alt')
  await expect(item(p,'first')).toHaveCount(0)
  await expect(item(p,'second')).toBeVisible()
  await p.mouse.move(b.x,b.y)
  await p.mouse.down()
  await p.keyboard.press('Escape')
  await p.mouse.up()
  await expect(item(p,'second')).toBeVisible()
})
