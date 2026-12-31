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


// A valid PNG signature or SVG tree can still represent a blank page.
async function visiblePixels(p: Page, blob: Buffer, type: string) {
  return p.evaluate(async ({data, type})=>{
    const image=new Image()
    image.src='data:image/'+type+';base64,'+data
    await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=image.naturalWidth
    canvas.height=image.naturalHeight
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(image,0,0)
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let ink=0
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]>100 && Math.min(pixels[i],pixels[i+1],pixels[i+2])<210) ink++
    }
    return ink
  },{data:blob.toString('base64'),type})
}

for(const vertical of [false,true]){
  test('单独的'+(vertical?'竖线':'横线')+'在快捷与自定义 PNG、SVG 中均可见',async({page:p})=>{
    await p.goto('/',{waitUntil:'networkidle'})
    for(const name of ['切换画布','新建画布','空白画布'])await p.getByRole('button',{name,exact:true}).first().click()
    await p.getByTestId('toolbar-freedraw').click()
    await p.mouse.move(350,320)
    await p.mouse.down()
    await p.mouse.move(vertical?350:600,vertical?570:320,{steps:15})
    await p.mouse.up()
    for(const [label,type] of [['矢量图片','svg+xml'],['高清图片','png'],['下载 SVG','svg+xml'],['下载 PNG','png']]){
      if(label.startsWith('下载')) await open(p)
      else await p.getByRole('button',{name:'导出',exact:true}).click()
      const event=p.waitForEvent('download',{timeout:10000})
      await p.getByText(label,{exact:true}).click()
      const bytes=await readFile(await (await event).path())
      expect(await visiblePixels(p,bytes,type),label).toBeGreaterThan(150)
    }
  })
}


test('纯文字和图片导出为原生 SVG 元素，离线可见', async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  const url=await p.evaluate(()=>{
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')!
    ctx.fillStyle='#1565ca'
    ctx.fillRect(0,0,300,150)
    return canvas.toDataURL()
  })
  const elements=[
    {id:'txt',type:'geometry',shape:'text',points:[[0,0],[260,56]],text:{type:'paragraph',children:[{text:'白板测试 · MoriBoard'}]}},
    {id:'photo',type:'image',points:[[0,120],[300,270]],url}
  ]
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'原生内容.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements})),
  })
  await expect(p.locator('.element-host')).toContainText('白板测试')
  await expect(p.locator('img.image-origin').first()).toBeVisible()
  await open(p)
  const svg=await download(p,'下载 SVG')
  expect(svg.toString()).not.toContain('<foreignObject')
  expect(svg.toString()).toMatch(/<text [^>]*>白板测试 · MoriBoard<\/text>/)
  expect(svg.toString()).toMatch(/<image [^>]*href="data:image\/png;base64,/)
  expect(await visiblePixels(p,svg,'svg+xml')).toBeGreaterThan(42000)
})


test('复制 PNG 实际传出可解码的非空图片，不改写系统剪贴板',async({page:p})=>{
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      write:async(items:ClipboardItem[])=>{
        const image=await items[0].getType('image/png')
        const bitmap=await createImageBitmap(image)
        const canvas=document.createElement('canvas')
        canvas.width=bitmap.width
        canvas.height=bitmap.height
        const context=canvas.getContext('2d')!
        context.drawImage(bitmap,0,0)
        const data=context.getImageData(0,0,canvas.width,canvas.height).data
        document.body.dataset.clipboardInk=String(data.some((v,i)=>i%4===0&&v<190&&data[i+3]>100))
        bitmap.close()
      }
    }})
  })
  await p.goto('/',{waitUntil:'networkidle'})
  await open(p)
  await p.getByRole('button',{name:'复制 PNG'}).click()
  await expect(p.locator('body')).toHaveAttribute('data-clipboard-ink','true')
})
