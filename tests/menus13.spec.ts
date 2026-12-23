import { test, expect, type Page, type CDPSession } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
async function blank(p:Page) {
  await p.goto('/',{waitUntil:'networkidle'})
  for (const name of ['切换画布','新建画布','空白画布']) await button(p,name).click()
  await expect(p.locator('.blank')).toBeVisible()
}
async function draw(c:CDPSession,kind:'touch'|'pen',x:number,y:number) {
  for(let i=0;i<=5;i++){
    const at={x:x+20*i,y:y+13*i}
    if(kind==='pen') await c.send('Input.dispatchMouseEvent',{type:i?'mouseMoved':'mousePressed',
      ...at,buttons:1,button:'left',pointerType:'pen',force:.6,clickCount:1})
    else await c.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[at]})
  }
  if(kind==='pen')await c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+100,y:y+65,
    pointerType:'pen',button:'left',buttons:0,clickCount:1})
  else await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
}
async function saved(p:Page) {
  if(!await button(p,'导出').isVisible()) await button(p,'切换画布').click()
  await button(p,'导出').click()
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).first().click()])
  return JSON.parse(await readFile(await file.path(),'utf8')).elements as {shape:string,type:string}[]
}
const sections=[
  ['常用图形',['rectangle','ellipse','triangle','roundRectangle','noteCurlyRight','noteCurlyLeft','diamond','parallelogram','terminal']],
  ['基本图形',['star','pentagon','hexagon','octagon','trapezoid','cross','comment','roundComment','cloud','leftArrow','rightArrow','twoWayArrow','pentagonArrow','processArrow']],
  ['流程图',['database','document','multiDocument','predefinedProcess','connector','offPage','manualInput','preparation','manualLoop','merge','delay','storedData','hardDisk','internalStorage','display','or','summingJunction','noteSquare']],
] as const

test.describe('平板图形与连线二级工具',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
  for (const [group,shapes] of sections) test(group+'逐项核对首笔和导出类型',async({page:p})=>{
    await blank(p)
    const c=await p.context().newCDPSession(p)
    for(const [i,shape] of shapes.entries()) {
      await p.locator('.tablet-extra').first().tap()
      await button(p,'图形与流程图').tap()
      await p.getByRole('region',{name:group}).getByRole('button').nth(i).tap()
      await expect(p.locator('.symbol-library')).toHaveCount(0)
      await draw(c,i<3?'touch':'pen',315+(i%5)*125,170+Math.floor(i/5)*132)
      await expect(p.locator('.element-host [plait-geometry]'),shape).toHaveCount(i+1)
    }
    expect((await saved(p)).map(e=>e.shape)).toEqual(shapes)
  })
  test('直线、肘线和曲线箭头的起笔与末次选择',async({page:p})=>{
    await blank(p)
    const c=await p.context().newCDPSession(p)
    for(const [i,label] of ['直线','肘线','曲线'].entries()){
      await button(p,'箭头 — A').tap()
      await button(p,label).tap()
      await draw(c,i?'pen':'touch',370,190+i*130)
    }
    await button(p,'箭头 — A').tap()
    await draw(c,'pen',370,580)
    expect((await saved(p)).map(e=>e.shape)).toEqual(['straight','elbow','curve','curve'])
  })
})

test('桌面直线应用绘制前的描边宽度、样式和笔触',async({page:p})=>{
  await blank(p)
  await p.keyboard.press('6')
  await button(p,'粗线').click()
  await button(p,'虚线').click()
  await button(p,'漫画草稿笔触').click()
  await p.mouse.move(475,275)
  await p.mouse.down()
  await p.mouse.move(675,380,{steps:8})
  await p.mouse.up()
  expect(await saved(p)).toMatchObject([{type:'vector-line',shape:'straight',strokeWidth:4,strokeStyle:'dashed',moriInk:'sketch'}])
})

test('图形库按名称或用途搜索，回车直接创建',async({page:p})=>{
  await blank(p)
  await button(p,'形状').click()
  const search=p.getByRole('searchbox',{name:'搜索图形'})
  await search.fill('no-match')
  await expect(p.getByText('未找到匹配的图形')).toBeVisible()
  await search.fill('判断')
  await expect(p.locator('.symbol-grid button')).toHaveCount(1)
  await search.fill('database')
  await search.press('Enter')
  await expect(p.locator('.symbol-library')).toHaveCount(0)
  await p.mouse.move(485,220)
  await p.mouse.down()
  await p.mouse.move(615,350,{steps:8})
  await p.mouse.up()
  expect(await saved(p)).toMatchObject([{type:'geometry',shape:'database'}])
})

test.describe('平板连线选项',()=>{
  test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
  test('手指直线、笔画曲线、切回直线分别保存对应节点',async({page:p})=>{
    await blank(p)
    const c=await p.context().newCDPSession(p)
    await button(p,'直线 · 折线双击结束 — L').tap()
    await draw(c,'touch',420,230)
    await button(p,'直线 · 折线双击结束 — L').tap()
    await button(p,'平滑曲线').tap()
    await draw(c,'pen',420,370)
    await button(p,'平滑曲线 — L').tap()
    await button(p,'直线与折线').tap()
    await draw(c,'pen',420,520)
    const lines=await saved(p)
    expect(lines.map(e=>e.shape)).toEqual(['straight','curve','straight'])
    expect(lines[1]).toMatchObject({points:[expect.any(Array),expect.any(Array),expect.any(Array)]})
  })
  test('逐项切换箭头的端点，保留已连接的图形',async({page:p})=>{
    const owner={id:'anchor',type:'geometry',shape:'rectangle',points:[[0,0],[120,80]],
      text:{type:'paragraph',children:[{text:''}]}}
    const line={id:'edge',type:'arrow-line',shape:'straight',points:[[120,40],[320,40]],texts:[],
      source:{boundId:'anchor',connection:[1,.5],marker:'none'},target:{marker:'arrow'}}
    await p.goto('/',{waitUntil:'networkidle'})
    await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
      name:'端点.drawnix',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:[owner,line]})),
    })
    const edge=p.locator('.element-host [plait-data-id="edge"]').first()
    await expect(edge).toBeVisible()
    const box=(await edge.boundingBox())!
    await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2)
    await button(p,'调整图形属性').tap()
    for(const label of ['无','箭头','开放箭头','实心三角','尖箭头','上半箭头','下半箭头','斜杠','空心三角']){
      await p.getByRole('button',{name:/^终点 — /}).tap()
      await p.getByRole('group',{name:'终点',exact:true}).getByRole('button',{name:label,exact:true}).tap()
      await expect(button(p,'终点 — '+label)).toBeVisible()
    }
    await button(p,'起点 — 无').tap()
    await button(p,'实心三角').tap()
    const [,result]=await saved(p)
    expect(result).toMatchObject({source:{...line.source,marker:'solid-triangle'},target:{marker:'hollow-triangle'}})
  })
})
