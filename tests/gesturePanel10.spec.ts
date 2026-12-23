import {expect,test,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const btn=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
async function stroke(p:Page,x:number,y:number,u:number,v:number){
  await p.mouse.move(x,y);await p.mouse.down()
  await p.mouse.move(u,v,{steps:14});await p.mouse.up()
}
test('手绘跨节点线段自动升级为绑定箭头，沿用笔触面板设置',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await btn(p,name).click()
  for(const x of [420,860]){
    await btn(p,'长方形 — R').click()
    await stroke(p,x,300,x+140,400)
  }
  await p.keyboard.press('Shift+x')
  await expect(p.locator('.App-toolbar .tablet-extra')).toHaveAttribute('aria-pressed','true')
  await expect(btn(p,'选择 — V')).toHaveAttribute('aria-pressed','false')
  await btn(p,'粗线').click()
  await btn(p,'漫画草稿笔触').click()
  await stroke(p,562,350,858,350)
  await expect(p.locator('[plait-arrow-line]')).toHaveCount(1)
  await btn(p,'导出').click()
  const [dl]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await dl.path(),'utf8'))
  expect(elements[2].source.boundId).toBe(elements[0].id)
  expect(elements[2].target.boundId).toBe(elements[1].id)
  expect(elements[2].strokeWidth).toBe(4)
  expect(elements[2].moriInk).toBe('sketch')
})
test('示例可编辑，油漆桶与选后属性共享颜色、纹理、透明度设置',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".excalidraw,"]').first().setInputFiles('docs/10-纸飞机实验室.excalidraw')
  await expect(p.locator('.frame-title')).toHaveCount(3)
  const parts=p.locator('path[data-mori-region]')
  await expect(parts).toHaveCount(3)
  await p.keyboard.press('b')
  await btn(p,'填充 #a5d8ff').click()
  await btn(p,'交叉线填充').click()
  const slider=p.getByRole('slider',{name:'透明度'}).first()
  await slider.press('ArrowLeft')
  const pos=await parts.last().evaluate(node=>{
    const path=node as SVGPathElement,b=path.getBBox()
    const pt=new DOMPoint(b.x+b.width*.5,b.y+b.height*.55).matrixTransform(path.getScreenCTM()!)
    return [pt.x,pt.y]
  })
  await p.mouse.click(pos[0],pos[1])
  await expect(p.locator('[data-mori-hatch="cross-hatch"]')).toHaveAttribute('stroke','#a5d8ff')
  await expect(p.locator('[plait-data-id][opacity="0.99"]')).toHaveCount(1)
  await p.keyboard.press('Escape')
  await expect(p.locator('.gesture-layer')).toHaveCount(0)
  await p.mouse.click(pos[0],pos[1])
  await btn(p,'纯色填充').click()
  await expect(p.locator('[data-mori-hatch]')).toHaveCount(0)
  await expect(parts).toHaveCount(3)
})
