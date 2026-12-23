import { test,expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('绘制前可改色和线条，不会改写旧图形，透明背景可重新上色',async({page:p})=>{
  const button=(name:string)=>p.getByRole('button',{name,exact:true}).first()
  await p.goto('/',{waitUntil:'networkidle'})
  for(const label of ['切换画布','新建画布','空白画布']) await button(label).click()
  async function draw(x:number) {
    await p.mouse.move(x,290);await p.mouse.down();await p.mouse.move(x+170,420,{steps:10});await p.mouse.up()
  }
  await p.keyboard.press('2')
  await expect(p.getByLabel('绘制属性',{exact:true})).toBeVisible()
  await draw(410)
  await expect(p.getByLabel('图形属性',{exact:true}).first()).toBeVisible()
  await expect(p.locator('[plait-geometry] [data-mori-ink=ink]')).toHaveCount(1)
  await expect(button('背景 transparent')).toHaveAttribute('aria-pressed','true')
  await p.keyboard.press('3')
  await expect(p.getByLabel('绘制属性',{exact:true})).toBeVisible()
  await button('背景 #a5d8ff').click()
  await button('粗线').click()
  await button('漫画草稿笔触').click()
  await draw(755)
  await expect(button('背景 #a5d8ff')).toHaveAttribute('aria-pressed','true')
  await button('背景 transparent').click()
  await button('背景 #ffc9c9').click()
  await button('导出').click()
  const [dl]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await dl.path(),'utf8'))
  expect(elements[0]).toMatchObject({shape:'rectangle',moriInk:'ink',moriCorner:'round',fill:'#00000000',strokeWidth:2})
  expect(elements[1]).toMatchObject({shape:'diamond',moriInk:'sketch',fill:'#ffc9c9',strokeWidth:4})
})
