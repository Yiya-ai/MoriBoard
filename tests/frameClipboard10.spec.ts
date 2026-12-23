import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { openNested, button } from './frameExport10.fixture'

async function verify(p:Page,count:number){
  await expect(p.locator('.frame-title')).toHaveCount(2*count)
  const members=p.locator('.element-host [data-frame-clip]')
  await expect(members).toHaveCount(2*count)
  const links=await members.evaluateAll(nodes=>nodes.map(node=>[
    node.getAttribute('plait-data-id')!,node.getAttribute('data-frame-clip')!,
  ] as const))
  const parents=new Map(links)
  expect(new Set(parents.values()).size).toBe(2*count)
  const roots=links.filter(([,parent])=>!parents.has(parent))
  expect(roots).toHaveLength(count)
  for(const [child,parent] of roots){
    expect(links.some(([,id])=>id===child)).toBeTruthy()
    await expect(p.locator('.element-host [plait-data-id="'+parent+'"]')).toHaveCount(1)
  }
  expect(links.some(([child,parent])=>child==='leaf'&&parent==='inner')).toBeTruthy()
}

test('嵌套画框复制副本、撤销重做与收藏插入各自保留独立层级',async({page:p})=>{
  await openNested(p)
  const assets=button(p,'素材与演示')
  await assets.click()
  await p.getByLabel('素材名称').fill('两层画框')
  await p.getByText('收藏选区',{exact:true}).click()
  await assets.click()
  await button(p,'复制副本').click()
  await verify(p,2)
  await button(p,'撤销').click()
  await verify(p,1)
  await button(p,'重做').click()
  await verify(p,2)
  await assets.click()
  await p.locator('.asset-use').filter({hasText:'两层画框'}).click()
  await verify(p,3)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await verify(p,3)
})

test('系统剪贴板粘贴外框同时复制两级归属',async({page:p,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  await openNested(p)
  await p.keyboard.press('Control+c')
  await p.mouse.click(1110,460)
  await p.keyboard.press('Control+v')
  await verify(p,2)
})

test('收藏内框清理外框引用，源画布及收藏子元素保留归属',async({page:p})=>{
  await openNested(p)
  await p.locator('.frame-title').filter({hasText:'内框'}).click()
  await button(p,'素材与演示').click()
  await p.getByLabel('素材名称').fill('独立内框')
  await p.getByText('收藏选区',{exact:true}).click()
  await expect(p.locator('.asset-use').filter({hasText:'独立内框'})).toBeVisible()
  await button(p,'导出').click()
  const pending=p.waitForEvent('download')
  await p.getByRole('button',{name:'备份全部画布和笔记'}).click()
  const data=JSON.parse((await readFile(await (await pending).path())).toString())
  const fragment=data.collections.favorites.find((item:{name:string})=>item.name==='独立内框').elements
  expect(fragment).toHaveLength(2)
  const frame=fragment.find((e:{moriFrame?:unknown})=>e.moriFrame)
  expect(frame.moriFrameId).toBeUndefined()
  expect(fragment.find((e:{moriFrame?:unknown})=>!e.moriFrame).moriFrameId).toBe(frame.id)
  await verify(p,1)
})
