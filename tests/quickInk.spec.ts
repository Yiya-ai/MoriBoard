import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (p: Page,name: string)=>p.getByRole('button',{name,exact:true})
const bar = (p: Page)=>p.getByRole('toolbar',{name:'书写快捷栏'})
async function write(p: Page,y: number) {
  const cdp = await p.context().newCDPSession(p)
  for (let i=0;i<=10;i++) {
    await cdp.send('Input.dispatchMouseEvent',{
      type:i===0?'mousePressed':i===10?'mouseReleased':'mouseMoved',pointerType:'pen',
      x:340+i*20,y:y+Math.sin(i/3)*18,button:'left',buttons:i===10?0:1,force:i===10?0:.6,clickCount:1,
    })
  }
  await cdp.detach()
}
async function strokes(p: Page) {
  await button(p,'切换画布').first().tap()
  await button(p,'导出').first().tap()
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  return elements.filter((item:{type:string})=>item.type==='freehand')
}

test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
test.beforeEach(async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await button(p,name).first().tap()
})

test('退出快捷栏设置后 V 立即切回选择工具',async({page:p})=>{
  await p.keyboard.press('7')
  await button(p,'自定义快捷栏').tap()
  await p.keyboard.press('Escape')
  await expect(p.getByLabel('编辑书写快捷栏')).toHaveCount(0)
  await p.keyboard.press('v')
  await expect(p.getByTestId('toolbar-selection').first()).toHaveAttribute('aria-pressed','true')
  await expect(bar(p)).toHaveCount(0)
})

test('平板快捷栏直接选笔、换色和粗细，实际笔迹使用对应参数',async({page:p})=>{
  await p.getByTestId('toolbar-freedraw').first().tap()
  const strip=bar(p)
  const popup=p.locator('.tool-popover-content')
  await expect(popup).toHaveCount(0)
  await expect(strip).toBeVisible()
  await p.getByTestId('toolbar-freedraw').first().tap()
  await expect(popup).toHaveCount(0)
  await button(p,'快捷笔型 钢笔').tap()
  await expect(popup).toBeHidden()
  await expect(button(p,'快捷笔型 钢笔')).toHaveAttribute('aria-pressed','true')
  await button(p,'快捷颜色 #1971c2').tap()
  await button(p,'快捷粗细 5 px').tap()
  await write(p,310)
  await button(p,'快捷笔型 荧光笔').tap()
  await write(p,380)
  await button(p,'快捷笔型 Excalidraw').tap()
  await expect(button(p,'快捷粗细 1 px')).toHaveAttribute('aria-pressed','true')
  await button(p,'快捷粗细 2 px').tap()
  await write(p,440)
  await button(p,'快捷笔型 钢笔').tap()
  await expect(button(p,'快捷颜色 #1971c2')).toHaveAttribute('aria-pressed','true')
  await expect(button(p,'快捷粗细 5 px')).toHaveAttribute('aria-pressed','true')
  const lines=await strokes(p)
  expect(lines).toHaveLength(3)
  expect(lines[0]).toMatchObject({moriNib:'fountain',strokeColor:'#1971c2',strokeWidth:5})
  expect(lines[1]).toMatchObject({moriNib:'highlighter',strokeColor:'#ffdb15',strokeWidth:12,opacity:.42})
  expect(lines[2].strokeWidth).toBe(2)
})

test('平板快捷栏自定义、刷新、旋转及首笔，编辑弹层与现有属性面板互斥',async({page:p})=>{
  await p.keyboard.press('7')
  await button(p,'快捷笔型 圆珠笔').tap()
  await button(p,'自定义快捷栏').tap()
  await button(p,'编辑笔型 钢笔').tap()
  await button(p,'毛笔').tap()
  await button(p,'编辑颜色 #1971c2').tap()
  await p.getByLabel('十六进制颜色').fill('6451dd')
  await button(p,'编辑粗细 1.5 px').tap()
  await p.getByLabel('快捷笔宽').press('ArrowRight')
  await button(p,'完成').tap()
  await p.reload({waitUntil:'networkidle'})
  await p.keyboard.press('7')
  await expect(button(p,'快捷笔型 毛笔')).toBeVisible()
  await expect(button(p,'快捷笔型 钢笔')).toHaveCount(0)
  for(const [width,height] of [[700,900],[768,1024],[1024,768]]) {
    await p.setViewportSize({width,height})
    const box=(await bar(p).boundingBox())!
    const left=(await p.locator('.tablet-brush .compact-shape-actions').boundingBox())!
    expect(box.x).toBeGreaterThan(left.x+left.width)
    expect(box.x+box.width).toBeLessThan(width)
  }
  await button(p,'快捷颜色 #6451dd').tap()
  await button(p,'快捷粗细 1.75 px').tap()
  await button(p,'自定义快捷栏').tap()
  await write(p,420)
  await expect(p.getByLabel('编辑书写快捷栏')).toHaveCount(0)
  await button(p,'画笔设置').tap()
  await expect(bar(p)).toBeVisible()
  await expect(p.getByRole('slider',{name:'描边宽度'})).toHaveValue('1.75')
  await button(p,'关闭画笔设置').tap()
  await p.keyboard.press('k')
  await expect(bar(p)).toBeHidden()
  await button(p,'退出激光笔').tap()
  await expect(bar(p)).toBeVisible()
  const lines=await strokes(p)
  expect(lines).toHaveLength(1)
  expect(lines[0]).toMatchObject({moriNib:'ballpoint',strokeColor:'#6451dd',strokeWidth:1.75})
})
