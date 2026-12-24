import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true}).first()
const slider = (page:Page,name:string) => page.getByRole('slider',{name,exact:true}).first()
const ink = (page:Page) => page.locator('.element-host [plait-freehand]')
const controls = ['起笔长度','收笔长度','笔锋锐度','压感灵敏度','防抖强度']

test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
test.beforeEach(async({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  for (const name of ['切换画布','新建画布','空白画布']) await button(page,name).tap()
  await page.getByTestId('toolbar-freedraw').first().tap()
  await button(page,'快捷笔型 钢笔').tap()
})

async function save(page:Page,name:string) {
  await button(page,'保存为常用笔').tap()
  await page.getByRole('textbox',{name:'预设名称',exact:true}).fill(name)
  await button(page,'保存预设').tap()
  await expect(page.getByRole('textbox',{name:'预设名称',exact:true})).toBeHidden()
}

async function usePen(page:Page,name:string) {
  await button(page,'常用笔').tap()
  await button(page,'使用预设 '+name).tap()
  await expect(button(page,'快捷笔型 钢笔')).toHaveAttribute('aria-pressed','true')
}

async function write(page:Page,y:number) {
  const cdp=await page.context().newCDPSession(page)
  try {
    for(let i=0;i<=16;i++){
      await cdp.send('Input.dispatchMouseEvent',{
        type:i===0?'mousePressed':i===16?'mouseReleased':'mouseMoved',
        pointerType:'pen',button:'left',buttons:i===16?0:1,clickCount:1,
        x:400+i*12,y:y+Math.sin(i/3)*18,force:i===16?0:.15+i*.05,
      })
    }
  } finally {
    await cdp.detach()
  }
}

test('钢笔的起收笔、锐度、灵敏度和防抖逐项改变实时预览，切换笔型保留设置',async({page})=>{
  await button(page,'画笔设置').tap()
  const preview=page.getByRole('img',{name:'笔迹预览'}).locator('path').first()
  const values:string[]=[]
  for(const name of controls){
    const input=slider(page,name)
    const value=Number(await input.inputValue())>50?'16':'87'
    const before=await preview.getAttribute('d')
    expect(before).toBeTruthy()
    await input.fill(value)
    await expect(input).toHaveValue(value)
    await expect(preview,name).not.toHaveAttribute('d',before!)
    values.push(value)
  }
  await button(page,'毛笔').tap()
  await button(page,'钢笔').tap()
  for(const [i,name] of controls.entries()) await expect(slider(page,name)).toHaveValue(values[i])
})

test('同款钢笔保存两套常用笔，刷新后切换并核对真实笔迹的粗细、颜色和笔锋',async({page})=>{
  const pens=[
    {name:'蓝色小字',color:'#1971c2',width:2,values:[21,36,47,58,16]},
    {name:'红色标题',color:'#e03131',width:5,values:[82,79,63,34,42]},
  ]
  for(const pen of pens){
    await button(page,'快捷颜色 '+pen.color).tap()
    await button(page,'快捷粗细 '+pen.width+' px').tap()
    await button(page,'画笔设置').tap()
    for(const [i,name] of controls.entries()) await slider(page,name).fill(String(pen.values[i]))
    await save(page,pen.name)
    await button(page,'关闭画笔设置').tap()
  }
  await page.reload({waitUntil:'networkidle'})
  await page.getByTestId('toolbar-freedraw').first().tap()
  await button(page,'快捷笔型 圆珠笔').tap()
  for(const [i,pen] of pens.entries()){
    await usePen(page,pen.name)
    await expect(button(page,'快捷颜色 '+pen.color)).toHaveAttribute('aria-pressed','true')
    await expect(button(page,'快捷粗细 '+pen.width+' px')).toHaveAttribute('aria-pressed','true')
    await write(page,300+i*100)
    await expect(ink(page)).toHaveCount(i+1)
  }
  await button(page,'切换画布').tap()
  await button(page,'导出').tap()
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  const strokes=elements.filter((e:{type:string})=>e.type==='freehand')
  expect(strokes).toHaveLength(2)
  for(const [i,pen] of pens.entries()){
    const [start,end,sharpness,sensitivity,streamline]=pen.values.map(v=>v/100)
    expect(strokes[i]).toMatchObject({
      moriNib:'fountain',strokeColor:pen.color,strokeWidth:pen.width,
      moriTip:{start,end,sharpness,sensitivity},moriDynamics:{streamline},
    })
    expect(strokes[i].pressures).toHaveLength(strokes[i].points.length)
  }
})

test('删除常用笔需确认，刷新后保留其他预设和已画笔迹',async({page})=>{
  await button(page,'画笔设置').tap()
  await save(page,'保留笔')
  await slider(page,'笔锋锐度').fill('94')
  await save(page,'临时笔')
  await button(page,'关闭画笔设置').tap()
  await usePen(page,'临时笔')
  await write(page,330)
  const path=ink(page).first().locator('path').first()
  const before=await path.getAttribute('d')
  expect(before).toBeTruthy()
  await button(page,'画笔设置').tap()
  await button(page,'删除预设 临时笔').tap()
  await button(page,'确认删除').tap()
  await expect(button(page,'删除预设 临时笔')).toHaveCount(0)
  await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
  await page.reload({waitUntil:'networkidle'})
  await page.getByTestId('toolbar-freedraw').first().tap()
  await button(page,'常用笔').tap()
  await expect(button(page,'使用预设 保留笔')).toBeVisible()
  await expect(button(page,'使用预设 临时笔')).toHaveCount(0)
  await expect(path).toHaveAttribute('d',before!)
})

test('八种笔的笔锋和防抖均更新实时预览，等宽与压感切换保留调节值',async({page})=>{
  await button(page,'画笔设置').tap()
  const preview=page.getByRole('img',{name:'笔迹预览'})
  for(const engine of ['钢笔','Excalidraw','Drawnix 经典','圆珠笔','铅笔','毛笔','马克笔','荧光笔']){
    await button(page,engine).tap()
    const pressure=button(page,'笔触压感')
    if(await pressure.getAttribute('aria-pressed')!=='true')await pressure.tap()
    for(const name of controls){
      const input=slider(page,name)
      const before=await preview.innerHTML()
      await input.fill(Number(await input.inputValue())>50?'16':'87')
      await expect.poll(async()=>await preview.innerHTML()!==before,{message:engine+' '+name}).toBe(true)
    }
    const value=await slider(page,'笔锋锐度').inputValue()
    await pressure.tap()
    await expect(slider(page,'笔锋锐度')).toHaveCount(0)
    await pressure.tap()
    await expect(slider(page,'笔锋锐度')).toHaveValue(value)
  }
})
