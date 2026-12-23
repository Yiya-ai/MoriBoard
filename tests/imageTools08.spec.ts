import { expect, test, type Page } from '@playwright/test'

async function openImage(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  const url=await p.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=320;c.height=180
    const ctx=c.getContext('2d')!
    for (const [i,color] of ['red','blue','green','black'].entries()) {
      ctx.fillStyle=color;ctx.fillRect((i%2)*160,Math.floor(i/2)*90,160,90)
    }
    return c.toDataURL()
  })
  const file={type:'drawnix',viewport:{zoom:1},elements:[{id:'test_bitmap',type:'image',url,points:[[0,0],[320,180]]}]}
  await p.getByRole('button',{name:'切换画布',exact:true}).first().click()
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:'导入文件或备份'}).click()])
  await chooser.setFiles({name:'bitmap.drawnix',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))})
  const image=p.locator('.element-host img.image-origin').first()
  await expect(image).toHaveAttribute('src',url)
  await expect(image).toBeInViewport()
  const box=(await image.boundingBox())!
  await p.mouse.click(box.x+box.width/2,box.y+box.height/2)
  return {url,image}
}

test('图片翻转、裁剪、取消与一步撤销',async({page:p})=>{
  const {url,image}=await openImage(p)
  const button=(name:string)=>p.getByRole('button',{name,exact:true}).first()
  const dialog=p.getByRole('dialog',{name:'编辑图片'})
  await button('水平翻转').click()
  await dialog.getByRole('button',{name:'取消'}).click()
  await expect(image).toHaveAttribute('src',url)
  await button('裁剪图片').click()
  await expect(dialog.locator('output')).toContainText('320 × 180')
  const frame=(await dialog.locator('.image-editor-source').boundingBox())!
  const handle=(await dialog.locator('[data-handle=e]').boundingBox())!
  await p.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
  await p.mouse.down()
  await p.mouse.move(frame.x+frame.width/2,frame.y+frame.height/2,{steps:8})
  await p.mouse.up()
  await expect(dialog.locator('output')).toContainText('160 × 180')
  await dialog.getByRole('button',{name:'水平翻转'}).click()
  await dialog.getByRole('button',{name:'垂直翻转'}).click()
  await dialog.getByRole('button',{name:'保存'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(image).not.toHaveAttribute('src',url)
  const sample=await image.evaluate(async (el:HTMLImageElement)=>{
    await el.decode()
    const ctx=document.createElement('canvas').getContext('2d')!
    ctx.drawImage(el,0,0)
    return [el.naturalWidth,el.naturalHeight,...ctx.getImageData(1,1,1,1).data]
  })
  expect(sample).toEqual([160,180,0,0,0,255])
  await p.locator('.app-toolbar button').nth(1).click()
  await expect(image).toHaveAttribute('src',url)
})

test.describe('触屏裁剪',()=>{
  test.use({viewport:{width:1024,height:768},isMobile:true,hasTouch:true})
  test('平板拖动边界，重置后退出不改写图片',async({page:p})=>{
    const {url,image}=await openImage(p)
    await p.getByRole('button',{name:'调整图形属性'}).tap()
    await p.getByRole('button',{name:'裁剪图片'}).tap()
    const modal=p.getByRole('dialog',{name:'编辑图片'})
    await expect(modal.locator('output')).toContainText('320 × 180')
    const box=(await modal.locator('.image-editor-source').boundingBox())!
    const c=await p.context().newCDPSession(p)
    for(let i=0;i<=10;i++) await c.send('Input.dispatchTouchEvent',{
      type:i?'touchMove':'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height*i/20}],
    })
    await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await expect(modal.locator('output')).toContainText('320 × 90')
    await modal.getByRole('button',{name:'重置'}).tap()
    await expect(modal.locator('output')).toContainText('320 × 180')
    await p.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(image).toHaveAttribute('src',url)
  })
})
