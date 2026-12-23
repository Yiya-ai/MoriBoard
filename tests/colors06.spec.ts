import { test, expect, type Page } from '@playwright/test'

async function selectNode(p:Page) {
  const button=(name:string)=>p.getByRole('button',{name,exact:true}).first()
  await p.goto('/',{waitUntil:'networkidle'})
  for (const name of ['切换画布','新建画布','流程图']) await button(name).click()
  await p.getByText('发布上线',{exact:true}).first().click()
  await button('背景调色板').click()
}

test('画布取色放大预览、取消与写入',async({page:p})=>{
  await selectNode(p)
  const hex=p.getByLabel('十六进制颜色')
  const initial=await hex.inputValue()
  await p.keyboard.press('i')
  const lens=p.locator('.excalidraw-eye-dropper-backdrop')
  await expect(lens).toHaveAttribute('data-ready','true')
  await p.keyboard.press('Escape')
  await expect(lens).toHaveCount(0)
  await expect(hex).toHaveValue(initial)
  await p.getByRole('button',{name:'画布取色器'}).click()
  await expect(lens).toHaveAttribute('data-ready','true')
  const box=(await p.getByText('通过？',{exact:true}).first().boundingBox())!
  const x=box.x+box.width/2, y=box.y+box.height/2-32
  await p.mouse.move(x,y)
  await expect(lens.locator('output')).toHaveText('#fff1cc')
  await p.mouse.click(x,y)
  await expect(lens).toHaveCount(0)
  await expect(hex).toHaveValue('fff1cc')
})

test('从调色板拖放、重排和重置快捷色，保持选中图形颜色',async({page:p})=>{
  await selectNode(p)
  const hex=p.getByLabel('十六进制颜色')
  const initial=await hex.inputValue()
  const group=p.locator('.ex-colors').filter({has:hex})
  const picks=group.locator('[data-top-pick-index]')
  async function drag(source:typeof picks,i:number){
    const a=(await source.boundingBox())!, b=(await picks.nth(i).boundingBox())!
    await p.mouse.move(a.x+8,a.y+8)
    await p.mouse.down()
    await p.mouse.move(b.x+8,b.y+8,{steps:8})
    await expect(group.locator('.is-dnd-active')).toBeVisible()
    await p.mouse.up()
  }
  await drag(group.getByRole('button',{name:'紫色',exact:true}),0)
  await expect(picks.first()).toHaveAttribute('data-color','#d0bfff')
  await drag(picks.first(),2)
  await expect(picks.nth(2)).toHaveAttribute('data-color','#d0bfff')
  await group.getByRole('button',{name:'恢复默认'}).click()
  await expect(picks.first()).toHaveAttribute('data-color','transparent')
  await expect(hex).toHaveValue(initial)
})
