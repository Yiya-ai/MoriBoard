import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const box = { type:'rectangle', id:'shape-1', x:18210, y:-5610, width:100, height:80, backgroundColor:'#abccff' }
const circle = { ...box, type:'ellipse', id:'shape-2', width:80 }
const unsupported = { ...box, type:'embeddable' }
const item = (name:string, elements:unknown[]) => ({name,elements})
const input = (p:Page) => p.locator('.mori-assets input[type=file]')
const rows = (p:Page) => p.locator('.asset-use')
const message = (p:Page) => p.locator('.asset-report')
async function open(p:Page) {
  await p.getByRole('button',{name:'素材与演示',exact:true}).click()
  await expect(p.getByRole('button',{name:'导入素材库'})).toBeEnabled()
}
async function load(p:Page, data:unknown) {
  await input(p).setInputFiles({
    name:'符号.excalidrawlib', mimeType:'application/vnd.excalidrawlib+json',
    buffer:Buffer.from(JSON.stringify(data)),
  })
}
test('素材库多项导入去重、搜索、刷新、导出和插入编辑', async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for (const name of ['切换画布','新建画布','空白画布']) {
    await p.getByRole('button',{name,exact:true}).first().click()
  }
  await open(p)
  const library = { type:'excalidrawlib', version:2, libraryItems:[
    item('流程框',[box]), item('圆点',[circle,unsupported]), item('再次导入',[box]), item('网页',[unsupported]),
  ] }
  await load(p,library)
  await expect(message(p)).toContainText('导入 2 项，重复 1 项，无效或不支持 1 项，跳过 1 个元素')
  await expect(p.locator('.identity strong')).toHaveText('未命名画布')
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await expect(p.locator('.element-host [plait-geometry]')).toHaveCount(0)
  await open(p)
  await load(p,library)
  await expect(message(p)).toContainText('导入 0 项，重复 3 项')
  await expect(rows(p)).toHaveCount(2)
  await p.getByLabel('搜索收藏').fill('流程')
  await expect(rows(p)).toHaveCount(1)
  const [download] = await Promise.all([
    p.waitForEvent('download'),p.getByRole('button',{name:'导出素材库'}).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.excalidrawlib$/)
  const saved = JSON.parse(await readFile(await download.path(),'utf8'))
  expect(saved).toMatchObject({type:'excalidrawlib',version:2})
  expect(saved.libraryItems).toHaveLength(2)
  expect(saved.libraryItems[0]).toMatchObject({status:'unpublished',name:'流程框',elements:[{type:'rectangle',width:100}]})
  await rows(p).click()
  const shape = p.locator('.element-host [plait-geometry]')
  await expect(shape).toHaveCount(1)
  await expect(shape).toBeInViewport()
  await p.keyboard.press('Delete')
  await expect(shape).toHaveCount(0)
  await p.keyboard.press('Control+z')
  await expect(shape).toHaveCount(1)
})

test('旧版素材库支持匿名数组，异常文件不覆盖收藏', async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  await open(p)
  await load(p,{type:'excalidrawlib',version:1,library:[[circle]]})
  await expect(rows(p)).toContainText('符号 1')
  await load(p,{type:'excalidraw',elements:[box]})
  await expect(message(p)).toContainText('请选择 Excalidraw 素材库文件')
  await expect(rows(p)).toHaveCount(1)
})
