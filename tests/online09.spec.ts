import { test, expect, type Page } from '@playwright/test'

const base='https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/'
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
async function open(p:Page){
  await p.goto('/',{waitUntil:'networkidle'})
  await button(p,'素材与演示').click()
  await button(p,'在线素材').click()
}

test('在线素材按需获取目录、搜索、失败重试及重复导入',async({page:p})=>{
  let requests=0
  await p.route(base+'libraries.json',route=>route.fulfill({json:[
    {name:'Shapes Set',authors:[{name:'Sora'}],source:'sora/example.excalidrawlib',preview:'sora/example.png',itemNames:['Database']},
    {name:'Other',authors:[],source:'other/lib.excalidrawlib',preview:'other/lib.jpg'},
  ]}))
  await p.route(base+'libraries/*/*',route=>{
    if(!route.request().url().endsWith('.excalidrawlib'))return route.abort()
    if(!requests++)return route.fulfill({status:503})
    return route.fulfill({json:{type:'excalidrawlib',version:2,libraryItems:[{name:'Example',elements:[
      {id:'rect',type:'rectangle',x:0,y:0,width:70,height:90,backgroundColor:'#abcbee'},
    ]}]}})
  })
  await open(p)
  await expect(p.getByText('Shapes Set',{exact:true})).toBeVisible()
  expect(requests).toBe(0)
  await p.getByLabel('搜索在线素材').fill('数据库 Sora')
  await expect(p.locator('.online-grid article')).toHaveCount(1)
  await button(p,'导入 Shapes Set').click()
  await expect(p.getByText('下载失败，请重试。')).toBeVisible()
  await button(p,'导入 Shapes Set').click()
  await expect(p.locator('.asset-report')).toContainText('导入 1 项')
  await button(p,'在线素材').click()
  await button(p,'导入 Shapes Set').click()
  await expect(p.locator('.asset-report')).toContainText('重复 1 项')
  await expect(p.locator('.asset-use')).toHaveCount(1)
})

test('目录离线时提供有署名的本地真实素材',async({page:p})=>{
  await p.route(base+'**',route=>route.abort())
  await open(p)
  await expect(p.getByText(/未能连接目录/)).toBeVisible()
  await expect(p.getByText('Fin',{exact:true})).toBeVisible()
  await button(p,'导入 Flow Chart Symbols').click()
  await expect(p.locator('.asset-report')).toContainText(/导入 [1-9]/)
  await expect(p.locator('.asset-use').first()).toBeVisible()
})
