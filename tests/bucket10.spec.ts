import {test,expect,type Page} from '@playwright/test'

type XY=[number,number]
const rect:XY[]=[[0,0],[400,0],[400,300],[0,300],[0,0]]
const region='path[data-mori-region]'
const btn=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()
test('纹理区域按奇偶规则保留内孔与透明度，锁定后点击无法重涂',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  const element={
    id:'region_demo',type:'freehand',shape:'nibPen',moriRegion:true,locked:true,opacity:.55,
    fill:'#1864ab',strokeColor:'#00000000',strokeWidth:1,moriFill:'cross-hatch',
    points:[...rect,[110,90],[110,210],[290,210],[290,90],[110,90],[0,0]],
  }
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'纹理.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:[element]})),
  })
  const path=p.locator(region)
  await expect(path).toHaveAttribute('fill',/^url\(#region-/)
  await expect(p.locator('[data-mori-hatch="cross-hatch"]')).toHaveAttribute('stroke','#1864ab')
  await expect(p.locator('[plait-data-id="region_demo"]')).toHaveAttribute('opacity','0.55')
  const b=(await path.boundingBox())!
  await p.keyboard.press('b')
  await expect(p.locator('.gesture-layer')).toBeVisible()
  await p.mouse.click(b.x+20,b.y+20)
  await expect(path).toHaveAttribute('fill',/^url\(#region-/)
  await expect(path).toHaveCount(1)
})
async function start(p:Page,paths:XY[][],extra:object[]=[]){
  const elements=paths.flatMap(path=>path.slice(1).map(([u,v],i)=>{
    const [x,y]=path[i]
    return {type:'line',id:'s'+x+'-'+y+'-'+u+'-'+v,x,y,width:Math.abs(u-x),height:Math.abs(v-y),
      strokeColor:'#1e1e1e',strokeWidth:2,roughness:0,points:[[0,0],[u-x,v-y]]}
  }))
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".excalidraw,"]').first().setInputFiles({
    name:'多段路径.excalidraw',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'excalidraw',elements:[...extra,...elements]})),
  })
  const host=p.locator('.element-host').first()
  await expect(host.locator('[plait-data-id]')).toHaveCount(elements.length+extra.length)
  await p.waitForTimeout(350)
  const b=(await host.boundingBox())!
  await p.keyboard.press('b')
  await expect(p.locator('.gesture-layer')).toBeVisible()
  return (x:number,y:number)=>p.mouse.click(b.x+x*b.width/400,b.y+y*b.height/300)
}
test('直线交叉分区、原位换色、撤销、持久化与独立选中删除',async({page:p})=>{
  const click=await start(p,[rect,[[200,0],[200,300]],[[0,150],[400,150]]])
  const parts=p.locator(region)
  await click(100,80)
  await expect(parts).toHaveCount(1)
  await btn(p,'填充 #b2f2bb').click()
  await click(100,80)
  await expect(parts).toHaveCount(1)
  await expect(parts).toHaveAttribute('fill','#b2f2bb')
  await click(300,230)
  await expect(parts).toHaveCount(2)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Control+z')
  await expect(parts).toHaveCount(1)
  await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  await p.reload({waitUntil:'networkidle'})
  await expect(parts).toHaveAttribute('fill','#b2f2bb')
  await parts.click()
  await p.keyboard.press('Delete')
  await expect(parts).toHaveCount(0)
  await expect(p.locator('.element-host [plait-data-id]')).toHaveCount(6)
})
test('矩形被直线分成两个独立色块，原有图形保持不变',async({page:p})=>{
  const click=await start(p,[[[200,0],[200,300]]],[{
    type:'rectangle',id:'shape',x:0,y:0,width:400,height:300,
    strokeColor:'#1e1e1e',backgroundColor:'#ffffff',strokeWidth:2,roughness:0,
  }])
  await click(100,150)
  await expect(p.locator(region)).toHaveCount(1)
  await btn(p,'填充 #a5d8ff').click()
  await click(300,150)
  await expect(p.locator(region)).toHaveCount(2)
  await expect(p.locator(region+'[fill="#a5d8ff"]')).toHaveCount(1)
  await expect(p.locator('[plait-geometry]')).toHaveCount(1)
})
test('闭合环内空洞可单独填色，外部点击不产生对象',async({page:p})=>{
  const click=await start(p,[rect,[[140,100],[260,100],[260,200],[140,200],[140,100]]])
  await click(435,60)
  await expect(p.locator(region)).toHaveCount(0)
  await click(70,130)
  await expect(p.locator(region)).toHaveAttribute('fill-rule','evenodd')
  await expect.poll(()=>p.locator(region).evaluate(el=>{
    const path=el as SVGPathElement
    const b=path.getBBox()
    return path.isPointInFill(new DOMPoint(b.x+b.width/2,b.y+b.height/2))
  })).toBe(false)
  await click(200,150)
  await expect(p.locator(region)).toHaveCount(2)
})
