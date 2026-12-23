import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'

// Reference SVG generated from the upstream _generateElementShape and Sloppy
// files in Excalidraw 9743fa54. Translate to board coordinates, concatenate the
// two wings of each open arrowhead, round to 1e-6 for JS engine differences.
const base = {strokeWidth: 2, strokeColor: '#1e1e1e', fillStyle:'solid', backgroundColor:'transparent', roughness:1, strokeStyle:'solid',roundness:null,opacity:100,angle:0}
const elements = [
  {type:'rectangle',x:0,y:0,width:180,height:90,roundness:{type:3},backgroundColor:'#a5d8ff',fillStyle:'hachure'},
  {type:'diamond',x:310,y:0,width:140,height:90,roughness:2,backgroundColor:'#ffec99',fillStyle:'cross-hatch'},
  {type:'ellipse',x:580,y:0,width:180,height:90,backgroundColor:'#b2f2bb'},
  {type:'arrow',x:190,y:45,width:110,height:0,points:[[0,0],[110,0]],startArrowhead:null,endArrowhead:'arrow'},
  {type:'arrow',x:460,y:45,width:110,height:0,points:[[0,0],[110,0]],startArrowhead:'arrow',endArrowhead:'arrow',roughness:2},
  {type:'line',x:0,y:160,width:180,height:50,points:[[0,50],[90,0],[180,50]],strokeStyle:'dashed'},
  {type:'arrow',x:310,y:160,width:140,height:50,points:[[0,50],[70,0],[140,50]],roundness:{type:2},startArrowhead:null,endArrowhead:'arrow'},
  {type:'rectangle',x:580,y:160,width:180,height:70,roughness:2,fillStyle:'hachure'},
].map((e,i)=>({...base,...e,id:'test'+i,seed:123456+i}))
const expected = [
 ['d6db8edbdab98aea9813','29fe2f5c2eafb9bb3d80'],
 ['c2cea065e33c909b9140','442d0bf17ad329edde43'],
 ['c3aed7e6f0db523c1d48','05b166f78a4a6f60a57c'],
 ['ee84d4460530d5003c98','a8ffb2d4096a72ae781d'],
 ['96b6afd83a73fb8c49c7','5b6754c00e6e8a63af53','c827b6db0f1830bddfa9'],
 ['6e8024db83f1ae8b78e6'],
 ['467a0586828e185d8290','2301ab5defa11c456544'],
 ['7a65e1ddbcce49ef0123']
]
test('Excalidraw 固定种子图形与箭头的 15 条 SVG 路径与原版一致',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[type=file]').last().setInputFiles({name:'手绘图形.excalidraw',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({type:'excalidraw',elements}))})
  const groups = p.locator('.element-host > [plait-data-id][data-ink-group]')
  async function compare() {
    await expect(groups).toHaveCount(elements.length)
    const paths = await groups.evaluateAll(nodes=>nodes.map(g=>Array.from(g.querySelectorAll('path'))
      .filter(path=>path.getAttribute('fill-opacity')!=='0' && (path.getAttribute('stroke')!=='none'||path.getAttribute('fill')!=='none'))
      .map(path=>path.getAttribute('d')!)))
    expect(paths.map(l=>l.map(d=>createHash('sha256').update(d.replace(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi,n=>String(+Number(n).toFixed(6)))).digest('hex').slice(0,20)))).toEqual(expected)
  }
  await compare()
  await expect(p.getByLabel('已保存到本机')).toBeVisible()
  await p.reload({waitUntil:'networkidle'})
  await compare()
})

test('移动手绘流程框后，绑定箭头和端点一起重绘，撤销后恢复', async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  await p.getByLabel('切换画布').click()
  await p.getByText('新建画布',{exact:true}).click()
  await p.getByText('流程图',{exact:true}).click()
  await p.getByLabel('图形风格',{exact:true}).click()
  await p.getByRole('button',{name:'手绘',exact:true}).click()
  await p.keyboard.press('Escape')
  const arrows = p.locator('[plait-arrow-line] path[data-mori-ink]')
  const lines = ()=>arrows.evaluateAll(paths=>paths.map(path=>path.getAttribute('d')))
  await expect(arrows).toHaveCount(8)
  const before = await lines()
  const box = (await p.getByText('发布上线',{exact:true}).first().boundingBox())!
  const x = box.x+box.width/2, y = box.y+box.height/2
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(x+32,y+110,{steps:14})
  await p.mouse.up()
  await expect.poll(async()=> (await lines()).filter((v,i)=>v!==before[i]).length).toBeGreaterThanOrEqual(2)
  await expect(arrows).toHaveCount(8)
  expect(JSON.stringify(await lines())).not.toMatch(/NaN|Infinity/)
  await p.keyboard.press('Control+z')
  await expect.poll(lines).toEqual(before)
})
