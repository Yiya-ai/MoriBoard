import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (p: Page,name: string)=>p.getByRole('button',{name,exact:true})
async function strokes(p: Page) {
  await button(p,'切换画布').first().tap()
  await button(p,'导出').first().tap()
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByText('可编辑画布',{exact:true}).click()])
  const {elements}=JSON.parse(await readFile(await file.path(),'utf8'))
  return elements.filter((item:{type:string})=>item.type==='freehand')
}

test.use({isMobile:true,hasTouch:true,viewport:{width:1024,height:768}})
test.beforeEach(async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await button(p,name).first().tap()
})


test('连续书写点折钩撇捺，60 笔保持独立、原始压感和真实落点',async({page:p})=>{
  await p.getByTestId('toolbar-freedraw').first().tap()
  await p.locator('.board-host-svg').first().evaluate((svg) => {
  // Short dots, folds, hooks and diagonals from 永. Reuse the Pencil pointer across strokes.
  const strokes = [
    [[52,0],[61,4],[66,9]], [[26,20],[62,18],[62,42],[62,78],[57,86],[46,79]],
    [[12,43],[40,39],[33,53],[22,66],[6,75]], [[60,43],[48,57],[33,70]],
    [[93,25],[84,36],[72,45]], [[63,37],[76,56],[93,69],[109,74]],
  ]
  let time=0
  for(let repeat=0;repeat<10;repeat++){
    const ox=170+(repeat%5)*130, oy=260+Math.floor(repeat/5)*125
    for(const points of strokes) {
      points.forEach(([x,y],i)=>{
        const up=i===points.length-1
        const event=new PointerEvent(!i?'pointerdown':up?'pointerup':'pointermove',{
          pointerType:'pen',pointerId:61,clientX:ox+x,clientY:oy+y,bubbles:true,cancelable:true,
          pressure:up?0:i===0 ? .18 : .72,isPrimary:true,button:!i||up?0:-1,buttons:up?0:1})
        time+=4
        Object.defineProperty(event,'timeStamp',{value:time})
        svg.dispatchEvent(event)
      })
      time+=9
    }
  }
})
  const ink=p.locator('.element-host [plait-freehand]')
  await expect(ink).toHaveCount(60)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  const path=await ink.nth(1).locator('path').first().getAttribute('d')
  await p.reload({waitUntil:'networkidle'})
  await expect(ink).toHaveCount(60)
  await expect(ink.nth(1).locator('path').first()).toHaveAttribute('d',path!)
  const lines=await strokes(p)
  expect(lines).toHaveLength(60)
  for(const [i,line] of lines.entries()){
    expect(line.moriInkVersion).toBe(2)
    expect(line.pressures).toHaveLength(line.points.length)
    expect(line.pressures[0]).toBeCloseTo(.18)
    expect(line.pressures.at(-1)).toBe(0)
    if(i%6===1){
      expect(line.points).toHaveLength(6)
      expect(line.points.at(-1)[0]-line.points[0][0]).toBeCloseTo(20)
      expect(line.points.at(-1)[1]-line.points[0][1]).toBeCloseTo(59)
    }
  }
})

test('中文快写按笔型独立设置，保留自定义平滑度，关闭后恢复旧笔触',async({page:p})=>{
  await p.keyboard.press('7')
  await button(p,'画笔设置').first().tap()
  const quick=button(p,'中文快写').first()
  await expect(quick).toHaveAttribute('aria-pressed','true')
  await p.getByRole('slider',{name:'平滑度',exact:true}).first().fill('74')
  await quick.tap()
  await expect(quick).toHaveAttribute('aria-pressed','false')
  await button(p,'钢笔').first().tap()
  await expect(quick).toHaveAttribute('aria-pressed','true')
  await button(p,'Excalidraw').first().tap()
  await expect(quick).toHaveAttribute('aria-pressed','false')
  await expect(p.getByRole('slider',{name:'平滑度',exact:true}).first()).toHaveValue('74')
  await p.reload({waitUntil:'networkidle'})
  await p.keyboard.press('7')
  await p.locator('.board-host-svg').first().evaluate(svg=>{
    for(const [i,type] of ['pointerdown','pointermove','pointerup'].entries()){
      svg.dispatchEvent(new PointerEvent(type,{pointerId:32,pointerType:'pen',isPrimary:true,
        bubbles:true,cancelable:true,clientX:380+i*30,clientY:330,buttons:i===2?0:1,pressure:i===2?0:.4}))
    }
  })
  const [old]=await strokes(p)
  expect(old.moriInkVersion).toBe(1)
  expect(old.moriDynamics.smoothing).toBe(.74)
})

test('预测坐标只用于临时预览，中文转折及收笔保存真实采样',async({page:p})=>{
  await p.keyboard.press('7')
  await p.locator('.board-host-svg').first().evaluate(async svg=>{
    function event(type:string,x:number,y:number,t:number){
      const e=new PointerEvent(type,{pointerType:'pen',pointerId:93,isPrimary:true,bubbles:true,cancelable:true,
        clientX:x,clientY:y,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.6})
      Object.defineProperty(e,'timeStamp',{value:t})
      return e
    }
    svg.dispatchEvent(event('pointerdown',410,340,100))
    svg.dispatchEvent(event('pointermove',425,340,104))
    const move=event('pointermove',440,340,108)
    Object.defineProperty(move,'getPredictedEvents',{value:()=>[event('pointermove',800,340,114)]})
    svg.dispatchEvent(move)
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
    svg.dispatchEvent(event('pointermove',440,360,112))
    svg.dispatchEvent(event('pointerup',433,354,116))
  })
  const [line]=await strokes(p)
  expect(line.points.map(([x,y]:number[])=>[Math.round(x-line.points[0][0]),Math.round(y-line.points[0][1])]))
    .toEqual([[0,0],[15,0],[30,0],[30,20],[23,14]])
})
