import {expect,test,type Page} from '@playwright/test'
const btn=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
async function blank(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await btn(p,name).click()
  await expect(p.locator('.blank')).toBeVisible()
}
async function drag(p:Page,x:number,y:number,u:number,v:number){
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(u,v,{steps:14})
  await p.mouse.up()
}
async function frame(p:Page,x:number,y:number,u:number,v:number){
  await p.keyboard.press('f')
  await expect(p.locator('.frame-create')).toBeVisible()
  await drag(p,x,y,u,v)
}
test('两层画框及内部对象一起旋转、移动、撤销、修改层级和重载',async({page:p})=>{
  await blank(p)
  await frame(p,360,200,960,680)
  await frame(p,430,290,670,470)
  await expect(p.getByLabel('父画框')).not.toHaveValue('')
  await p.keyboard.press('2')
  await drag(p,460,330,570,400)
  const nodes=p.locator('.element-host [plait-geometry]')
  await expect(nodes).toHaveCount(3)
  // Plait orders the containers around the selected geometry. Identify the leaf
  // by its parent relation, independently of SVG stacking order.
  const id=await nodes.evaluateAll(list=>{
    const owners=list.map(n=>n.getAttribute('data-frame-clip'))
    return list.find(n=>!owners.includes(n.getAttribute('plait-data-id')))?.getAttribute('plait-data-id')
  })
  const child=p.locator('.element-host [plait-data-id="'+id+'"]')
  const before=(await child.boundingBox())!
  await btn(p,'选择画框 画框 1').click()
  await expect(p.getByLabel('画框名称')).toHaveValue('画框 1')
  await expect(p.getByLabel('父画框')).toHaveCount(0)
  await btn(p,'画框顺时针旋转 90 度').click()
  const degrees=p.getByLabel('画框旋转角度')
  await expect(degrees).toHaveValue('90')
  await expect.poll(async()=>Math.abs((await child.boundingBox())!.height-before.width)).toBeLessThan(4)
  const after=(await child.boundingBox())!
  expect(Math.abs(after.x+after.width/2-735)).toBeLessThan(4)
  expect(Math.abs(after.y+after.height/2-295)).toBeLessThan(4)
  await p.keyboard.press('Control+z')
  await expect.poll(async()=>Math.abs((await child.boundingBox())!.x-before.x)).toBeLessThan(3)
  await btn(p,'选择画框 画框 1').click()
  await expect(p.getByLabel('画框名称')).toHaveValue('画框 1')
  await degrees.fill('23.5')
  await degrees.press('Enter')
  await expect(degrees).toHaveValue('23.5')
  const start=(await child.boundingBox())!
  const head=(await btn(p,'选择画框 画框 1').boundingBox())!
  const x=head.x+head.width/2,y=head.y+head.height/2
  await drag(p,x,y,x+90,y+70)
  await expect.poll(async()=>Math.abs((await child.boundingBox())!.x-start.x-90)).toBeLessThan(3)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await btn(p,'选择画框 画框 2').click()
  await expect(degrees).toHaveValue('23.5')
  await expect(p.getByLabel('父画框')).not.toHaveValue('')
  await p.getByLabel('父画框').selectOption('')
  await expect(p.getByLabel('父画框')).toHaveValue('')
  await p.getByLabel('父画框').selectOption({label:'画框 1'})
  await expect(p.getByLabel('父画框')).not.toHaveValue('')
  await btn(p,'移除画框').click()
  await expect(nodes).toHaveCount(2)
  await expect(p.locator('[data-frame-clip]')).toHaveCount(1)
})
test('原生手柄可以旋转容器画框，锁定父框后无法拖动子框',async({page:p})=>{
  await blank(p)
  await frame(p,360,200,960,680)
  await frame(p,460,310,760,510)
  await btn(p,'选择画框 画框 1').click()
  await expect(p.getByLabel('画框名称')).toHaveValue('画框 1')
  const handle=p.locator('[data-mori-handle=rotation]').first()
  await expect(handle).toBeVisible()
  await expect.poll(async()=> (await handle.boundingBox())?.x??0).toBeGreaterThan(635)
  const b=(await handle.boundingBox())!
  await drag(p,b.x+b.width/2,b.y+b.height/2,860,260)
  await expect(p.getByLabel('画框旋转角度')).not.toHaveValue('0')
  await btn(p,'锁定对象').click()
  await expect(btn(p,'选择画框 画框 2')).toBeDisabled()
  await btn(p,'解锁对象').click()
  await expect(btn(p,'选择画框 画框 2')).toBeEnabled()
})
