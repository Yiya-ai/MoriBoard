import {expect,test,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
test.use({viewport:{width:1024,height:768},hasTouch:true,isMobile:true})

async function open(p:Page){
  await p.goto('/',{waitUntil:'domcontentloaded'})
  await p.getByTestId('toolbar-freedraw').first().tap()
  await button(p,'画笔设置').tap()
}
async function save(p:Page,name:string){
  await button(p,'保存为常用笔').tap()
  await p.getByLabel('预设名称',{exact:true}).fill(name)
  await button(p,'保存预设').tap()
  await expect(button(p,'使用预设 '+name)).toBeVisible()
}
const synced=(p:Page)=>expect(p.locator('.pen-cloud [role=status]')).toHaveText('已同步',{timeout:12000})

test('常用笔导入导出保留防抖等级，同名分开、重复导入去重，损坏文件不覆盖',async({page})=>{
  await open(page)
  await button(page,'钢笔').tap()
  await button(page,'高').tap()
  await save(page,'批注')
  const [file]=await Promise.all([page.waitForEvent('download'),button(page,'导出常用笔').tap()])
  const json=JSON.parse(await readFile(await file.path(),'utf8'))
  expect(json.pens[0].dynamics.streamline).toBe(.75)
  expect(Object.keys(json)).toEqual(['format','version','pens'])
  const upload=async()=>page.locator('.pen-transfer input[type=file]').setInputFiles({
    name:'ink.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json)),
  })
  json.pens[0].dynamics.streamline=.2
  await upload()
  await button(page,'使用预设 批注 (2)').tap()
  await expect(button(page,'低')).toHaveAttribute('aria-pressed','true')
  await upload()
  await expect(page.locator('.pen-favorites [role=status]')).toContainText('新增 0 支')
  await button(page,'置顶预设 批注 (2)').tap()
  await expect(page.locator('.saved-pen').first()).toContainText('批注 (2)')
  json.pens[0].strokeWidth=-1
  await upload()
  await expect(page.locator('.pen-favorites [role=alert]')).toContainText('未改变')
  await expect(page.locator('.saved-pen')).toHaveCount(2)
})

test('两台设备加密配对，离线修改合并、删除同步、重连与云端清除',async({page:a,browser,baseURL})=>{
  test.setTimeout(135000)
  const b=await browser.newPage({baseURL,viewport:{width:820,height:1024},hasTouch:true,isMobile:true})
  const payloads:string[]=[]
  for(const p of [a,b])p.on('request',r=>{
    if(r.url().includes('/api/pens/'))payloads.push(r.url()+(r.postData()||''))
  })
  try{
    await Promise.all([open(a),open(b)])
    await save(a,'练字墨水')
    await button(a,'云同步').tap()
    await button(a,'创建同步码').tap()
    await synced(a)
    const code=await a.getByLabel('本机同步码',{exact:true}).inputValue()
    expect(code.startsWith('MP1-')).toBeTruthy()
    await button(b,'云同步').tap()
    const join=async()=>{
      await b.getByLabel('已有同步码',{exact:true}).fill(code)
      await button(b,'连接').tap()
      await synced(b)
    }
    await join()
    await expect(button(b,'使用预设 练字墨水')).toBeVisible()
    await b.context().setOffline(true)
    await save(b,'离线批注')
    await expect(b.locator('.pen-cloud [role=status]')).toContainText('失败')
    await save(a,'荧光记号')
    await synced(a)
    await b.context().setOffline(false)
    await synced(b)
    await expect(button(b,'使用预设 荧光记号')).toBeVisible()
    await button(a,'立即同步').tap()
    await expect(button(a,'使用预设 离线批注')).toBeVisible()
    await button(b,'断开同步').tap()
    await button(a,'删除预设 练字墨水').tap()
    await button(a,'确认删除').tap()
    await synced(a)
    await join()
    await expect(button(b,'使用预设 练字墨水')).toHaveCount(0)
    await b.evaluate(()=>localStorage.removeItem('mori-favorite-pens-v1'))
    await button(b,'立即同步').tap()
    await expect(button(b,'使用预设 离线批注')).toBeVisible()
    await b.reload({waitUntil:'domcontentloaded'})
    await b.getByTestId('toolbar-freedraw').first().tap()
    await button(b,'画笔设置').tap()
    await button(b,'云同步').tap()
    await synced(b)
    await button(b,'删除云端副本').tap()
    await button(b,'确认删除云端副本').tap()
    await expect(b.locator('.pen-cloud [role=status]')).toContainText('已删除')
    await expect(button(b,'使用预设 离线批注')).toBeVisible()
    await button(a,'立即同步').tap()
    await expect(a.locator('.pen-cloud [role=status]')).toContainText('找不到')
    expect(payloads.length).toBeGreaterThan(5)
    expect(payloads.every(body=>!body.includes(code)&&!body.includes('练字墨水')&&!body.includes('离线批注'))).toBeTruthy()
  }finally{await b.close()}
})
