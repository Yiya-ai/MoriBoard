import {test,expect,type Page} from '@playwright/test'
import {fitGesture} from '../src/gestureMath'
type Point=[number,number]
const rectangle:Point[]=[[-80,-42],[80,-42],[80,42],[-80,42],[-80,-42]]
const diamond:Point[]=[[-98,0],[0,-56],[98,0],[0,56],[-98,0]]
const ellipse=Array.from({length:61},(_,i):Point=>[90*Math.cos(i*Math.PI/30),48*Math.sin(i*Math.PI/30)])
const arrow:Point[]=[[0,0],[200,0],[165,-20],[200,0],[165,20]]
function turn(points:Point[],degrees:number,cx=510,cy=355){
  const c=Math.cos(degrees*Math.PI/180),s=Math.sin(degrees*Math.PI/180)
  return points.map(([x,y]):Point=>[cx+x*c-y*s,cy+x*s+y*c])
}

test('旋转几何保留真实方向和中心，不扩成包围框',()=>{
  for(const [type,stroke] of Object.entries({rectangle,diamond,ellipse})){
    for(const angle of [-169,-110,-82,-52,-23,0,11,31,45,65,92,137,179]){
      const result=fitGesture(turn(stroke,angle))!
      expect(result.type).toBe(type)
      expect(Math.abs(Math.sin(2*(angle*Math.PI/180-result.angle)))).toBeLessThan(.04)
      const [[a,b],[u,v]]=result.points
      expect((a+u)/2).toBeCloseTo(510)
      expect((b+v)/2).toBeCloseTo(355)
      expect(Math.abs(Math.max(u-a,v-b)-Math.max(...stroke.map(p=>p[0]))*2)).toBeLessThan(2)
    }
  }
})
test('箭头方向取箭尖，不取回笔末端，直线及误触仍正确',()=>{
  for(let angle=0;angle<360;angle+=15){
    const points=turn(arrow,angle)
    const result=fitGesture(points)
    expect(result?.type).toBe('arrow')
    expect(result?.points).toEqual(points.slice(0,2))
    expect(fitGesture(points.slice(0,2))?.type).toBe('line')
  }
  expect(fitGesture([[2,3],[4,7]])).toBeUndefined()
  expect(fitGesture([[0,0],[20,40],[40,-30],[80,40],[150,30]])).toBeUndefined()
})

async function draw(p:Page,points:Point[]){
  await p.keyboard.press('Shift+x')
  await expect(p.locator('.gesture-layer')).toBeVisible()
  await p.mouse.move(...points[0])
  await p.mouse.down()
  for(const point of points.slice(1))await p.mouse.move(...point,{steps:4})
  await p.mouse.up()
  await expect(p.locator('.gesture-layer')).toHaveCount(0)
}
test('斜向箭头与旋转矩形可编辑、撤销重做、刷新恢复',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await p.getByRole('button',{name,exact:true}).first().click()
  await expect(p.locator('.blank')).toBeVisible()
  await draw(p,turn(rectangle,28))
  const shape=p.locator('.element-host [plait-geometry]')
  await expect(shape).toHaveCount(1)
  await expect(p.locator('[data-mori-handle=rotation]')).toHaveCount(1)
  const bounds=await shape.boundingBox()
  expect(bounds!.height).toBeGreaterThan(130)
  await draw(p,turn(arrow,135,920,285))
  const line=p.locator('.element-host [plait-arrow-line]')
  await expect(line).toHaveCount(1)
  await expect(p.getByRole('button',{name:'直线连接',exact:true}).first()).toBeAttached()
  await p.keyboard.press('Control+z')
  await expect(line).toHaveCount(0)
  await p.keyboard.press('Control+Shift+z')
  await expect(line).toHaveCount(1)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await expect(line).toHaveCount(1)
  await expect(shape).toHaveCount(1)
  expect((await shape.boundingBox())!.height).toBeGreaterThan(130)
})
