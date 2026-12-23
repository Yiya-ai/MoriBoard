import { test,expect,type Page,type CDPSession } from '@playwright/test'

test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
async function setup(p:Page,key:string){
  await p.addInitScript(()=>localStorage.setItem('mori-pen-only','1'))
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await p.getByRole('button',{name,exact:true}).first().tap()
  await expect(p.locator('.blank')).toBeVisible()
  await p.keyboard.press('7')
  const c=await p.context().newCDPSession(p)
  await draw(c)
  await p.keyboard.press(key)
  return c
}
async function draw(c:CDPSession) {
  for(const [i,type] of (['mousePressed','mouseMoved','mouseReleased'] as const).entries()){
    await c.send('Input.dispatchMouseEvent',{type,pointerType:'pen',button:'left',buttons:i===2?0:1,
      x:440+20*i,y:340,clickCount:1,force:i===2?0:.45})
  }
}
const stroke=(p:Page)=>p.locator('.element-host [plait-freehand]')
const zoom=(p:Page)=>p.getByTestId('zoom-menu-trigger')
const touch=(c:CDPSession,type:'touchStart'|'touchMove'|'touchEnd',xs:number[],y=340)=>
  c.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,i)=>({x,y,id:i+1,radiusX:26,radiusY:27,force:.45}))})

for(const [tool,key] of [['手掌','h'],['仅笔绘制','7']]) {
  test(tool+'大触点同时捏合与拖动，反向捏合恢复原比例，续写位置正确',async({page:p})=>{
    const c=await setup(p,key)
    await expect(zoom(p)).toHaveText('100%')
    const before=(await stroke(p).first().boundingBox())!
    await touch(c,'touchStart',[360,560])
    for(let i=1;i<=12;i++)await touch(c,'touchMove',[360,560+i*4],340+i*4)
    await touch(c,'touchEnd',[])
    await expect(zoom(p)).toHaveText('124%')
    const after=(await stroke(p).first().boundingBox())!
    expect(Math.abs(after.x+after.width/2-484)).toBeLessThan(4)
    expect(Math.abs(after.y+after.height/2-388)).toBeLessThan(4)
    await touch(c,'touchStart',[360,608],388)
    await touch(c,'touchMove',[360,560])
    await touch(c,'touchEnd',[])
    await expect(zoom(p)).toHaveText('100%')
    await p.keyboard.press('7')
    await draw(c)
    await expect(stroke(p)).toHaveCount(2)
    expect(Math.abs((await stroke(p).last().boundingBox())!.x-before.x)).toBeLessThan(3)
    expect(Math.abs((await stroke(p).first().boundingBox())!.y-before.y)).toBeLessThan(3)
  })
}

test('捏合抬起一指后剩余手指静止画布，触点滞留期间笔可连续书写',async({page:p})=>{
  const c=await setup(p,'7')
  const target=p.locator('.board-host-svg').first()
  const finger=async(type:string,id:number,x:number)=>target.dispatchEvent(type,{
    pointerType:'touch',pointerId:id,clientX:x,clientY:350,button:0,buttons:1,isPrimary:id===21,bubbles:true,cancelable:true})
  await finger('pointerdown',21,300)
  await finger('pointerdown',22,500)
  await finger('pointermove',22,600)
  await finger('pointerup',22,600)
  await expect(zoom(p)).toHaveText('150%')
  const anchor=await stroke(p).first().boundingBox()
  await finger('pointermove',21,450)
  for(let i=0;i<6;i++)await draw(c)
  await finger('pointerup',21,470)
  await expect(stroke(p)).toHaveCount(7)
  expect(await stroke(p).first().boundingBox()).toEqual(anchor)
})

test('未捕获笔指针时一次零压采样不截断笔画，漏抬笔后下一笔不连线',async({page:p})=>{
  await setup(p,'7')
  const target=p.locator('.board-host-svg').first()
  await target.evaluate(svg=>{
    const fire=(type:string,x:number,pressure:number)=>{
      svg.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:91,
        isPrimary:true,clientX:x,clientY:440,button:type==='pointermove'?-1:0,buttons:pressure?1:0,pressure}))
    }
    fire('pointerdown',360,.4)
    fire('pointermove',390,.5)
    fire('pointermove',408,0)
    fire('pointermove',462,.6)
    fire('pointermove',502,.5)
    fire('pointerup',530,0)
    fire('pointerdown',570,.4)
    fire('pointermove',610,.5)
    fire('pointermove',710,0)
  })
  await expect(stroke(p)).toHaveCount(3)
  expect((await stroke(p).nth(1).boundingBox())!.width).toBeGreaterThan(155)
  expect((await stroke(p).nth(2).boundingBox())!.width).toBeLessThan(55)
})

test('触摸事件缺少对应指针时仍能以两指中心缩放，不触发浏览器缩放',async({page:p})=>{
  await setup(p,'7')
  const handled=await p.locator('.board-host-svg').first().evaluate(svg=>{
    const touch=(type:string,xs:number[])=>{
      const touches=xs.map((clientX,identifier)=>new Touch({target:svg,identifier,clientX,clientY:340}))
      return !svg.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches,targetTouches:touches,changedTouches:touches}))
    }
    const start=touch('touchstart',[360,560])
    const change=touch('touchmove',[310,610])
    touch('touchend',[])
    return start&&change
  })
  expect(handled).toBe(true)
  await expect(zoom(p)).toHaveText('150%')
  await expect(stroke(p)).toHaveCount(1)
})
