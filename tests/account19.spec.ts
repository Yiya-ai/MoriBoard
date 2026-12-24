import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
const editor=(p:Page)=>expect(button(p,'切换画布')).toBeVisible({timeout:45000})
const saved=(p:Page)=>expect(p.getByLabel('已保存到本机')).toHaveCount(1,{timeout:15000})
const synced=(p:Page)=>expect(p.getByRole('status').filter({hasText:'已同步'}).first()).toBeVisible({timeout:45000})

async function account(p:Page){
  await button(p,'切换画布').click()
  await button(p,'账号与同步').click()
}
const textTool=(p:Page)=>p.locator('.draw-toolbar [aria-keyshortcuts="T"]')
async function hideText(p:Page,mode:'精简'|'完整'){
  await button(p,'切换画布').click()
  await button(p,mode+'工具栏').click()
  await expect(textTool(p)).toBeVisible()
  await button(p,'自定义工具栏').click()
  const dialog=p.getByRole('dialog').filter({has:p.getByRole('button',{name:'完成',exact:true})})
  await dialog.getByRole('button',{name:'隐藏文字',exact:true}).click()
  await dialog.getByRole('button',{name:'排序画笔',exact:true}).press('ArrowRight')
  await dialog.getByRole('button',{name:'完成',exact:true}).click()
  await expect(dialog).toBeHidden()
  await expect(textTool(p)).toHaveCount(0)
}
async function submit(p:Page,label:string){
  await Promise.all([
    p.waitForEvent('domcontentloaded',{timeout:60000}),
    button(p,label).click(),
  ])
  await editor(p)
}
async function create(p:Page,kind:string,title:string){
  for(const label of ['切换画布','新建画布',kind,'切换画布','重命名'])await button(p,label).click()
  const name=p.getByLabel('画布名称',{exact:true})
  await name.fill(title)
  await name.press('Enter')
  await expect(p.locator('.identity strong')).toHaveText(title)
  await saved(p)
}
async function note(p:Page){
  await button(p,'知识库').click()
  await p.getByText('京都交通备忘',{exact:true}).first().click()
  return p.getByLabel('笔记正文')
}
async function removeTestAccount(p:Page,username:string,password:string){
  return p.evaluate(async({username,password})=>{
    const post=(action:string,fields:Record<string,string>)=>fetch('/api/account/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),
    })
    const session=await post('session',{})
    if(!session.ok)return false
    const user=await session.json()
    if(user.username!==username)return false
    return (await post('delete',{id:user.id,password})).ok
  },{username,password})
}

