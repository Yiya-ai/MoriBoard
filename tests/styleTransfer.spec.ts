import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.describe('平板样式工具',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
  test('触控复制图形和标签样式，不替换标签文字，可一次撤销',async({page:p})=>{
    const button=(name:string)=>p.getByRole('button',{name,exact:true}).first()
    await p.goto('/',{waitUntil:'networkidle'})
    for(const name of ['切换画布','新建画布','流程图'])await button(name).tap()
    await p.getByText('发布上线',{exact:true}).first().tap()
    await button('调整图形属性').tap()
    await expect(button('粘贴样式')).toBeDisabled()
    await button('粗线').tap()
    await button('粗体').tap()
    await button('复制样式').tap()
    await expect(p.getByText('已复制图形样式')).toBeVisible()
    await button('调整图形属性').tap()
    const target=p.getByText('通过？',{exact:true}).first()
    await target.tap()
    await button('调整图形属性').tap()
    await button('粘贴样式').tap()
    await expect(button('粗线')).toHaveAttribute('aria-pressed','true')
    await expect(p.locator('strong').filter({hasText:'通过？'}).first()).toBeVisible()
    await p.keyboard.press('Control+z')
    await expect(button('粗线')).toHaveAttribute('aria-pressed','false')
    await expect(p.locator('strong').filter({hasText:'通过？'})).toHaveCount(0)
    await expect(target).toBeVisible()
  })
})

test('画笔样式经快捷键和按钮复用，目标轨迹、笔压和编号保持不变',async({page:p})=>{
  const base={type:'freehand',shape:'feltTipPen',strokeColor:'#333333',strokeWidth:4}
  const source={...base,id:'sourcePen',moriBrush:'classic',points:[[0,0],[75,0],[150,0]],pressures:[.5,.8,.2]}
  const target={...base,id:'targetPen',points:[[0,100],[80,100],[160,100]],pressures:[.2,.9,.7]}
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'画笔样式.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:[source,target]}))
  })
  const strokes=p.locator('.element-host [data-pen-stroke]')
  await expect(strokes).toHaveCount(2)
  for(const [i,key] of ['Control+Alt+c','paste'].entries()) {
    await expect(strokes.nth(i)).toBeInViewport()
    const box=(await strokes.nth(i).boundingBox())!
    await p.mouse.click(box.x+box.width/2,box.y+box.height/2)
    const paste=p.getByRole('button',{name:'粘贴样式',exact:true})
    await expect(paste).toBeVisible()
    if(key==='paste')await paste.click()
    else await p.keyboard.press(key)
  }
  await expect(p.locator('.element-host [data-mori-brush="classic"]')).toHaveCount(2)
  await p.getByRole('button',{name:'导出',exact:true}).click()
  const [download]=await Promise.all([
    p.waitForEvent('download'),p.getByRole('button',{name:'可编辑画布'}).click()
  ])
  const {elements}=JSON.parse(await readFile(await download.path(),'utf8'))
  expect(elements[1]).toMatchObject({...target,moriBrush:'classic'})
})
