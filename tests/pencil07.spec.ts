import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ hasTouch:true, isMobile:true, viewport:{width:1024,height:768} })

async function pencil(p:Page, phase:string, x:number, force:number, samples:number[][]=[]) {
  await p.locator('.board-host-svg').evaluate((svg,{phase,x,force,samples})=>{
    const pen=(type:string,clientX:number,pressure:number)=>new PointerEvent(type,{
      bubbles:true,cancelable:true,pointerType:'pen',pointerId:73,isPrimary:true,clientX,clientY:350,
      pressure,button:type==='pointermove'?-1:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,
    })
    const event=pen(phase,x,force)
    if(samples.length) Object.defineProperty(event,'getCoalescedEvents',{
      value:()=>samples.map(([x,f])=>pen('pointermove',x,f)),
    })
    svg.dispatchEvent(event)
  },{phase,x,force,samples})
}
test.beforeEach(async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  await p.keyboard.press('7')
})

test('笔尖即时预览、合并采样和真实压力，取消不落笔',async({page:p})=>{
  const line=p.locator('.element-host [data-pen-stroke]')
  await pencil(p,'pointerdown',400,.25)
  await expect(p.locator('.element-top-host [data-pen-stroke]')).toHaveCount(1)
  await pencil(p,'pointermove',470,.8)
  await pencil(p,'pointercancel',470,0)
  await expect(p.locator('.element-top-host [data-pen-stroke]')).toHaveCount(0)
  await expect(line).toHaveCount(0)
  await pencil(p,'pointerdown',400,.5)
  await pencil(p,'pointermove',490,.8,[[415,.25],[435,.75],[490,.8]])
  await pencil(p,'pointerup',500,0)
  await expect(line).toHaveCount(1)
  await pencil(p,'pointerdown',550,.25)
  await pencil(p,'pointerup',550,0)
  await expect(line).toHaveCount(2)
  await p.getByRole('button',{name:'切换画布',exact:true}).first().tap()
  await p.getByRole('button',{name:'导出',exact:true}).first().tap()
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  const [stroke,dot]=elements.filter((e:{type:string})=>e.type==='freehand')
  expect(stroke.points).toHaveLength(5)
  expect(stroke.pressures.map((n:number)=>Math.round(100*n))).toEqual([50,25,75,80,0])
  expect(dot.points).toHaveLength(2)
  expect(dot.points[1][0]-dot.points[0][0]).toBeCloseTo(.0001,6)
})

test('经典笔触和 Excalidraw 笔触独立保存，撤销和刷新保持渲染',async({page:p})=>{
  await pencil(p,'pointerdown',320,.25)
  await pencil(p,'pointermove',400,.75)
  await pencil(p,'pointerup',415,0)
  await p.evaluate(()=>localStorage.setItem('mori-brush-engine','classic'))
  await pencil(p,'pointerdown',450,.25)
  await pencil(p,'pointermove',540,.75)
  await pencil(p,'pointerup',545,0)
  const classic=p.locator('.element-host [data-mori-brush=classic] [data-pen-stroke]')
  const all=p.locator('.element-host [data-pen-stroke]')
  await expect(classic).toHaveCount(1)
  await expect(all).toHaveCount(2)
  const d=await classic.getAttribute('d')
  expect(d).toContain('a')
  await p.locator('.app-toolbar button').nth(1).tap()
  await expect(classic).toHaveCount(0)
  await p.locator('.app-toolbar button').nth(2).tap()
  await expect(classic).toHaveCount(1)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await expect(classic).toHaveAttribute('d',d!)
  await expect(all).toHaveCount(2)
})
