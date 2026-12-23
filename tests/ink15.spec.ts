import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})

test.beforeEach(async ({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  for (const name of ['切换画布','新建画布','空白画布']) await page.getByRole('button',{name,exact:true}).first().tap()
  await page.keyboard.press('7')
})

test('笔 ID 快速复用时迟到的移动、取消、抬笔和上一笔的合并点不污染新笔画',async({page})=>{
  await page.locator('.board-host-svg').first().evaluate(svg=>{
    const pen=(type:string,clientX:number,timeStamp:number)=>{
      const active=type==='pointerdown'||type==='pointermove'
      const e=new PointerEvent(type,{pointerType:'pen',pointerId:42,clientX,clientY:360,
        bubbles:true,cancelable:true,isPrimary:true,buttons:active?1:0,button:type==='pointermove'?-1:0,pressure:active ? .55 : 0})
      Object.defineProperty(e,'timeStamp',{value:timeStamp})
      return e
    }
    for (const [i,engine] of ['classic','excalidraw'].entries()) {
      localStorage.setItem('mori-brush-engine',engine)
      for(let j=0;j<12;j++){
        const t=1000*i+50*j
        svg.dispatchEvent(pen('pointerdown',220,t+1))
        svg.dispatchEvent(pen('pointermove',275,t+11))
        svg.dispatchEvent(pen('pointerdown',420,t+21))
        const move=pen('pointermove',470,t+25)
        Object.defineProperty(move,'getCoalescedEvents',{value:()=>[pen('pointermove',150,t+12),pen('pointermove',445,t+23)]})
        svg.dispatchEvent(move)
        svg.dispatchEvent(pen(['pointercancel','pointerup','pointermove'][j%3],290,t+13))
        svg.dispatchEvent(pen('pointermove',495,t+31))
        svg.dispatchEvent(pen('pointerup',520,t+41))
      }
    }
  })
  const ink=page.locator('.element-host [plait-freehand]')
  await expect(ink).toHaveCount(48)
  const boxes=await ink.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.left,r.right]}))
  for(const [i,[left,right]] of boxes.entries()){
    expect(Math.abs(left-(i%2?420:220))).toBeLessThan(8)
    expect(Math.abs(right-(i%2?520:275))).toBeLessThan(8)
  }
})

test('零压外层事件仍保留合并的末尾接触点，悬停和漏抬笔不拖出长尾',async({page})=>{
  await page.locator('.board-host-svg').first().evaluate(svg=>{
    const pen=(type:string,clientX:number,pressure:number)=>new PointerEvent(type,{
      pointerType:'pen',pointerId:21,clientX,clientY:360,bubbles:true,cancelable:true,
      buttons:pressure?1:0,button:type==='pointermove'?-1:0,pressure,isPrimary:true})
    svg.dispatchEvent(pen('pointerdown',300,.4))
    svg.dispatchEvent(pen('pointermove',320,.5))
    const hover=pen('pointermove',710,0)
    Object.defineProperty(hover,'getCoalescedEvents',{value:()=>[
      pen('pointermove',360,.55),pen('pointermove',445,.2),pen('pointermove',680,0)]})
    svg.dispatchEvent(hover)
  })
  const ink=page.locator('.element-host [plait-freehand]')
  await expect(ink).toHaveCount(1)
  const box=(await ink.boundingBox())!
  expect(Math.abs(box.x+box.width-445)).toBeLessThan(8)
})

test('漏抬笔恢复时不会重放已经绘制的最后一批折线',async({page})=>{
  await page.locator('.board-host-svg').first().evaluate(svg=>{
    const pen=(type:string,clientX:number,clientY:number,pressure:number)=>new PointerEvent(type,{
      pointerType:'pen',pointerId:19,clientX,clientY,bubbles:true,cancelable:true,isPrimary:true,
      buttons:pressure ? 1 : 0,button:type==='pointermove'?-1:0,pressure})
    svg.dispatchEvent(pen('pointerdown',210,310,.4))
    const move=pen('pointermove',275,310,.6)
    Object.defineProperty(move,'getCoalescedEvents',{value:()=>[
      pen('pointermove',243,255,.55),pen('pointermove',274,284,.5)]})
    svg.dispatchEvent(move)
    svg.dispatchEvent(pen('pointermove',316,310,0))
  })
  await expect(page.locator('.element-host [plait-freehand]')).toHaveCount(1)
  for(const name of ['切换画布','导出'])await page.getByRole('button',{name,exact:true}).first().tap()
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  const line=elements.find((e:{type:string})=>e.type==='freehand')
  const xs=line.points.map(([x]:number[])=>Math.round(x-line.points[0][0]))
  expect(xs).toEqual([0,33,64,65,65])
  expect(line.pressures).toHaveLength(xs.length)
})

test('手掌漏报抬起后复用触点 ID，两根新手指仍可平移缩放和续写',async({page})=>{
  const host=page.locator('.board-host-svg').first()
  await host.evaluate(svg=>{
    function fire(type:string,id:number,x:number){
      const down=type!=='pointerup'
      svg.dispatchEvent(new PointerEvent(type,{pointerType:id===9?'pen':'touch',pointerId:id,clientX:x,clientY:330,
        bubbles:true,cancelable:true,isPrimary:id!==2,button:0,buttons:down?1:0,pressure:down ? .5 : 0}))
    }
    fire('pointerdown',9,240)
    fire('pointerdown',1,530)
    fire('pointerup',9,290)
    fire('pointerdown',1,350)
    fire('pointerdown',2,550)
    fire('pointermove',1,300)
    fire('pointermove',2,600)
    fire('pointerup',1,300)
    fire('pointerup',2,600)
    fire('pointerdown',9,460)
    fire('pointerup',9,510)
  })
  await expect(page.getByTestId('zoom-menu-trigger')).toHaveText('150%')
  await expect(page.locator('.element-host [plait-freehand]')).toHaveCount(2)
})
