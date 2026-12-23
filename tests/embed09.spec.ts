import { expect,test,type Page } from '@playwright/test'
import { embedSource, normalizeEmbedUrl } from '../src/embedUrl'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
async function start(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await button(p,name).click()
  await expect(p.locator('.blank')).toBeVisible()
  await p.locator('.tablet-extra').first().click()
  await button(p,'嵌入网页').click()
  return p.getByRole('textbox',{name:'网页地址'})
}

test('网址校验以及视频和设计链接转换',()=>{
  for(const value of ['javascript:void(0)','data:text/html,test','file:///file','https://user:secret@example.com','<iframe/>']){
    expect(normalizeEmbedUrl(value)).toBeNull()
  }
  expect(embedSource('https://youtu.be/abc123?t=1m3s')).toBe('https://www.youtube-nocookie.com/embed/abc123?start=63')
  expect(embedSource('https://vimeo.com/123')).toBe('https://player.vimeo.com/video/123?api=1')
  expect(embedSource('https://drive.google.com/file/d/xyz/view')).toBe('https://drive.google.com/file/d/xyz/preview')
  expect(embedSource('https://figma.com/design/abc')).toContain('https://www.figma.com/embed?')
  expect(embedSource('https://youtube.com.example.org/live/a')).toBe('https://youtube.com.example.org/live/a')
})

test('网页卡片不自动联网，激活、缩放、编辑、撤销及重载保留网址',async({page:p})=>{
  let requests=0
  await p.route('https://example.org/**',route=>{
    requests++
    return route.fulfill({contentType:'text/html',body:'<button onclick="this.textContent=42">OK</button>'})
  })
  const field=await start(p)
  await field.fill('javascript:void(0)')
  await button(p,'插入网页').click()
  await expect(p.getByRole('alert')).toBeVisible()
  await field.fill('https://example.org/course')
  await button(p,'插入网页').click()
  const card=p.locator('.element-host [plait-geometry]').first()
  await expect(card).toContainText('example.org/course')
  const live=p.locator('.embed-live iframe')
  await expect(live).toHaveCount(0)
  expect(requests).toBe(0)
  await button(p,'加载网页').click()
  await expect(live).toHaveAttribute('sandbox','allow-scripts')
  await expect(live).toHaveAttribute('referrerpolicy','no-referrer')
  const inside=p.frameLocator('.embed-live iframe').getByRole('button')
  await inside.click()
  await expect(inside).toHaveText('42')
  const box=(await live.boundingBox())!
  await p.locator('.zoom-in-button').first().click()
  await expect.poll(async()=> (await live.boundingBox())!.width).toBeGreaterThan(box.width)
  await button(p,'关闭网页').click()
  await expect(live).toHaveCount(0)
  await button(p,'编辑网址').click()
  await field.fill('https://example.org/changed')
  await button(p,'保存网址').click()
  await expect(card).toContainText('example.org/changed')
  await p.locator('.app-toolbar button').nth(1).click()
  await expect(card).toContainText('example.org/course')
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await expect(card).toContainText('example.org/course')
  await expect(live).toHaveCount(0)
  expect(requests).toBe(1)
})

test.describe('平板网页卡片',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
  test('平板支持网址取消及选中后编辑',async({page:p})=>{
    const field=await start(p)
    await field.fill('https://example.org/')
    await button(p,'取消').tap()
    await expect(p.locator('.element-host [plait-geometry]')).toHaveCount(0)
    await p.locator('.tablet-extra').first().tap()
    await button(p,'嵌入网页').tap()
    await field.fill('https://example.org/')
    await button(p,'插入网页').tap()
    await button(p,'调整图形属性').tap()
    await button(p,'编辑网址').tap()
    await expect(field).toHaveValue('https://example.org/')
    await p.keyboard.press('Escape')
    await expect(field).toBeHidden()
  })
})
