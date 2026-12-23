import { expect, type Page } from '@playwright/test'

export const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true}).first()

export async function openNested(p:Page){
  const base={type:'geometry',shape:'rectangle',moriInk:'clean',moriCorner:'square',
    strokeColor:'#555566',strokeWidth:1,fill:'#00000000',text:{type:'paragraph',children:[{text:''}]}}
  const elements=[
    {...base,id:'outer',points:[[150,200],[450,400]],moriFrame:{name:'外框',clip:true},angle:Math.PI/2},
    {...base,id:'inner',points:[[250,330],[350,390]],moriFrameId:'outer',moriFrame:{name:'内框',clip:true},angle:Math.PI/4},
    {...base,id:'leaf',points:[[210,270],[390,450]],moriFrameId:'inner',fill:'#ef3030'},
  ]
  await p.goto('/',{waitUntil:'networkidle'})
  await p.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'层级.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements})),
  })
  await expect(p.locator('.frame-title')).toHaveCount(2)
  await expect(p.locator('.element-host [data-frame-clip]')).toHaveCount(2)
  await p.locator('.frame-title').filter({hasText:'外框'}).click()
  await expect(p.getByLabel('画框名称')).toHaveValue('外框')
}
