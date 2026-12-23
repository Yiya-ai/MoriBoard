import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { openNested, button } from './frameExport10.fixture'

async function get(p:Page,kind:'SVG'|'PNG',whole=false){
  await button(p,'导出').click()
  await button(p,'图片导出设置').click()
  const only=p.getByLabel('仅导出画框')
  await expect(only).toBeChecked()
  if(whole)await only.uncheck()
  await p.getByLabel('透明背景').check()
  if(!whole)await expect(p.locator('.export-size output')).toHaveText('600 × 400 px')
  const pending=p.waitForEvent('download')
  await button(p,'下载 '+kind).click()
  return readFile(await (await pending).path())
}

test('旋转画框导出恢复自身朝向并保留内框裁剪，全图不丢嵌套内容',async({page:p})=>{
  await openNested(p)
  const png=await get(p,'PNG')
  expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([600,400])
  const alpha=await p.evaluate(async bytes=>{
    const image=new Image()
    image.src='data:image/png;base64,'+bytes
    await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=image.width
    canvas.height=image.height
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(image,0,0)
    // In frame-local space the child center is (210,100), rotated -45°.
    return [[210,100],[240,70],[240,130],[150,100]].map(([x,y])=>ctx.getImageData(x*2,y*2,1,1).data[3])
  },png.toString('base64'))
  expect(alpha).toEqual([255,255,0,0])
  const svg=(await get(p,'SVG')).toString()
  expect(svg).toContain('rotate(-90 300 300)')
  expect(svg.match(/plait-geometry=/g)).toHaveLength(1)
  const all=(await get(p,'SVG',true)).toString()
  expect(all.match(/plait-geometry=/g)).toHaveLength(3)
  expect(all.match(/data-frame-clip=/g)).toHaveLength(2)
})
