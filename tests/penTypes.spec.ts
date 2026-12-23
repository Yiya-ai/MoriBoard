import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const names = ['圆珠笔','钢笔','毛笔','铅笔','马克笔','荧光笔']
const nibs = ['ballpoint','fountain','brush','pencil','marker','highlighter']
const button = (page: Page,name:string) => page.getByRole('button',{ name, exact:true }).first()
async function draw(page: Page,y: number, count=1) {
  await page.locator('.board-host-svg').evaluate((host,{y,count})=>{
    for (let n=0;n<count;n++) {
      for(let i=0;i<=12;i++){
        const type = i===0?'pointerdown':i===12?'pointerup':'pointermove'
        host.dispatchEvent(new PointerEvent(type,{
          bubbles:true,cancelable:true,pointerType:'pen',isPrimary:true,pointerId:501+n,
          clientX:410 + n*46 + i*3,clientY:y+13*Math.sin(i*0.45),pressure:i===12?0:0.18+0.66*Math.sin(i/12*Math.PI),
          buttons:i===12?0:1,button:type==='pointermove'?-1:0,
        }))
      }
    }
  }, {y,count})
}

test('桌面六支笔预览和设置各自记忆，圆珠笔可画虚线和点线',async({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  await page.keyboard.press('7')
  const settings=button(page,'画笔设置')
  await settings.click()
  const slider=page.getByRole('slider',{name:'描边宽度'})
  const paths=new Set<string>()
  for(const [i,name] of names.entries()) {
    await button(page,name).click()
    const group=page.locator('.brush-preview [data-mori-nib="'+nibs[i]+'"]')
    await expect(group).toBeVisible()
    paths.add(await group.locator('path').first().getAttribute('d') || '')
    if(i===0)await slider.press('ArrowRight')
  }
  expect(paths.size).toBe(6)
  await button(page,'圆珠笔').click()
  await expect(slider).toHaveValue('1.75')
  for(const [i,name] of ['虚线','点线'].entries()) {
    await button(page,name).click()
    await draw(page,470+i*40)
    await expect(page.locator('.element-host [data-mori-nib="ballpoint"] path[stroke-dasharray]')).toHaveCount(i+1)
  }
  await page.reload({waitUntil:'networkidle'})
  await page.keyboard.press('7')
  await settings.click()
  await expect(button(page,'点线')).toHaveAttribute('aria-pressed','true')
  await expect(slider).toHaveValue('1.75')
  await button(page,'恢复默认').click()
  await expect(slider).toHaveValue('1.5')
  await expect(button(page,'实线')).toHaveAttribute('aria-pressed','true')
})

test('桌面从画笔切到激光笔不会被原工具面板遮挡，退出后保留笔型',async({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  await page.keyboard.press('7')
  await button(page,'画笔设置').click()
  await button(page,'钢笔').click()
  await page.keyboard.press('k')
  await expect(page.locator('.freehand-style-list')).toBeHidden()
  await button(page,'激光笔设置').click()
  await button(page,'光点').click()
  await button(page,'退出激光笔').click()
  await expect(button(page,'画笔设置')).toBeVisible()
  await button(page,'画笔设置').click()
  await expect(button(page,'钢笔')).toHaveAttribute('aria-pressed','true')
})

test.describe('平板书写',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
  test('每支新笔连续快写八笔，换笔不串色，笔迹刷新后保持，直线标记只存起止点',async({page})=>{
    await page.goto('/',{waitUntil:'networkidle'})
    await page.keyboard.press('7')
    const settings=button(page,'画笔设置')
    for(const [i,name] of names.entries()) {
      await settings.tap()
      await button(page,name).tap()
      if(i===5)await button(page,'直线标记').tap()
      if(i===1)await button(page,'画笔预设 2').tap()
      if(i===2)await button(page,'画笔预设 1').tap()
      await draw(page,190+75*i,8)
      await expect(page.locator('.element-host [data-mori-nib="'+nibs[i]+'"]')).toHaveCount(8)
      await expect(settings).toHaveAttribute('aria-expanded','false')
    }
    const paths=page.locator('.element-host [data-mori-nib] path')
    const snapshot=()=>paths.evaluateAll(items=>items.map(el=>el.getAttribute('d')))
    const before=await snapshot()
    expect(before.every(d=>d && !/NaN|Infinity/.test(d))).toBe(true)
    await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
    await page.reload({waitUntil:'networkidle'})
    await expect(page.locator('.element-host [data-mori-nib]')).toHaveCount(48)
    expect(await snapshot()).toEqual(before)
    for(const label of ['切换画布','导出']) await button(page,label).tap()
    const [file] = await Promise.all([
      page.waitForEvent('download'),page.getByText('可编辑画布',{exact:true}).click(),
    ])
    const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
    const lines=elements.filter((item:{moriNib?:string})=>item.moriNib)
    expect(lines).toHaveLength(48)
    expect(lines[8].strokeColor).toBe('#e03131')
    expect(lines[16].strokeColor).toBe('#1e1e1e')
    for(const line of lines) {
      if(line.moriNib==='highlighter') {
        expect(line.points).toHaveLength(2)
        expect(line.opacity).toEqual(.42)
      } else if(line.moriNib!=='marker') expect(line.pressures.length).toEqual(line.points.length)
    }
  })
})
