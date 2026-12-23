import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function open(page: Page) {
  await page.getByRole('button', { name: '导出', exact: true }).click()
  await page.getByRole('button', { name: '图片导出设置' }).click()
  await expect(page.getByAltText('导出图片预览')).toBeVisible()
}

async function download(page: Page, name: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name, exact: true }).click(),
  ])
  return readFile(await file.path())
}

test('选区导出与全图预览独立，PNG 倍率和透明像素匹配预览',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布']) {
    await p.getByRole('button',{name,exact:true}).first().click()
  }
  await expect(p.locator('.identity strong')).toHaveText('未命名画布')
  const shapes = p.locator('.element-host [plait-geometry]')
  await expect(shapes).toHaveCount(0)
  for(const [index,x] of [330, 720].entries()) {
    await p.locator('.draw-toolbar').getByRole('button',{name:/长方形/}).click()
    await p.mouse.move(x,300)
    await p.mouse.down()
    await p.mouse.move(x+100,380,{steps:12})
    await p.mouse.up()
    await expect(shapes).toHaveCount(index+1)
  }
  await open(p)
  const selected = p.getByLabel('仅导出选区')
  await expect(selected).toBeChecked()
  const image = p.getByAltText('导出图片预览')
  const dimensions = () => image.evaluate(async (img: HTMLImageElement)=>{
    await img.decode()
    return [img.naturalWidth, img.naturalHeight]
  })
  const [width, height] = await dimensions()
  await selected.uncheck()
  await expect.poll(async()=> (await dimensions())[0]).toBeGreaterThan(width+250)
  await selected.check()
  await p.getByLabel('透明背景').check()
  await p.getByRole('button',{name:'3×',exact:true}).click()
  await expect(p.locator('.export-size output')).toHaveText(width*3+' × '+height*3+' px')
  const png = await download(p,'下载 PNG')
  expect(png.readUInt32BE(16)).toBe(width*3)
  expect(png.readUInt32BE(20)).toBe(height*3)
  const pixel = await p.evaluate(async data=>{
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data
    return {corner:pixels[3],ink:pixels.some((n,i)=>i%4===3 && n>0)}
  },png.toString('base64'))
  expect(pixel).toEqual({corner:0,ink:true})
  await open(p)
  await p.getByLabel('仅导出选区').uncheck()
  const svg = (await download(p,'下载 SVG')).toString()
  expect(svg.match(/plait-geometry=/g)).toHaveLength(2)
  expect(svg).toMatch(/<rect [^>]*fill=/)
})
