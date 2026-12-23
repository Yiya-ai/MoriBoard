import {expect,test,type Page} from '@playwright/test'
import {recognize} from '../src/gestureMath'

type Pos=[number,number]
const rect:Pos[]=[[380,280],[540,280],[540,420],[380,420],[380,280]]
const diamond:Pos[]=[[740,280],[820,350],[740,420],[660,350],[740,280]]
const ellipse=Array.from({length:41},(_,i):Pos=>[480+80*Math.cos(i*Math.PI/20),540+50*Math.sin(i*Math.PI/20)])
const btn=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
const layer=(p:Page)=>p.locator('.gesture-layer')
async function blank(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await btn(p,name).click()
  await expect(p.locator('.blank')).toBeVisible()
}
async function select(p:Page,name:string){
  await p.locator('.tablet-extra').first().click()
  await p.getByRole('button',{name:new RegExp(name)}).first().click()
  await expect(layer(p)).toBeVisible()
}
async function draw(p:Page,points:Pos[]){
  await p.mouse.move(...points[0])
  await p.mouse.down()
  for(const point of points.slice(1))await p.mouse.move(...point,{steps:2})
  await p.mouse.up()
}
test('手绘识别处理稀疏采样、抖动、直线和误触',()=>{
  expect(recognize(rect)).toBe('rectangle')
  expect(recognize(diamond)).toBe('diamond')
  expect(recognize(ellipse.map(([x,y],i)=>[x+Math.sin(i)*2,y]))).toBe('ellipse')
  expect(recognize([[0,0],[180,100],[300,170]])).toBe('line')
  expect(recognize([[0,0],[8,5]])).toBeUndefined()
})

test('手绘生成可编辑对象，油漆桶填充、撤销，套索多选和切换工具',async({page:p})=>{
  await blank(p)
  const objects=p.locator('.element-host [plait-geometry]')
  for(const points of [rect,diamond]){
    await select(p,'手绘转形状')
    await draw(p,points)
    await expect(layer(p)).toHaveCount(0)
  }
  await expect(objects).toHaveCount(2)
  await select(p,'油漆桶')
  await btn(p,'填充 #b2f2bb').click()
  await p.mouse.click(460,350)
  const filled=p.locator('.element-host [fill="#b2f2bb"]')
  await expect(filled.first()).toBeVisible()
  // Plait restores the board selection on the next event loop turn.
  await expect(p.locator('.plait-board-container.focused')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(layer(p)).toHaveCount(0)
  await p.keyboard.press('Control+z')
  await expect(filled).toHaveCount(0)
  await select(p,'套索选择')
  await draw(p,[[340,250],[650,225],[850,245],[860,455],[520,475],[335,455],[340,250]])
  await expect(btn(p,'组合所选')).toBeVisible()
  await select(p,'油漆桶')
  await btn(p,'长方形 — R').click()
  await expect(layer(p)).toHaveCount(0)
})

test('快捷键开启手势，锁定对象不允许填色',async({page:p})=>{
  await blank(p)
  await p.keyboard.press('Shift+x')
  await expect(layer(p)).toHaveAttribute('data-tool','shape')
  await draw(p,rect)
  await btn(p,'锁定对象').click()
  await expect(btn(p,'解锁对象')).toBeVisible()
  await p.keyboard.press('b')
  await expect(layer(p)).toHaveAttribute('data-tool','bucket')
  await p.mouse.click(460,350)
  await expect(layer(p).getByRole('status')).toHaveText('此对象不可填色')
  await expect(p.locator('.element-host [fill="#ffec99"]')).toHaveCount(0)
})

test('触控手绘转形状，取消触控不插入对象',async({page:p})=>{
  await blank(p)
  const cdp=await p.context().newCDPSession(p)
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2})
  await select(p,'手绘转形状')
  const objects=p.locator('.element-host [plait-geometry]')
  for(const cancel of [true,false]){
    for(const [i,[x,y]] of diamond.entries()){
      await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]})
    }
    await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]})
    await expect(objects).toHaveCount(cancel?0:1)
  }
})
