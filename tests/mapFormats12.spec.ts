import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true})
const sample=Buffer.from('<opml version="2.0"><body><outline text="项目 &amp; 计划"><outline text="研究" _note="进度&#10;详情" _priority="2" _completed="true"><outline text="文档"/></outline></outline></body></opml>')
async function open(p:Page){
  await p.goto('/',{waitUntil:'networkidle'})
  await button(p,'切换画布').click()
  await button(p,'导入思维导图').click()
}
async function save(p:Page,action:string){
  await button(p,'导出').click()
  if(action.startsWith('导出 '))await button(p,'更多导图格式').click()
  const target=action.startsWith('导出 ')?button(p,action):p.getByRole('button',{name:action})
  const [file]=await Promise.all([p.waitForEvent('download'),target.click()])
  return {name:file.suggestedFilename(),buffer:await readFile(await file.path()),mimeType:'application/octet-stream'}
}

for (const [ext,name] of Object.entries({xmind:'XMind',mm:'FreeMind / Freeplane',opml:'OPML 大纲',
  smm:'思绪',km:'百度脑图',json:'Mind Elixir',md:'Markdown',txt:'缩进文本'})){
  test('导图文件可预览并跨格式往返 .'+ext,async({page:p})=>{
    await open(p)
    const input=p.getByLabel('选择思维导图文件')
    await input.setInputFiles({name:'项目.opml',buffer:sample,mimeType:'text/xml'})
    await expect(p.locator('.map-preview')).toContainText('1 张导图 · 3 个主题')
    await button(p,'在新画布打开').click()
    await expect(p.locator('.element-host')).toContainText('项目 & 计划')
    const exported=await save(p,'导出 '+name)
    expect(exported.name).toBe('项目.'+ext)
    await button(p,'切换画布').click()
    await button(p,'导入思维导图').click()
    await input.setInputFiles(exported)
    await expect(p.locator('.map-preview')).toContainText('1 张导图 · 3 个主题')
    await button(p,'在新画布打开').click()
    await expect(p.locator('.message')).toContainText('已在新画布导入')
    const {elements}=JSON.parse((await save(p,'可编辑画布')).buffer.toString())
    expect(elements).toMatchObject([{data:{topic:{children:[{text:'项目 & 计划'}]}},children:[
      {data:{topic:{children:[{text:'研究'}]}},children:[{data:{topic:{children:[{text:'文档'}]}}}]},
    ]}])
    if(!['md','txt'].includes(ext))expect(elements[0].children[0].data).toMatchObject({
      moriNote:'进度\n详情',emojis:[{name:'②'},{name:'✅'}],
    })
    if(ext==='md') expect(elements[0].children[0].data.emojis).toMatchObject([{name:'✅'}])
    expect((await save(p,'下载导入原件')).buffer.equals(exported.buffer)).toBe(true)
  })
}

test('WebKit 拒绝原件 Blob 时画布、版本、原件和整库备份仍能保存',async({page:p})=>{
  await p.addInitScript(()=>{
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key){
      const entities=value?.boards || [value?.entity]
      if(entities.some((item:{source?:{blob:unknown}})=>item?.source?.blob instanceof Blob)){
        throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError')
      }
      return put.call(this,value,key)
    }
  })
  await open(p)
  await p.getByLabel('选择思维导图文件').setInputFiles({name:'项目.opml',buffer:sample,mimeType:'text/xml'})
  await button(p,'在新画布打开').click()
  await expect(p.locator('.element-host')).toContainText('项目 & 计划')
  await expect(p.locator('.saved')).toHaveAttribute('aria-label','已保存到本机')
  await p.keyboard.press('Alt+h')
  await p.getByPlaceholder('版本说明（可选）').fill('文件版本')
  await button(p,'保存版本').click()
  await expect(p.locator('.revision').filter({hasText:'文件版本'})).toBeVisible()
  await p.reload({waitUntil:'networkidle'})
  await expect(p.locator('.element-host')).toContainText('项目 & 计划')
  expect((await save(p,'下载导入原件')).buffer.equals(sample)).toBe(true)
  const backup=JSON.parse((await save(p,'备份全部画布和笔记')).buffer.toString())
  expect(backup.originals[0].data).toBe(sample.toString('base64'))
})

test('粘贴多张导图可插入、单独导出且能撤销',async({page:p})=>{
  await open(p)
  const host=p.locator('.element-host')
  await p.getByLabel('粘贴大纲').fill('# 需求\n- [x] 访谈\n  - 反馈\n# 验收\n- 演示')
  await button(p,'预览大纲').click()
  await expect(p.locator('.map-preview')).toContainText('2 张导图 · 5 个主题')
  await button(p,'插入当前画布').click()
  await expect(host).toContainText('反馈')
  await expect(host).toContainText('演示')
  await button(p,'导出').click()
  await button(p,'更多导图格式').click()
  await p.getByLabel('导出范围').selectOption({label:'3. 验收'})
  const [file]=await Promise.all([p.waitForEvent('download'),button(p,'导出 Markdown').click()])
  expect((await readFile(await file.path(),'utf8')).trim()).toBe('# 验收\n- 演示')
  await p.keyboard.press('Control+z')
  await expect(host).not.toContainText('访谈')
  await expect(host).not.toContainText('演示')
  await expect(host).toContainText('京都四日漫游')
})