test('注册带入画布、知识库、常用笔和工具栏，两台设备同步离线导图，退出后隔离访客',async({page:a,browser,baseURL})=>{
  test.setTimeout(240000)
  const b=await browser.newPage({baseURL,viewport:{width:1440,height:900}})
  const username='mori_'+randomBytes(10).toString('hex')
  const password=randomBytes(24).toString('hex')
  const board='设备甲的白板',map='设备乙离线导图',body='## 同步笔记\n京都公交与步行路线',pen='钢笔批注'
  let registered=false
  const signIn=async(p:Page,first=false)=>{
    if(first)await button(p,'注册').click()
    await p.getByLabel('用户名',{exact:true}).fill(username)
    await p.getByLabel('密码',{exact:true}).fill(password)
    await submit(p,first?'注册并同步':'登录并同步')
    if(first)registered=true
    await account(p)
    await synced(p)
    await button(p,'关闭面板').click()
  }
  try {
    await a.goto('/',{waitUntil:'domcontentloaded'})
    await editor(a)
    await create(a,'空白画布',board)
    await (await note(a)).fill(body)
    await button(a,'关闭面板').click()
    await saved(a)
    await a.keyboard.press('7')
    await button(a,'画笔设置').click()
    await button(a,'钢笔').click()
    await button(a,'高').click()
    await button(a,'保存为常用笔').click()
    await a.getByLabel('预设名称',{exact:true}).fill(pen)
    await button(a,'保存预设').click()
    await expect(button(a,'使用预设 '+pen)).toBeVisible()
    await button(a,'画布样式').click()
    await button(a,'方格').click()
    await saved(a)
    await hideText(a,'精简')
    await account(a)
    await signIn(a,true)

    await b.goto('/',{waitUntil:'domcontentloaded'})
    await editor(b)
    await account(b)
    await signIn(b)
    await button(b,'切换画布').click()
    await expect(button(b,'精简工具栏')).toHaveAttribute('aria-pressed','true')
    await expect(textTool(b)).toHaveCount(0)
    await expect(b.locator('.workspace')).toHaveClass(/\bsquared\b/)
    await expect(b.locator('.draw-toolbar [data-testid="toolbar-eraser"] ~ [data-testid="toolbar-freedraw"]')).toHaveCount(1)
    await button(b,board).click()
    await expect(b.locator('.identity strong')).toHaveText(board)
    await expect(await note(b)).toHaveValue(body)
    await button(b,'关闭面板').click()
    await b.keyboard.press('7')
    await button(b,'画笔设置').click()
    await button(b,'使用预设 '+pen).click()
    await expect(button(b,'钢笔')).toHaveAttribute('aria-pressed','true')
    await expect(button(b,'高')).toHaveAttribute('aria-pressed','true')

    await b.context().setOffline(true)
    await hideText(b,'完整')
    await button(b,'切换画布').click()
    await button(b,'精简工具栏').click()
    await button(b,'关闭面板').click()
    await create(b,'思维导图',map)
    await expect(b.locator('.element-host')).toContainText('分支主题 1')
    const upload=b.waitForResponse(r=>r.url().endsWith('/api/account/write') && r.ok(),{timeout:45000})
    await b.context().setOffline(false)
    await upload
    await account(b)
    await synced(b)
    await button(b,'关闭面板').click()
    await button(b,'切换画布').click()
    await button(b,'完整工具栏').click()
    await expect(textTool(b)).toHaveCount(0)
    await button(b,'账号与同步').click()
    await submit(b,'退出登录')
    await expect(textTool(b)).toBeVisible()
    await expect(b.locator('.workspace')).not.toHaveClass(/\bsquared\b/)
    await button(b,'切换画布').click()
    await expect(button(b,'完整工具栏')).toHaveAttribute('aria-pressed','true')
    await expect(button(b,map)).toHaveCount(0)
    await expect(button(b,board)).toHaveCount(0)
    await button(b,'账号与同步').click()
    await expect(button(b,'登录并同步')).toBeVisible()
    await button(b,'关闭面板').click()
    await b.keyboard.press('7')
    await button(b,'画笔设置').click()
    await expect(button(b,'保存为常用笔')).toBeVisible()
    await expect(button(b,'使用预设 '+pen)).toHaveCount(0)

    await a.bringToFront()
    await account(a)
    await button(a,'立即同步').click()
    await button(a,'关闭面板').click()
    await button(a,'切换画布').click()
    await expect(button(a,'完整工具栏')).toHaveAttribute('aria-pressed','true',{timeout:45000})
    await expect(textTool(a)).toHaveCount(0,{timeout:45000})
    await button(a,map).click({timeout:45000})
    await expect(a.locator('.element-host')).toContainText('分支主题 1')
    await saved(a)
    await a.reload({waitUntil:'domcontentloaded'})
    await editor(a)
    await account(a)
    await synced(a)
    await expect(button(a,'退出登录')).toBeVisible()
    await expect(textTool(a)).toHaveCount(0)
    await button(a,'关闭面板').click()
    await expect(a.locator('.element-host')).toContainText('分支主题 1')
  } finally {
    await b.context().setOffline(false)
    const removed=await removeTestAccount(a,username,password).catch(()=>false) ||
      await removeTestAccount(b,username,password).catch(()=>false)
    await b.close()
    if(registered)expect(removed,'应只清除本次注册的临时账号').toBe(true)
  }
})

test('同一画布在上传回执到达前继续编辑，自动同步不产生自己的冲突副本',async({page:p})=>{
  test.setTimeout(150000)
  const username='ink_'+randomBytes(10).toString('hex'),password=randomBytes(24).toString('hex')
  let release:()=>void=()=>{}
  const hold=new Promise<void>(resolve=>{release=resolve})
  try{
    await p.goto('/',{waitUntil:'domcontentloaded'})
    await editor(p)
    await account(p)
    await button(p,'注册').click()
    await p.getByLabel('用户名',{exact:true}).fill(username)
    await p.getByLabel('密码',{exact:true}).fill(password)
    await p.locator('.account-copy input').uncheck()
    await submit(p,'注册并同步')
    await account(p)
    await synced(p)
    await button(p,'关闭面板').click()
    let count=0
    await p.route('**/api/account/write',async route=>{
      const reply=await route.fetch()
      if(reply.ok() && ++count===1)await hold
      await route.fulfill({response:reply})
    })
    async function rename(name:string){
      await button(p,'切换画布').click()
      await button(p,'重命名').click()
      const input=p.getByLabel('画布名称',{exact:true})
      await input.fill(name)
      await input.press('Enter')
      await saved(p)
    }
    await rename('第一次命名')
    await expect.poll(()=>count,{timeout:20000}).toBe(1)
    await rename('继续编辑')
    release()
    await expect.poll(()=>count,{timeout:20000}).toBe(2)
    await account(p)
    await synced(p)
    await expect(p.locator('.account-count')).toContainText('1 张画布')
    await button(p,'关闭面板').click()
    await p.reload({waitUntil:'domcontentloaded'})
    await editor(p)
    await expect(p.locator('.identity strong')).toHaveText('继续编辑')
    await button(p,'切换画布').click()
    await expect(p.locator('.pages .action')).toHaveCount(1)
  }finally{
    release()
    await removeTestAccount(p,username,password).catch(()=>false)
  }
})
