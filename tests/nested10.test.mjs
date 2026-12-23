import test from 'node:test'
import assert from 'node:assert/strict'
import {fromExcalidraw} from '../src/excalidraw.ts'
import {toExcalidraw} from '../src/exchange.ts'
import {validateElements} from '../src/validate.ts'
import {clipPolygon,visibleAt,descendants,ancestors} from '../src/frameGeometry.ts'

const frame={id:'outer',type:'frame',name:'外框',x:0,y:0,width:200,height:200,angle:Math.PI/4}
const nested={...frame,id:'inner',name:'内框',frameId:'outer',angle:0}
const region={type:'line',id:'region',frameId:'inner',x:0,y:0,width:200,height:200,
  points:[[0,0],[200,0],[200,200],[0,200],[0,0]],polygon:true,strokeColor:'transparent',
  backgroundColor:'#ffec99',fillStyle:'cross-hatch',opacity:45}
const load=elements=>fromExcalidraw({type:'excalidraw',elements}).children
test('rotated frames intersect in world space, round-trip nested references and colored polygon',async()=>{
  const original=load([region,nested,frame])
  const copy=fromExcalidraw((await toExcalidraw({children:original})).data).children
  for(const children of [original,copy]){
    validateElements(children)
    const [fill,inner,outer]=children
    assert.equal(outer.angle,Math.PI/4)
    assert.equal(fill.moriRegion,true)
    assert.equal(fill.fill,'#ffec99')
    assert.equal(fill.opacity,.45)
    assert.equal(fill.moriFill,'cross-hatch')
    assert.deepEqual(ancestors(children,fill),[inner,outer])
    assert.deepEqual(descendants({children},outer.id),[inner,fill])
    assert.equal(clipPolygon(children,fill).length,8)
    assert.equal(visibleAt({children},fill,[100,100]),true)
    assert.equal(visibleAt({children},fill,[8,8]),false)
    outer.moriFrame.clip=false
    assert.equal(visibleAt({children},fill,[8,8]),true)
  }
})
test('standalone text keeps its angle and parent on scene round-trip',async()=>{
  const label={type:'text',id:'label',frameId:'inner',x:70,y:70,width:60,height:20,
    angle:Math.PI/5,text:'纸飞机',fontSize:16}
  const original=load([label,nested,frame])
  const copy=fromExcalidraw((await toExcalidraw({children:original})).data).children
  assert.equal(copy[0].angle,label.angle)
  assert.equal(copy[0].moriFrameId,copy[1].id)
})
test('reject cyclic imports and prevent infinite traversal of transient clipboard data',()=>{
  assert.throws(()=>load([{...frame,frameId:'inner'},nested]),/循环/)
  const children=load([frame,nested])
  children[0].moriFrameId=children[1].id
  assert.throws(()=>validateElements(children),/循环/)
  assert.equal(ancestors(children,children[0]).length,1)
  assert.deepEqual(descendants({children},children[0].id),[children[1]])
})
