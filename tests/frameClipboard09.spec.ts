import { expect, test, type Page } from '@playwright/test'
import { copyFrame } from './frameExport10.fixture'

const button = (p:Page, name:string) => p.getByRole('button',{name,exact:true}).first()
test.afterEach(async({page})=>{
  const errors=(await page.consoleMessages()).filter(m=>m.type()==='error'&&m.text().includes('Unable to find the path'))
  expect(errors.map(m=>m.text())).toEqual([])
})
async function setup(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布']) await button(p,name).click()
  await expect(p.locator('.blank')).toBeVisible()
  await p.keyboard.press('2')
  await p.mouse.move(400,300)
  await p.mouse.down()
  await p.mouse.move(510,380,{steps:8})
  await p.mouse.up()
  await p.locator('.tablet-extra').click()
  await button(p,'选区创建画框').click()
  await expect(p.locator('.frame-title')).toHaveCount(1)
  await expect(p.getByLabel('画框名称')).toHaveValue('画框 1')
}

async function verify(p:Page, count:number) {
  await expect(p.locator('.frame-title')).toHaveCount(count)
  const members=p.locator('.element-host [data-frame-clip]')
  await expect(members).toHaveCount(count)
  const owners=await members.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-frame-clip')))
  expect(new Set(owners).size).toBe(count)
  for(const id of owners) await expect(p.locator('.element-host [plait-data-id="'+id+'"]')).toHaveCount(1)
}

test('复制副本保留框内成员，撤销重做使用独立归属',async({page:p})=>{
  await setup(p)
  await button(p,'复制副本').click()
  await verify(p,2)
  await p.keyboard.press('Control+z')
  await verify(p,1)
  await p.keyboard.press('Control+Shift+z')
  await verify(p,2)
})

test('复制粘贴画框同步重建成员归属',async({page:p,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  await setup(p)
  await copyFrame(p)
  await p.mouse.click(850,470)
  await p.keyboard.press('Control+v')
  await verify(p,2)
})

test('重复插入同一收藏的画框使用独立归属并持久化',async({page:p})=>{
  await setup(p)
  const assets=button(p,'素材与演示')
  await assets.click()
  await p.getByLabel('素材名称').fill('带框图形')
  await p.getByText('收藏选区',{exact:true}).click()
  const use=p.locator('.asset-use').filter({hasText:'带框图形'})
  await use.click()
  await verify(p,2)
  await assets.click()
  await use.click()
  await verify(p,3)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await verify(p,3)
})
