import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

test('图形原位切换，保留文字、样式和偏心连线，撤销恢复原轮廓',async({page:p})=>{
  const button=(name:string)=>p.getByRole('button',{name,exact:true}).first()
  const shape={
    id:'origin',type:'geometry',shape:'rectangle',points:[[0,0],[200,120]],
    text:{type:'paragraph',children:[{text:'切换示例',bold:true,'font-size':'17'}]},
    strokeColor:'#123456',fill:'#a5d8ff',strokeWidth:4,moriInk:'sketch',opacity:.8,
  }
  const connector={
    id:'boundLine',type:'arrow-line',shape:'straight',points:[[200,30],[350,30]],texts:[],
    source:{boundId:shape.id,connection:[1,.25],marker:'none'},target:{marker:'arrow'}
  }
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'形状.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:[shape,connector]}))
  })
  const label=p.getByText('切换示例',{exact:true}).first()
  await label.click()
  await expect(button('切换为矩形')).toHaveAttribute('aria-pressed','true')
  await button('切换为菱形').click()
  await expect(button('切换为菱形')).toHaveAttribute('aria-pressed','true')
  await button('切换为椭圆').click()
  await expect(button('切换为椭圆')).toHaveAttribute('aria-pressed','true')
  await p.keyboard.press('Control+z')
  await expect(button('切换为菱形')).toHaveAttribute('aria-pressed','true')
  await expect(label).toBeVisible()
  await button('导出').click()
  const [download]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'可编辑画布'}).click()])
  const {elements}=JSON.parse(await readFile(await download.path(),'utf8'))
  expect(elements[0]).toMatchObject({...shape,shape:'diamond'})
  expect(elements[1]).toMatchObject({id:connector.id,target:connector.target,source:{boundId:shape.id,marker:'none'}})
  expect(elements[1].source.connection[0]).toBeCloseTo(5/6)
  expect(elements[1].source.connection[1]).toBeCloseTo(1/3)
})
