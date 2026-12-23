import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({viewport:{width:1024,height:768},hasTouch:true,isMobile:true})
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
const menu=(p:Page)=>p.locator('.app-toolbar button').first().tap()
async function open(p:Page){
  // Use the same upload/download fallback as Safari instead of OS dialogs.
  await p.addInitScript(()=>{
    Reflect.deleteProperty(window,'showOpenFilePicker')
    Reflect.deleteProperty(window,'showSaveFilePicker')
  })
  await p.goto('/',{waitUntil:'networkidle'})
}

test('平板应用菜单的打开、另存为、透明底和两种图片下载，清除前可退出',async({page:p})=>{
  await open(p)
  const objects=p.locator('.element-host > [plait-data-id]')
  const count=await objects.count()
  expect(count).toBeGreaterThan(1)
  await menu(p)
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),button(p,'打开').tap()])
  await chooser.setFiles([])
  await menu(p)
  const [scene]=await Promise.all([p.waitForEvent('download'),p.getByTestId('save-as-button').tap()])
  expect(JSON.parse(await readFile(await scene.path(),'utf8')).elements).toHaveLength(count)
  for(const type of ['SVG','PNG']){
    await menu(p)
    await p.getByTestId('image-export-button').tap()
    const transparent=p.getByRole('menuitemcheckbox',{name:'透明背景'})
    if(type==='SVG') await transparent.tap()
    await expect(transparent).toHaveAttribute('aria-checked','true')
    const [dl]=await Promise.all([p.waitForEvent('download'),button(p,type).tap()])
    const bytes=await readFile(await dl.path())
    if(type==='PNG')expect(bytes.readUInt32BE()).toBe(0x89504e47)
    else expect(bytes.toString('utf8')).toContain('<svg')
  }
  await menu(p)
  await p.getByTestId('reset-button').tap()
  await button(p,'取消').tap()
  await expect(objects).toHaveCount(count)
})

test('应用语言逐个切换回中文，操作提示可隐藏与恢复',async({page:p})=>{
  await open(p)
  for(const language of ['English','Русский','عربي','Tiếng Việt','中文']){
    await menu(p)
    await p.getByTestId('language-switcher-button').tap()
    await button(p,language).tap()
    await expect(p.getByTestId('language-switcher-button')).not.toBeVisible()
    await menu(p)
    await p.getByTestId('language-switcher-button').tap()
    await expect(button(p,language)).toHaveClass(/menu-item--active/)
    await p.keyboard.press('Escape')
    await p.keyboard.press('Escape')
  }
  await button(p,'更多工具').tap()
  await button(p,'隐藏操作提示').tap()
  await expect(p.locator('.HintViewer')).toBeHidden()
  await button(p,'更多工具').tap()
  await button(p,'显示操作提示').tap()
  await expect(p.locator('.HintViewer')).toBeVisible()
})

test('平板轻点缩放菜单五个动作和底栏缩略图',async({page:p})=>{
  await open(p)
  const zoom=p.getByTestId('zoom-menu-trigger')
  async function choose(item:string) {
    await zoom.tap()
    await p.getByTestId('zoom-menu-'+item).tap()
    await expect(p.locator('.ex-zoom-menu')).toHaveCount(0)
  }
  await choose('resetZoom')
  await expect(zoom).toHaveText('100%')
  await choose('zoomIn')
  await expect(zoom).toHaveText('110%')
  await choose('zoomOut')
  await expect(zoom).toHaveText('100%')
  await choose('zoomToFit')
  await expect.poll(async()=>{
    const box=(await p.locator('.element-host').boundingBox())!
    return box.y>60 && box.y+box.height<716 && box.x>0 && box.x+box.width<1024
  }).toBe(true)
  const topic=p.getByText('京都四日漫游',{exact:true}).first()
  await topic.tap()
  await choose('zoomToFitSelectionInViewport')
  await expect.poll(async()=>{
    const box=(await topic.boundingBox())!
    return Math.abs(box.x+box.width/2-512)
  }).toBeLessThan(20)
  await p.getByTestId('button-minimap').tap()
  await expect(p.locator('.overview>svg')).toBeVisible()
  await p.getByTestId('button-minimap').tap()
  await expect(p.locator('.overview')).toHaveCount(0)
})
