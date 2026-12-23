import { test,expect,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).first()
const note={
  id:'inkNote',type:'geometry',shape:'text',autoSize:false,points:[[0,0],[168,38]],
  text:{type:'paragraph',children:[{text:'行程确认',bold:true,color:'#1971c2'}]},
}
async function load(page:Page,elements:object[]) {
  await page.goto('/',{waitUntil:'networkidle'})
  await page.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'图形操作.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements})),
  })
  await expect(page.locator('.element-host [plait-data-id="'+(elements[0] as {id:string}).id+'"]').first()).toBeVisible()
}
async function exported(page:Page) {
  await button(page,'导出').click()
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:/^可编辑画布/}).click()])
  return JSON.parse(await readFile(await download.path(),'utf8')).elements
}

test('选区水平与垂直翻转使用同一中心，保留手写压力及相对顺序，并可撤销',async({page})=>{
  const stroke={id:'signed',type:'freehand',shape:'feltTipPen',strokeColor:'#123456',strokeWidth:3,
    points:[[0,0],[40,60],[95,15]],pressures:[.2,.9,.4]}
  const rect={id:'aBox',type:'geometry',shape:'rectangle',points:[[150,80],[250,140]],
    strokeColor:'#1971c2',fill:'#aaaaaa',text:note.text}
  await load(page,[stroke,rect])
  await page.mouse.click(420,590)
  await page.keyboard.press('Control+a')
  const box=page.locator('.element-host [plait-data-id="aBox"]').first()
  const initial=(await box.boundingBox())!
  await button(page,'水平翻转').click()
  await expect.poll(async()=>(await box.boundingBox())!.x).toBeLessThan(initial.x-100)
  await page.keyboard.press('Control+z')
  await expect.poll(async()=>(await box.boundingBox())!.x).toBeCloseTo(initial.x)
  await page.mouse.click(420,590)
  await page.keyboard.press('Control+a')
  await expect(button(page,'水平翻转')).toBeVisible()
  await page.keyboard.press('Shift+h')
  await expect.poll(async()=>(await box.boundingBox())!.x).toBeLessThan(initial.x-100)
  await page.keyboard.press('Shift+v')
  const [line,shape]=await exported(page)
  expect(line).toMatchObject({id:stroke.id,pressures:stroke.pressures,strokeColor:stroke.strokeColor})
  expect(line.points[1][0]-line.points[0][0]).toBeCloseTo(-40)
  expect(line.points[1][1]-line.points[0][1]).toBeCloseTo(-60)
  expect(shape.points[1][0]).toBeLessThan(line.points[2][0])
  expect(shape.text.children).toMatchObject(note.text.children)
})

test('独立文字套框、分离后再绑定，保留富文本及容器编号',async({page})=>{
  await load(page,[note])
  const label=page.getByText('行程确认',{exact:true}).first()
  await label.click()
  await button(page,'文字套框').click()
  await button(page,'分离文字').click()
  await expect(page.locator('.element-host [plait-geometry]')).toHaveCount(2)
  await button(page,'绑定文字').click()
  await expect(page.locator('.element-host [plait-geometry]')).toHaveCount(1)
  await expect(label).toBeVisible()
  const [saved]=await exported(page)
  expect(saved).toMatchObject({id:note.id,shape:'rectangle',text:{align:'center',children:note.text.children}})
})

test.describe('触控操作',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:1024,height:768}})
  test('绑定连线单独翻转只交换箭头端点，不破坏连接关系',async({page})=>{
    const owner={id:'anchor',type:'geometry',shape:'rectangle',points:[[0,0],[120,80]],text:note.text}
    const line={id:'direction',type:'arrow-line',shape:'straight',points:[[120,40],[320,40]],texts:[],
      source:{boundId:'anchor',connection:[1,.5],marker:'none'},target:{marker:'arrow'}}
    await load(page,[owner,line])
    const bounds=(await page.locator('.element-host [plait-data-id="direction"]').first().boundingBox())!
    await page.touchscreen.tap(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
    await button(page,'调整图形属性').tap()
    await button(page,'垂直翻转').tap()
    await button(page,'切换画布').tap()
    const [,saved]=await exported(page)
    expect(saved).toMatchObject({id:line.id,points:line.points,
      source:{...line.source,marker:'arrow'},target:{marker:'none'}})
  })
})
